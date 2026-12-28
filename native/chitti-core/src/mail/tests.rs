use std::io::{BufRead, BufReader, Write};
use std::net::TcpListener;
use std::sync::{Arc, Mutex};
use std::thread;

use rusqlite::Connection;
use serde_json::{Value, json};

use super::accounts::{self, Account};
use super::drafts::{self, About, Author, Create, Fields, Kind};
use super::messages::{self, Action, Arrival, Query, View};
use super::output::Output;
use super::schema::MAIL;
use super::secrets::Secrets;
use super::server::{Security, Server, Trouble};
use super::worker::{Job, Worker};
use super::{Mail, message};
use crate::error::{Code, Error, Result};
use crate::store;

struct OnePassword;

impl Secrets for OnePassword {
    fn set(&self, _: &str, _: &str) -> Result<()> {
        Ok(())
    }
    fn get(&self, _: &str) -> Result<Option<String>> {
        Ok(Some("secret".into()))
    }
    fn delete(&self, _: &str) -> Result<()> {
        Ok(())
    }
}

#[derive(Clone, Default)]
struct Lines(Arc<Mutex<Vec<u8>>>);

impl Write for Lines {
    fn write(&mut self, bytes: &[u8]) -> std::io::Result<usize> {
        self.0.lock().unwrap().write(bytes)
    }
    fn flush(&mut self) -> std::io::Result<()> {
        Ok(())
    }
}

impl Lines {
    fn answers(&self) -> Vec<Value> {
        let text = String::from_utf8(self.0.lock().unwrap().clone()).unwrap();
        text.lines()
            .map(|line| serde_json::from_str::<Value>(line).unwrap())
            .filter(|line| line.get("id").is_some())
            .collect()
    }
}

/// An account whose servers do not exist, or listen on `smtp_port`.
fn account(connection: &Connection, id: &str, agents_may_read: bool, smtp_port: u16) -> Account {
    let server = |port| Server {
        host: "127.0.0.1".into(),
        port,
        security: Security::None,
    };
    let account = Account {
        id: id.into(),
        email: format!("{id}@example.com"),
        name: "Ann Example".into(),
        username: id.into(),
        imap: server(1),
        smtp: server(smtp_port),
    };
    accounts::insert(connection, &account, agents_may_read).unwrap();
    for role in ["inbox", "sent", "archive"] {
        connection
            .execute(
                "INSERT INTO folders (account_id, role, path) VALUES (?1, ?2, ?2)",
                (id, role),
            )
            .unwrap();
    }
    account
}

fn arrive(connection: &Connection, account: &str, role: &str, uid: u32, raw: &str) -> String {
    let folder: i64 = connection
        .query_row(
            "SELECT id FROM folders WHERE account_id = ?1 AND role = ?2",
            (account, role),
            |row| row.get(0),
        )
        .unwrap();
    let arrival = Arrival {
        uid,
        received_at: Some(i64::from(uid)),
        unread: true,
        starred: false,
        complete: true,
        raw: raw.as_bytes(),
    };
    messages::insert(connection, account, folder, &arrival).unwrap();
    connection
        .query_row(
            "SELECT id FROM messages WHERE folder_id = ?1 AND uid = ?2",
            (folder, uid),
            |row| row.get(0),
        )
        .unwrap()
}

fn letter(id: &str, subject: &str) -> String {
    format!(
        "From: Bob <bob@example.com>\r\nTo: ann@example.com, Cleo <cleo@example.com>\r\n\
         Date: Sun, 27 Dec 2026 14:05:00 +0100\r\nSubject: {subject}\r\nMessage-ID: <{id}>\r\n\r\n\
         Hello Ann,\r\nis Friday fine?\r\n"
    )
}

#[test]
fn agents_hear_that_no_account_is_open_to_them() {
    let dir = tempfile::tempdir().unwrap();
    let connection = store::open(&dir.path().join("mail.sqlite"), MAIL).unwrap();
    let query = Query {
        view: View::All,
        account_id: None,
        search: String::new(),
        limit: 50,
        for_agent: true,
    };
    let refused = messages::list(&connection, &query).unwrap_err();
    assert!(refused.message.contains("Gmail under Apps"));
    account(&connection, "ann", false, 1);
    let refused = messages::list(&connection, &query).unwrap_err();
    assert!(refused.message.contains("under Email, Accounts"));
}

fn subjects(connection: &Connection, view: View, for_agent: bool) -> Vec<String> {
    let query = Query {
        view,
        account_id: None,
        search: String::new(),
        limit: 50,
        for_agent,
    };
    let page = messages::list(connection, &query).unwrap();
    page.messages
        .into_iter()
        .map(|message| message.subject)
        .collect()
}

#[test]
fn html_keeps_its_look_and_loses_everything_that_acts() {
    let raw = concat!(
        "From: a@example.com\r\nMIME-Version: 1.0\r\n",
        "Content-Type: multipart/related; boundary=b\r\n\r\n",
        "--b\r\nContent-Type: text/html; charset=utf-8\r\n\r\n",
        "<style>p{}</style><script>alert(1)</script>",
        "<p style=\"color:red\" onclick=\"x()\">Hi</p>",
        "<img src=\"cid:logo@x\"><img src=\"https://spy.example/p.gif\">",
        "<a href=\"javascript:alert(1)\">no</a><a href=\"https://ok.example/\">yes</a>",
        "<iframe src=\"https://spy.example\"></iframe><form action=\"https://spy.example\"></form>\r\n",
        "--b\r\nContent-Type: image/png; name=logo.png\r\nContent-ID: <logo@x>\r\n",
        "Content-Transfer-Encoding: base64\r\n\r\nAAAA\r\n",
        "--b\r\nContent-Type: application/pdf\r\n",
        "Content-Disposition: attachment; filename=\"../../a\u{202e}b.pdf\"\r\n\r\nPDF\r\n--b--\r\n",
    );
    let content = message::content(raw.as_bytes());
    let html = content.html.unwrap();
    assert!(html.contains("<p style=\"color:red\">Hi</p>"), "{html}");
    assert!(
        html.contains("src=\"data:image/png;base64,AAAA\""),
        "{html}"
    );
    assert!(html.contains("href=\"https://ok.example/\""), "{html}");
    for gone in ["script", "onclick", "iframe", "form", "p{}", "cid:"] {
        assert!(!html.contains(gone), "{gone} in {html}");
    }
    assert!(content.web_pictures);
    // The picture is part of the text, so only the other file is listed, under a harmless name.
    let names: Vec<_> = content
        .files
        .iter()
        .map(|file| file.name.as_str())
        .collect();
    assert_eq!(names, ["_.._a_b.pdf"]);
}

#[test]
fn a_new_account_takes_the_name_the_person_writes_under() {
    let dir = tempfile::tempdir().unwrap();
    let connection = store::open(&dir.path().join("mail.sqlite"), MAIL).unwrap();
    account(&connection, "ann", false, 1);
    let name = || accounts::take_name(&connection, "ann").unwrap();
    let from = |uid, who: &str| {
        let raw = letter(&format!("{uid}@example.com"), "Hi").replace("Bob <bob@example.com>", who);
        arrive(&connection, "ann", "sent", uid, &raw);
    };
    connection
        .execute("UPDATE accounts SET name = ''", [])
        .unwrap();
    from(1, "Somebody Else <else@example.com>");
    assert_eq!(name(), None);
    from(2, "Ann Reed <Ann@Example.com>");
    assert_eq!(name().as_deref(), Some("Ann Reed"));

    // Emptied by the person later, so it stays empty.
    connection
        .execute("UPDATE accounts SET name = '', synced_at = 1", [])
        .unwrap();
    assert_eq!(name(), None);
}

#[test]
fn a_refused_password_and_a_silent_server_are_told_apart() {
    let trouble = |signed_out, broken| Trouble {
        signed_out,
        broken,
        ..Trouble::new("No.", "")
    };
    let code = |trouble: Trouble| Error::from(trouble).code;
    assert_eq!(code(trouble(true, false)), Code::Refused);
    assert_eq!(code(trouble(false, true)), Code::Unreachable);
    assert_eq!(code(trouble(false, false)), Code::Invalid);
}

#[test]
fn a_message_in_two_folders_shows_once_and_agents_see_only_what_they_may() {
    let dir = tempfile::tempdir().unwrap();
    let connection = store::open(&dir.path().join("mail.sqlite"), MAIL).unwrap();
    account(&connection, "ann", true, 1);
    account(&connection, "private", false, 1);
    arrive(&connection, "ann", "inbox", 1, &letter("1@x", "both"));
    arrive(&connection, "ann", "archive", 1, &letter("1@x", "both"));
    arrive(&connection, "ann", "archive", 2, &letter("2@x", "old"));
    let secret = arrive(&connection, "private", "inbox", 1, &letter("3@x", "secret"));

    assert_eq!(subjects(&connection, View::Archive, false), ["old"]);
    assert_eq!(subjects(&connection, View::All, true), ["old", "both"]);
    assert_eq!(subjects(&connection, View::All, false).len(), 3);
    assert!(messages::place(&connection, &secret, true).is_err());
    assert!(messages::place(&connection, &secret, false).is_ok());
}

#[test]
fn a_change_the_server_refuses_is_taken_back() {
    let dir = tempfile::tempdir().unwrap();
    let connection = store::open(&dir.path().join("mail.sqlite"), MAIL).unwrap();
    account(&connection, "ann", false, 1);
    let id = arrive(&connection, "ann", "inbox", 1, &letter("1@x", "one"));
    Action::Archive.apply(&connection, &id).unwrap();
    assert!(subjects(&connection, View::Inbox, false).is_empty());
    Action::Archive.revert(&connection, &id).unwrap();
    assert_eq!(subjects(&connection, View::Unread, false), ["one"]);
    Action::Read.apply(&connection, &id).unwrap();
    assert!(subjects(&connection, View::Unread, false).is_empty());
}

#[test]
fn an_agent_writes_drafts_only_for_accounts_it_may_read() {
    let dir = tempfile::tempdir().unwrap();
    let mut connection = store::open(&dir.path().join("mail.sqlite"), MAIL).unwrap();
    account(&connection, "ann", true, 1);
    account(&connection, "private", false, 1);
    let id = arrive(&connection, "ann", "inbox", 1, &letter("1@x", "Friday"));
    let mut create = Create {
        about: Some(About {
            kind: Kind::ReplyAll,
            message_id: id,
        }),
        fields: Fields {
            body: Some("Yes.".into()),
            ..Fields::default()
        },
        author: Some(Author {
            agent_id: None,
            reason: "Bob asked.".into(),
        }),
    };
    let draft = drafts::create(&mut connection, &create).unwrap();
    assert_eq!(draft.to, "Bob <bob@example.com>");
    assert_eq!(draft.cc, "Cleo <cleo@example.com>");
    assert_eq!(draft.subject, "Re: Friday");
    assert_eq!(
        draft.body,
        "Yes.\n\nOn 27 Dec 2026 at 14:05 UTC+1, Bob <bob@example.com> wrote:\n> Hello Ann,\n> is Friday fine?"
    );
    let ready = drafts::ready(&connection, &draft.id).unwrap();
    let raw = String::from_utf8(ready.message.formatted()).unwrap();
    assert!(raw.contains("In-Reply-To: <1@x>"), "{raw}");

    create.about = None;
    create.fields.to = Some("bob@example.com".into());
    create.fields.account_id = Some("private".into());
    assert!(drafts::create(&mut connection, &create).is_err());

    create.fields.account_id = None;
    connection
        .execute("DELETE FROM accounts WHERE id = 'ann'", [])
        .unwrap();
    let refused = drafts::create(&mut connection, &create).unwrap_err();
    assert!(refused.message.contains("has not let agents"));
}

/// Answers like a mail server until the message has arrived, and then hangs up without a word.
fn hangs_up_after_the_message() -> (u16, thread::JoinHandle<usize>) {
    let listener = TcpListener::bind("127.0.0.1:0").unwrap();
    let port = listener.local_addr().unwrap().port();
    let handle = thread::spawn(move || {
        let (mut socket, _) = listener.accept().unwrap();
        let mut lines = BufReader::new(socket.try_clone().unwrap()).lines();
        socket.write_all(b"220 test\r\n").unwrap();
        while let Some(Ok(line)) = lines.next() {
            if line == "DATA" {
                socket.write_all(b"354 go on\r\n").unwrap();
                return lines
                    .map_while(|line| line.ok())
                    .take_while(|line| line != ".")
                    .count();
            }
            socket.write_all(b"250 ok\r\n").unwrap();
        }
        0
    });
    (port, handle)
}

#[test]
fn an_email_that_may_have_gone_out_is_never_sent_again_by_itself() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("mail.sqlite");
    let mut connection = store::open(&path, MAIL).unwrap();
    let (port, server) = hangs_up_after_the_message();
    let account = account(&connection, "ann", false, port);
    let create = Create {
        about: None,
        fields: Fields {
            to: Some("bob@example.com".into()),
            body: Some("Hello".into()),
            ..Fields::default()
        },
        author: None,
    };
    let draft = drafts::create(&mut connection, &create).unwrap();
    drafts::mark(&connection, &draft.id, "sending", "").unwrap();

    let output = Output::new(Vec::new());
    let mut worker = Worker::new(&path, account, Arc::new(OnePassword), output).unwrap();
    worker.handle(Job::Send {
        draft: draft.id.clone(),
    });
    assert!(server.join().unwrap() > 0, "the message reached the server");
    assert_eq!(
        drafts::get(&connection, &draft.id).unwrap().status,
        "unsure"
    );

    // A copy in Sent proves that it went out, and then the draft is done.
    let sent: String = connection
        .query_row("SELECT message_id FROM drafts", [], |row| row.get(0))
        .unwrap();
    arrive(&connection, "ann", "sent", 1, &letter(&sent, "x"));
    assert!(drafts::settle(&connection, "ann").unwrap());
    assert!(drafts::list(&connection).unwrap().is_empty());
}

#[test]
fn stopping_while_sending_leaves_the_question_to_the_person() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("mail.sqlite");
    let mut connection = store::open(&path, MAIL).unwrap();
    account(&connection, "ann", false, 1);
    let create = Create {
        about: None,
        fields: Fields::default(),
        author: None,
    };
    let draft = drafts::create(&mut connection, &create).unwrap();
    drafts::mark(&connection, &draft.id, "sending", "").unwrap();
    drop(Mail::open(&path, Arc::new(OnePassword), Vec::new()).unwrap());
    let draft = drafts::get(&connection, &draft.id).unwrap();
    assert_eq!(draft.status, "unsure");
}

#[test]
fn a_file_arrives_in_parts_without_changing_a_byte() {
    use base64::Engine;
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("mail.sqlite");
    let connection = store::open(&path, MAIL).unwrap();
    account(&connection, "ann", false, 1);
    let bytes: Vec<u8> = (0..=255).cycle().take(1_000).collect();
    let encode = |part: &[u8]| base64::engine::general_purpose::STANDARD.encode(part);

    let lines = Lines::default();
    let mut mail = Mail::open(&path, Arc::new(OnePassword), lines.clone()).unwrap();
    let mut ask = |method: &str, params: Value| {
        let request = json!({ "id": "1", "method": method, "params": params });
        mail.handle(serde_json::from_value(request).unwrap());
        lines.answers().pop().unwrap()["ok"].clone()
    };
    let draft = ask("drafts.create", json!({ "about": null, "author": null }))["id"].clone();
    let part = |file: &Value, data: &[u8], last: bool| {
        json!({ "id": draft, "fileId": file, "name": "a.bin", "mime": "nonsense",
                "data": encode(data), "last": last })
    };
    let file = ask("drafts.attach", part(&Value::Null, &bytes[..300], false))["fileId"].clone();
    ask("drafts.attach", part(&file, &bytes[300..], true));
    let kept: Vec<u8> = connection
        .query_row("SELECT content FROM draft_files WHERE whole", [], |row| {
            row.get(0)
        })
        .unwrap();
    assert_eq!(kept, bytes);
}
