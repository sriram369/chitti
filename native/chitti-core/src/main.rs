//! Chitti's own records: agents, meeting rooms, customers and what agents ask and do in apps. As
//! `chitti-core mail` it looks after email instead, in a process of its own, so that network
//! trouble cannot reach the records.
//!
//! The server starts this program and talks to it over stdin and stdout, one JSON object per
//! line. It opens no port, so the server's sign-in is the only way in, and it stops when the
//! server closes stdin.

mod agents;
mod app_changes;
mod calendar_changes;
#[cfg(target_os = "macos")]
mod caller;
mod crm;
mod error;
mod input;
mod instructions;
mod mail;
mod protocol;
mod rooms;
mod search;
mod store;

use std::ffi::OsString;
use std::io::{self, BufRead, Write};
use std::path::{Path, PathBuf};
use std::process::ExitCode;
use std::rc::Rc;
use std::sync::Arc;

use serde_json::Value;

use agents::Agents;
use app_changes::AppChanges;
use calendar_changes::CalendarChanges;
use crm::{Customers, Payments, Suggestions};
use error::Result;
use protocol::{params, result};
use rooms::Rooms;
use store::RECORDS;

struct Records {
    agents: Agents,
    rooms: Rooms,
    customers: Customers,
    payments: Payments,
    suggestions: Suggestions,
    app_changes: AppChanges,
    calendar_changes: CalendarChanges,
}

impl Records {
    fn open(database: &Path, agents_dir: PathBuf) -> Result<Self> {
        let connection = Rc::new(store::open(database, RECORDS)?);
        Ok(Self {
            agents: Agents::new(connection.clone(), agents_dir)?,
            rooms: Rooms::new(connection.clone()),
            customers: Customers::new(connection.clone()),
            payments: Payments::new(connection.clone()),
            suggestions: Suggestions::new(connection.clone()),
            app_changes: AppChanges::new(connection.clone()),
            calendar_changes: CalendarChanges::new(connection),
        })
    }

    fn handle(&mut self, method: &str, value: Value) -> Result<Value> {
        let Self {
            agents,
            rooms,
            customers,
            payments,
            suggestions,
            app_changes,
            calendar_changes,
        } = self;
        match method {
            "agents.list" => result(agents.list()?),
            "agents.create" => result(agents.create(&params(value)?)?),
            "agents.update" => result(agents.update(&params(value)?)?),
            "agents.link" => result(agents.link(&params(value)?)?),
            "agents.archive" => result(agents.archive(&params(value)?)?),
            "agents.restore" => result(agents.restore(&params(value)?)?),
            "agents.readInstructions" => result(agents.read_instructions(&params(value)?)?),
            "agents.saveInstructions" => result(agents.save_instructions(&params(value)?)?),
            "rooms.list" => result(rooms.list()?),
            "rooms.create" => result(rooms.create(&params(value)?)?),
            "rooms.update" => result(rooms.update(&params(value)?)?),
            "rooms.archive" => result(rooms.archive(&params(value)?)?),
            "rooms.restore" => result(rooms.restore(&params(value)?)?),
            "rooms.messages" => result(rooms.messages(&params(value)?)?),
            "rooms.post" => result(rooms.post(&params(value)?)?),
            "rooms.linkMember" => result(rooms.link_member(&params(value)?)?),
            "rooms.unheard" => result(rooms.unheard(&params(value)?)?),
            "rooms.heard" => result(rooms.heard(&params(value)?)?),
            "rooms.seen" => result(rooms.seen(&params(value)?)?),
            "customers.list" => result(customers.list(&params(value)?)?),
            "customers.export" => result(customers.export(&params(value)?)?),
            "customers.get" => result(customers.get(&params(value)?)?),
            "customers.create" => result(customers.create(&params(value)?)?),
            "customers.update" => result(customers.update(&params(value)?)?),
            "customers.delete" => result(customers.delete(&params(value)?)?),
            "payments.list" => result(payments.list(&params(value)?)?),
            "payments.export" => result(payments.export(&params(value)?)?),
            "payments.create" => result(payments.create(&params(value)?)?),
            "payments.update" => result(payments.update(&params(value)?)?),
            "payments.delete" => result(payments.delete(&params(value)?)?),
            "suggestions.list" => result(suggestions.list()?),
            "suggestions.make" => result(suggestions.make(&params(value)?)?),
            "suggestions.accept" => result(suggestions.accept(&params(value)?)?),
            "suggestions.decline" => result(suggestions.decline(&params(value)?)?),
            "appChanges.list" => result(app_changes.list()?),
            "appChanges.get" => result(app_changes.get(&params(value)?)?),
            "appChanges.make" => result(app_changes.make(&params(value)?)?),
            "appChanges.remove" => result(app_changes.remove(&params(value)?)?),
            "calendarChanges.list" => result(calendar_changes.list()?),
            "calendarChanges.add" => result(calendar_changes.add(&params(value)?)?),
            _ => Err(protocol::unknown_method()),
        }
    }
}

fn serve(mut records: Records, input: impl BufRead, mut output: impl Write) -> io::Result<()> {
    protocol::send(&mut output, &protocol::hello())?;
    protocol::read(input, |request| {
        let outcome = records.handle(&request.method, request.params);
        let answer = protocol::answer(&request.id, &request.method, outcome);
        protocol::send(&mut output, &answer)
    })
}

enum Command {
    Records { database: PathBuf, agents: PathBuf },
    Mail { database: PathBuf },
}

fn arguments(arguments: impl Iterator<Item = OsString>) -> std::result::Result<Command, String> {
    let mut arguments = arguments.peekable();
    let mail = arguments.next_if(|argument| argument == "mail").is_some();
    let (mut database, mut agents) = (None, None);
    while let Some(flag) = arguments.next() {
        let value = arguments
            .next()
            .map(PathBuf::from)
            .filter(|path| path.is_absolute());
        match flag.to_str() {
            Some("--database") => database = value,
            Some("--agents-dir") if !mail => agents = value,
            _ => return Err(format!("unknown argument {}", flag.to_string_lossy())),
        }
    }
    match (mail, database, agents) {
        (true, Some(database), None) => Ok(Command::Mail { database }),
        (false, Some(database), Some(agents)) => Ok(Command::Records { database, agents }),
        _ => Err(
            "usage: chitti-core --database <absolute path> --agents-dir <absolute path>\n\
                  \u{20}      chitti-core mail --database <absolute path>"
                .into(),
        ),
    }
}

fn run(command: Command) -> std::result::Result<(), String> {
    let opening =
        |error: error::Error| format!("{} {}", error.message, error.detail.unwrap_or_default());
    let served = match command {
        Command::Records { database, agents } => {
            let records = Records::open(&database, agents).map_err(opening)?;
            serve(records, io::stdin().lock(), io::stdout().lock())
        }
        Command::Mail { database } => {
            let secrets = Arc::new(mail::Keychain::beside(database.clone()));
            let mail = mail::Mail::open(&database, secrets, io::stdout()).map_err(opening)?;
            mail.serve(io::stdin().lock())
        }
    };
    served.map_err(|cause| cause.to_string())
}

fn main() -> ExitCode {
    #[cfg(target_os = "macos")]
    if !caller::is_the_app() {
        eprintln!(
            "chitti-core: only the Chitti app starts this program. Agents hire and change agents \
             with their team_* tools, and write email with email_draft."
        );
        return ExitCode::FAILURE;
    }
    match arguments(std::env::args_os().skip(1)).and_then(run) {
        Ok(()) => ExitCode::SUCCESS,
        Err(message) => {
            eprintln!("chitti-core: {message}");
            ExitCode::FAILURE
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn run(input: &str) -> (io::Result<()>, Vec<Value>) {
        let dir = tempfile::tempdir().unwrap();
        let records =
            Records::open(&dir.path().join("chitti.sqlite"), dir.path().join("agents")).unwrap();
        let mut output = Vec::new();
        let served = serve(records, input.as_bytes(), &mut output);
        let lines = String::from_utf8(output).unwrap();
        (
            served,
            lines
                .lines()
                .map(|line| serde_json::from_str(line).unwrap())
                .collect(),
        )
    }

    #[test]
    fn answers_in_order_and_survives_a_refused_request() {
        let (served, lines) = run(concat!(
            r#"{"id":"1","method":"agents.create","params":{"name":"Atlas","designation":"Lead","avatar":"a"}}"#,
            "\n",
            r#"{"id":"2","method":"agents.create","params":{"name":"Atlas","designation":"Lead","avatar":"a"}}"#,
            "\n",
            r#"{"id":"3","method":"nope"}"#,
            "\n",
            r#"{"id":"4","method":"agents.create","params":{"name":"X","extra":1}}"#,
            "\n",
            r#"{"id":"5","method":"agents.list"}"#,
            "\n",
        ));
        served.unwrap();
        assert_eq!(lines[0]["hello"]["protocol"], protocol::PROTOCOL);
        assert_eq!(lines[1]["ok"]["name"], "Atlas");
        assert_eq!(lines[2]["error"]["code"], "conflict");
        assert_eq!(lines[3]["error"]["code"], "invalid");
        assert_eq!(lines[4]["error"]["code"], "invalid");
        assert_eq!(lines[5]["ok"].as_array().unwrap().len(), 1);
    }

    #[test]
    fn a_broken_line_ends_the_session() {
        let (served, lines) = run("not json\n");
        assert!(served.is_err());
        assert_eq!(lines.len(), 1);
    }
}
