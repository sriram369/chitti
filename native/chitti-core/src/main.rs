//! Chitti's own records: agents, meeting rooms and customers.
//!
//! The server starts this program and talks to it over stdin and stdout, one JSON object per
//! line. It opens no port, so the server's sign-in is the only way in, and it stops when the
//! server closes stdin.

mod agents;
mod crm;
mod error;
mod input;
mod instructions;
mod rooms;
mod search;
mod store;

use std::io::{self, BufRead, Read, Write};
use std::path::{Path, PathBuf};
use std::process::ExitCode;
use std::rc::Rc;

use serde::de::DeserializeOwned;
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};

use agents::Agents;
use crm::{Customers, Payments, Suggestions};
use error::{Error, Result};
use rooms::Rooms;

const PROTOCOL: u32 = 1;
const MAX_LINE_BYTES: u64 = 4 * 1024 * 1024;

#[derive(Deserialize)]
struct Request {
    id: String,
    method: String,
    #[serde(default)]
    params: Value,
}

fn params<T: DeserializeOwned>(value: Value) -> Result<T> {
    serde_json::from_value(value).map_err(|cause| Error {
        detail: Some(cause.to_string()),
        ..Error::invalid("This request is not valid.")
    })
}

fn result(value: impl Serialize) -> Result<Value> {
    serde_json::to_value(value)
        .map_err(|cause| Error::internal("The answer could not be written.", cause))
}

struct Records {
    agents: Agents,
    rooms: Rooms,
    customers: Customers,
    payments: Payments,
    suggestions: Suggestions,
}

impl Records {
    fn open(database: &Path, agents_dir: PathBuf) -> Result<Self> {
        let connection = Rc::new(store::open(database)?);
        Ok(Self {
            agents: Agents::new(connection.clone(), agents_dir)?,
            rooms: Rooms::new(connection.clone()),
            customers: Customers::new(connection.clone()),
            payments: Payments::new(connection.clone()),
            suggestions: Suggestions::new(connection),
        })
    }

    fn handle(&mut self, method: &str, value: Value) -> Result<Value> {
        let Self {
            agents,
            rooms,
            customers,
            payments,
            suggestions,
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
            _ => Err(Error::invalid(
                "This version of Chitti does not know that request.",
            )),
        }
    }
}

fn send(output: &mut impl Write, value: &Value) -> io::Result<()> {
    serde_json::to_writer(&mut *output, value)?;
    output.write_all(b"\n")?;
    output.flush()
}

fn serve(mut records: Records, mut input: impl BufRead, mut output: impl Write) -> io::Result<()> {
    send(
        &mut output,
        &json!({ "hello": { "protocol": PROTOCOL, "version": env!("CARGO_PKG_VERSION") } }),
    )?;
    let mut line = Vec::new();
    loop {
        line.clear();
        let read = input
            .by_ref()
            .take(MAX_LINE_BYTES)
            .read_until(b'\n', &mut line)?;
        if read == 0 {
            return Ok(());
        }
        if line.last() != Some(&b'\n') && read as u64 == MAX_LINE_BYTES {
            return Err(io::Error::new(
                io::ErrorKind::InvalidData,
                "request line is too long",
            ));
        }
        // Without an id there is nobody to answer, so a broken line ends the session.
        let request: Request = serde_json::from_slice(&line)?;
        let answer = match records.handle(&request.method, request.params) {
            Ok(value) => json!({ "id": request.id, "ok": value }),
            Err(error) => {
                if let Some(detail) = &error.detail {
                    eprintln!("{} failed: {detail}", request.method);
                }
                json!({
                    "id": request.id,
                    "error": { "code": error.code.as_str(), "message": error.message },
                })
            }
        };
        send(&mut output, &answer)?;
    }
}

fn arguments() -> std::result::Result<(PathBuf, PathBuf), String> {
    let (mut database, mut agents) = (None, None);
    let mut arguments = std::env::args_os().skip(1);
    while let Some(flag) = arguments.next() {
        let value = arguments.next().map(PathBuf::from);
        match flag.to_str() {
            Some("--database") => database = value,
            Some("--agents-dir") => agents = value,
            _ => return Err(format!("unknown argument {}", flag.to_string_lossy())),
        }
    }
    match (database, agents) {
        (Some(database), Some(agents)) if database.is_absolute() && agents.is_absolute() => {
            Ok((database, agents))
        }
        _ => {
            Err("usage: chitti-core --database <absolute path> --agents-dir <absolute path>".into())
        }
    }
}

fn main() -> ExitCode {
    let started = arguments().and_then(|(database, home)| {
        Records::open(&database, home)
            .map_err(|error| format!("{} {}", error.message, error.detail.unwrap_or_default()))
    });
    let served = started.and_then(|records| {
        serve(records, io::stdin().lock(), io::stdout().lock()).map_err(|cause| cause.to_string())
    });
    match served {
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
        assert_eq!(lines[0]["hello"]["protocol"], PROTOCOL);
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
