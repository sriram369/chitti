//! What is being written. Agents may add drafts. Only the person changes or sends one.

use lettre::message::header::ContentType;
use lettre::message::{Attachment, Body, Mailbox, Mailboxes, Message, MultiPart, SinglePart};
use rusqlite::{Connection, OptionalExtension, named_params};
use serde::{Deserialize, Serialize};

use super::accounts::{self, Account};
use super::message::{self, Person, Source};
use crate::error::{Code, Error, Result};
use crate::input::{now, optional_line, paragraphs};
use crate::store::new_id;

const LINE_MAX: usize = 10_000;
const SUBJECT_MAX: usize = 900;
const BODY_MAX: usize = 200_000;
const REASON_MAX: usize = 1_000;
const RECIPIENTS_MAX: usize = 100;
/// Most mail servers refuse more than 25 MB, and sending makes files a third larger.
const FILES_MAX: u64 = 18 * 1024 * 1024;

#[derive(Debug, Clone, Copy, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum Kind {
    Reply,
    ReplyAll,
    Forward,
}

/// The message a draft is about.
#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct About {
    pub kind: Kind,
    pub message_id: String,
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields, default)]
pub struct Fields {
    pub account_id: Option<String>,
    pub to: Option<String>,
    pub cc: Option<String>,
    pub bcc: Option<String>,
    pub subject: Option<String>,
    pub body: Option<String>,
}

/// Who writes: the person, or an agent, with why.
#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Author {
    /// Null when the agent's chat is no agent's of ours.
    pub agent_id: Option<String>,
    pub reason: String,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Create {
    pub about: Option<About>,
    #[serde(default)]
    pub fields: Fields,
    pub author: Option<Author>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Save {
    pub id: String,
    pub fields: Fields,
}

#[derive(Debug, Serialize)]
pub struct DraftFile {
    pub id: String,
    pub name: String,
    pub mime: String,
    pub size: u64,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Draft {
    pub id: String,
    pub account_id: String,
    pub to: String,
    pub cc: String,
    pub bcc: String,
    pub subject: String,
    pub body: String,
    pub status: String,
    pub problem: String,
    pub by_agent: bool,
    pub agent_id: Option<String>,
    pub reason: String,
    pub files: Vec<DraftFile>,
    pub created_at: i64,
    pub updated_at: i64,
}

fn written(people: &[Person]) -> String {
    people
        .iter()
        .filter_map(|person| {
            let name = (!person.name.is_empty()).then(|| person.name.clone());
            Some(Mailbox::new(name, person.address.parse().ok()?).to_string())
        })
        .collect::<Vec<_>>()
        .join(", ")
}

/// The people on a line like `Ann <ann@example.com>, bob@example.com`.
fn people(value: &str) -> Result<Vec<Mailbox>> {
    let value = value.trim().trim_end_matches([',', ';']).replace(';', ",");
    if value.is_empty() {
        return Ok(Vec::new());
    }
    let people: Mailboxes = value.parse().map_err(|_| {
        // The parser does not say which one it means, so find it.
        let wrong = value
            .split(',')
            .map(str::trim)
            .find(|part| part.parse::<Mailbox>().is_err())
            .unwrap_or(&value);
        Error::invalid(format!("\"{wrong}\" is not an email address."))
    })?;
    Ok(people.into_iter().collect())
}

fn prefixed(prefix: &str, subject: &str) -> String {
    let known = subject
        .get(..prefix.len())
        .is_some_and(|start| start.eq_ignore_ascii_case(prefix));
    if known {
        subject.to_owned()
    } else {
        format!("{prefix} {subject}").trim().to_owned()
    }
}

fn person(person: &Person) -> String {
    if person.name.is_empty() {
        person.address.clone()
    } else {
        format!("{} <{}>", person.name, person.address)
    }
}

/// The older message, below what will be written.
fn quote(kind: Kind, source: &Source) -> String {
    if kind == Kind::Forward {
        let to: Vec<_> = source.to.iter().map(person).collect();
        return format!(
            "\n\n---------- Forwarded message ----------\nFrom: {}\nDate: {}\nSubject: {}\nTo: {}\n\n{}",
            person(&source.from),
            source.date,
            source.subject,
            to.join(", "),
            source.text
        );
    }
    let lines: Vec<_> = source
        .text
        .lines()
        .map(|line| {
            if line.starts_with('>') {
                format!(">{line}")
            } else {
                format!("> {line}").trim_end().to_owned()
            }
        })
        .collect();
    let when = if source.date.is_empty() {
        String::new()
    } else {
        format!("On {}, ", source.date)
    };
    format!(
        "\n\n{when}{} wrote:\n{}",
        person(&source.from),
        lines.join("\n")
    )
}

fn answer_to(account: &Account, kind: Kind, source: &Source) -> (Vec<Person>, Vec<Person>) {
    let mine = |person: &Person| person.address.eq_ignore_ascii_case(&account.email);
    if kind == Kind::Forward {
        return (Vec::new(), Vec::new());
    }
    // Answering one's own message carries on the conversation with the people it went to.
    let to = if mine(&source.from) {
        source.to.clone()
    } else if source.reply_to.is_empty() {
        vec![source.from.clone()]
    } else {
        source.reply_to.clone()
    };
    if kind == Kind::Reply {
        return (to, Vec::new());
    }
    let mut cc: Vec<Person> = Vec::new();
    for person in source.to.iter().chain(&source.cc) {
        let there = |other: &Person| other.address.eq_ignore_ascii_case(&person.address);
        if !mine(person) && !to.iter().any(there) && !cc.iter().any(there) {
            cc.push(person.clone());
        }
    }
    (to, cc)
}

struct Checked {
    to: Option<String>,
    cc: Option<String>,
    bcc: Option<String>,
    subject: Option<String>,
    body: Option<String>,
}

impl Fields {
    fn checked(&self) -> Result<Checked> {
        let short = |value: &Option<String>, label: &str, max: usize| {
            value
                .as_deref()
                .map(|value| optional_line(value, label, max))
                .transpose()
        };
        Ok(Checked {
            to: short(&self.to, "list of people", LINE_MAX)?,
            cc: short(&self.cc, "list of people", LINE_MAX)?,
            bcc: short(&self.bcc, "list of people", LINE_MAX)?,
            subject: short(&self.subject, "subject", SUBJECT_MAX)?,
            body: match &self.body {
                // The spaces around it stay, because they are being typed right now.
                Some(body) => {
                    paragraphs(body, "message", BODY_MAX)?;
                    Some(body.replace("\r\n", "\n"))
                }
                None => None,
            },
        })
    }
}

fn has_account(connection: &Connection) -> Result<bool> {
    Ok(
        connection.query_row("SELECT EXISTS (SELECT 1 FROM accounts)", [], |row| {
            row.get(0)
        })?,
    )
}

/// The account a new draft is sent from.
fn sender(connection: &Connection, create: &Create, about: Option<&str>) -> Result<Account> {
    let id: Option<String> = match (&create.fields.account_id, about) {
        (Some(id), _) => Some(id.clone()),
        (None, Some(message)) => connection
            .query_row(
                "SELECT account_id FROM messages WHERE id = ?1",
                [message],
                |row| row.get(0),
            )
            .optional()?,
        (None, None) => connection
            .query_row(
                "SELECT id FROM accounts WHERE NOT ?1 OR agents_may_read
                 ORDER BY created_at, id LIMIT 1",
                [create.author.is_some()],
                |row| row.get(0),
            )
            .optional()?,
    };
    let account = match id {
        Some(id) => accounts::get(connection, &id)?,
        None if has_account(connection)? => {
            return Err(Error::invalid(
                "The user has not let agents use any email account. They can turn it on in Chitti \
                 under Email, Accounts.",
            ));
        }
        None => return Err(Error::invalid("Connect an email account first.")),
    };
    let allowed: bool = connection.query_row(
        "SELECT agents_may_read FROM accounts WHERE id = ?1",
        [&account.id],
        |row| row.get(0),
    )?;
    if create.author.is_some() && !allowed {
        return Err(Error::invalid(
            "The user has not let agents use this email account.",
        ));
    }
    Ok(account)
}

/// Adds a draft. The message it is about has to be complete by now.
pub fn create(connection: &mut Connection, create: &Create) -> Result<Draft> {
    let transaction = connection.transaction()?;
    let account = sender(
        &transaction,
        create,
        create.about.as_ref().map(|about| about.message_id.as_str()),
    )?;
    let raw = create
        .about
        .as_ref()
        .map(|about| {
            Ok::<_, Error>((
                about.kind,
                super::messages::raw(&transaction, &about.message_id)?,
            ))
        })
        .transpose()?;
    let source = raw
        .as_ref()
        .map(|(kind, raw)| (*kind, message::source(raw)));
    let fields = create.fields.checked()?;
    let (mut to, mut cc, mut subject, mut quoted) = Default::default();
    let (mut in_reply_to, mut refs) = (String::new(), String::new());
    if let Some((kind, source)) = &source {
        let (answer, copies) = answer_to(&account, *kind, source);
        (to, cc) = (written(&answer), written(&copies));
        subject = prefixed(
            if *kind == Kind::Forward {
                "Fwd:"
            } else {
                "Re:"
            },
            &source.subject,
        );
        quoted = quote(*kind, source);
        if *kind != Kind::Forward {
            in_reply_to.clone_from(&source.message_id);
            refs = source.references.join(" ");
        }
    }
    let to = fields.to.filter(|to| !to.is_empty()).unwrap_or(to);
    let cc = fields.cc.filter(|cc| !cc.is_empty()).unwrap_or(cc);
    let subject = fields
        .subject
        .filter(|line| !line.is_empty())
        .unwrap_or(subject);
    let bcc = fields.bcc.unwrap_or_default();
    let reason = match &create.author {
        // An agent can still correct an address, so it hears about it now.
        Some(author) => {
            if people(&to)?.is_empty() {
                return Err(Error::invalid("Say who the email is to."));
            }
            people(&cc)?;
            people(&bcc)?;
            paragraphs(&author.reason, "reason", REASON_MAX)?
        }
        None => String::new(),
    };
    let id = new_id(&transaction)?;
    let domain = account.email.rsplit('@').next().unwrap_or("localhost");
    let now = now();
    transaction.execute(
        "INSERT INTO drafts (id, account_id, to_line, cc_line, bcc_line, subject, body, in_reply_to,
                             refs, message_id, status, agent_id, by_agent, reason, created_at,
                             updated_at)
         VALUES (:id, :account, :to, :cc, :bcc, :subject, :body, :in_reply_to, :refs, :message_id,
                 'open', :agent, :by_agent, :reason, :now, :now)",
        named_params! {
            ":id": id,
            ":account": account.id,
            ":to": to,
            ":cc": cc,
            ":bcc": bcc,
            ":subject": subject,
            ":body": fields.body.unwrap_or_default() + &quoted,
            ":in_reply_to": in_reply_to,
            ":refs": refs,
            ":message_id": format!("{}@{domain}", new_id(&transaction)?),
            ":agent": create.author.as_ref().and_then(|author| author.agent_id.as_deref()),
            ":by_agent": create.author.is_some(),
            ":reason": reason,
            ":now": now,
        },
    )?;
    if let Some((Kind::Forward, raw)) = &raw {
        for (file, content) in message::all_files(raw) {
            transaction.execute(
                "INSERT INTO draft_files (id, draft_id, name, mime, content, whole)
                 VALUES (?1, ?2, ?3, ?4, ?5, 1)",
                (new_id(&transaction)?, &id, file.name, file.mime, content),
            )?;
        }
    }
    let draft = get(&transaction, &id)?;
    transaction.commit()?;
    Ok(draft)
}

pub fn list(connection: &Connection) -> Result<Vec<Draft>> {
    let mut statement = connection.prepare(
        "SELECT id, account_id, to_line, cc_line, bcc_line, subject, body, status, problem,
                by_agent, agent_id, reason, created_at, updated_at
         FROM drafts ORDER BY updated_at DESC, id",
    )?;
    let mut drafts = statement
        .query_map([], |row| {
            Ok(Draft {
                id: row.get(0)?,
                account_id: row.get(1)?,
                to: row.get(2)?,
                cc: row.get(3)?,
                bcc: row.get(4)?,
                subject: row.get(5)?,
                body: row.get(6)?,
                status: row.get(7)?,
                problem: row.get(8)?,
                by_agent: row.get(9)?,
                agent_id: row.get(10)?,
                reason: row.get(11)?,
                files: Vec::new(),
                created_at: row.get(12)?,
                updated_at: row.get(13)?,
            })
        })?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    let mut files = connection.prepare(
        "SELECT id, name, mime, length(content) FROM draft_files
         WHERE draft_id = ?1 AND whole ORDER BY rowid",
    )?;
    for draft in &mut drafts {
        draft.files = files
            .query_map([&draft.id], |row| {
                Ok(DraftFile {
                    id: row.get(0)?,
                    name: row.get(1)?,
                    mime: row.get(2)?,
                    size: row.get(3)?,
                })
            })?
            .collect::<rusqlite::Result<_>>()?;
    }
    Ok(drafts)
}

pub fn get(connection: &Connection, id: &str) -> Result<Draft> {
    list(connection)?
        .into_iter()
        .find(|draft| draft.id == id)
        .ok_or_else(|| Error::not_found("This draft is no longer here."))
}

/// A draft that is on its way cannot change any more.
fn editable(connection: &Connection, id: &str) -> Result<Draft> {
    let draft = get(connection, id)?;
    if draft.status == "sending" {
        return Err(Error {
            code: Code::Conflict,
            ..Error::invalid("This email is being sent.")
        });
    }
    Ok(draft)
}

pub fn save(connection: &Connection, save: &Save) -> Result<Draft> {
    editable(connection, &save.id)?;
    if let Some(account) = &save.fields.account_id {
        accounts::get(connection, account)?;
    }
    let fields = save.fields.checked()?;
    connection.execute(
        "UPDATE drafts SET account_id = coalesce(:account, account_id),
                           to_line = coalesce(:to, to_line), cc_line = coalesce(:cc, cc_line),
                           bcc_line = coalesce(:bcc, bcc_line),
                           subject = coalesce(:subject, subject), body = coalesce(:body, body),
                           updated_at = :now
         WHERE id = :id",
        named_params! {
            ":id": save.id,
            ":account": save.fields.account_id,
            ":to": fields.to,
            ":cc": fields.cc,
            ":bcc": fields.bcc,
            ":subject": fields.subject,
            ":body": fields.body,
            ":now": now(),
        },
    )?;
    get(connection, &save.id)
}

pub fn delete(connection: &Connection, id: &str) -> Result<()> {
    editable(connection, id)?;
    connection.execute("DELETE FROM drafts WHERE id = ?1", [id])?;
    Ok(())
}

/// One part of a file. The first has no `fileId`, and its answer has the one for the rest.
#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Attach {
    pub id: String,
    pub file_id: Option<String>,
    pub name: String,
    pub mime: String,
    /// In base64.
    pub data: String,
    pub last: bool,
}

pub fn attach(connection: &mut Connection, attach: &Attach) -> Result<String> {
    use base64::Engine;
    let data = base64::engine::general_purpose::STANDARD
        .decode(&attach.data)
        .map_err(|_| Error::invalid("The file could not be read."))?;
    let transaction = connection.transaction()?;
    editable(&transaction, &attach.id)?;
    let used: u64 = transaction.query_row(
        "SELECT coalesce(sum(length(content)), 0) FROM draft_files WHERE draft_id = ?1",
        [&attach.id],
        |row| row.get(0),
    )?;
    if used + data.len() as u64 > FILES_MAX {
        if let Some(file) = &attach.file_id {
            transaction.execute("DELETE FROM draft_files WHERE id = ?1", [file])?;
            transaction.commit()?;
        }
        return Err(Error::invalid(
            "The files of an email can be at most 18 MB together.",
        ));
    }
    let file = match &attach.file_id {
        Some(file) => {
            let known = transaction.execute(
                "UPDATE draft_files SET content = CAST(content || ?3 AS BLOB), whole = ?4
                 WHERE id = ?1 AND draft_id = ?2 AND NOT whole",
                (file, &attach.id, data, attach.last),
            )?;
            if known == 0 {
                return Err(Error::not_found("This file is no longer here."));
            }
            file.clone()
        }
        None => {
            let name = optional_line(&attach.name, "file name", 255)?;
            let mime = attach
                .mime
                .parse::<ContentType>()
                .map_or("application/octet-stream", |_| attach.mime.as_str());
            let file = new_id(&transaction)?;
            transaction.execute(
                "INSERT INTO draft_files (id, draft_id, name, mime, content, whole)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
                (
                    &file,
                    &attach.id,
                    if name.is_empty() { "file" } else { &name },
                    mime,
                    data,
                    attach.last,
                ),
            )?;
            file
        }
    };
    transaction.commit()?;
    Ok(file)
}

pub fn detach(connection: &Connection, draft: &str, file: &str) -> Result<()> {
    editable(connection, draft)?;
    connection.execute(
        "DELETE FROM draft_files WHERE id = ?1 AND draft_id = ?2",
        (file, draft),
    )?;
    Ok(())
}

/// An email that is ready to go out, and the copy for the Sent folder.
pub struct Ready {
    pub message: Message,
    pub copy: Vec<u8>,
}

/// Builds the email, or says what is still missing.
pub fn ready(connection: &Connection, id: &str) -> Result<Ready> {
    let draft = get(connection, id)?;
    let account = accounts::get(connection, &draft.account_id)?;
    let (to, cc, bcc) = (people(&draft.to)?, people(&draft.cc)?, people(&draft.bcc)?);
    let count = to.len() + cc.len() + bcc.len();
    if count == 0 {
        return Err(Error::invalid("Say who the email is to."));
    }
    if count > RECIPIENTS_MAX {
        return Err(Error::invalid(format!(
            "An email can go to at most {RECIPIENTS_MAX} people."
        )));
    }
    let (message_id, in_reply_to, refs): (String, String, String) = connection.query_row(
        "SELECT message_id, in_reply_to, refs FROM drafts WHERE id = ?1",
        [id],
        |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?)),
    )?;
    let failed = |cause: &dyn std::fmt::Display| {
        Error::internal("This email could not be put together.", cause)
    };
    let address = account.email.parse().map_err(|cause| failed(&cause))?;
    let name = (!account.name.is_empty()).then(|| account.name.clone());
    let mut builder = Message::builder()
        .from(Mailbox::new(name, address))
        .date_now()
        .message_id(Some(format!("<{message_id}>")))
        .subject(&draft.subject);
    for person in to {
        builder = builder.to(person);
    }
    for person in cc {
        builder = builder.cc(person);
    }
    for person in bcc {
        builder = builder.bcc(person);
    }
    if !in_reply_to.is_empty() {
        builder = builder.in_reply_to(format!("<{in_reply_to}>"));
    }
    if !refs.is_empty() {
        let refs: Vec<_> = refs.split(' ').map(|id| format!("<{id}>")).collect();
        builder = builder.references(refs.join(" "));
    }
    let text = SinglePart::plain(draft.body);
    let mut files = connection.prepare(
        "SELECT name, mime, content FROM draft_files WHERE draft_id = ?1 AND whole ORDER BY rowid",
    )?;
    let files = files
        .query_map([id], |row| {
            Ok((
                row.get::<_, String>(0)?,
                row.get::<_, String>(1)?,
                row.get::<_, Vec<u8>>(2)?,
            ))
        })?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    let content = if files.is_empty() {
        None
    } else {
        let mut parts = MultiPart::mixed().singlepart(text.clone());
        for (name, mime, content) in files {
            let mime = mime
                .parse()
                .or_else(|_| "application/octet-stream".parse())
                .map_err(|cause: lettre::message::header::ContentTypeErr| failed(&cause))?;
            parts = parts.singlepart(Attachment::new(name).body(Body::new(content), mime));
        }
        Some(parts)
    };
    let build = |builder: lettre::message::MessageBuilder| {
        match &content {
            Some(parts) => builder.multipart(parts.clone()),
            None => builder.singlepart(text.clone()),
        }
        .map_err(|cause| failed(&cause))
    };
    // Only the person's own copy says who got a hidden copy.
    let copy = build(builder.clone().keep_bcc())?.formatted();
    Ok(Ready {
        message: build(builder)?,
        copy,
    })
}

pub fn mark(
    connection: &Connection,
    id: &str,
    status: &str,
    problem: &str,
) -> rusqlite::Result<()> {
    connection.execute(
        "UPDATE drafts SET status = ?2, problem = ?3 WHERE id = ?1",
        (id, status, problem),
    )?;
    Ok(())
}

/// Forgets the drafts whose copy is in Sent. That settles whether an email went out after all.
pub fn settle(connection: &Connection, account_id: &str) -> rusqlite::Result<bool> {
    let sent = connection.execute(
        "DELETE FROM drafts WHERE account_id = ?1 AND status = 'unsure' AND EXISTS (
             SELECT 1 FROM messages JOIN folders ON folders.id = folder_id
             WHERE messages.account_id = ?1 AND role = 'sent'
               AND messages.message_id = drafts.message_id
         )",
        [account_id],
    )?;
    Ok(sent > 0)
}

/// Chitti stopped in the middle of sending these, so nobody knows whether they went out.
pub fn recover(connection: &Connection) -> rusqlite::Result<()> {
    connection.execute(
        "UPDATE drafts SET status = 'unsure', problem = ?1 WHERE status = 'sending'",
        [UNSURE],
    )?;
    connection.execute("DELETE FROM draft_files WHERE NOT whole", [])?;
    Ok(())
}

pub const UNSURE: &str = "The connection broke while this was being sent, so it may have gone out. \
                          Look in Sent before you send it again.";
