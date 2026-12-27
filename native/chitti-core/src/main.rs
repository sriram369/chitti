//! Chitti's own records: agents today, meeting rooms, contacts and mail next.
//!
//! The server starts this program and talks to it over stdin and stdout, one JSON object per
//! line. It opens no port, so the server's sign-in is the only way in, and it stops when the
//! server closes stdin.

mod agents;
mod error;
mod instructions;
mod store;

use std::io::{self, BufRead, Read, Write};
use std::path::PathBuf;
use std::process::ExitCode;

use serde::de::DeserializeOwned;
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};

use agents::Agents;
use error::{Error, Result};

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

fn handle(agents: &mut Agents, method: &str, value: Value) -> Result<Value> {
    match method {
        "agents.list" => result(agents.list()?),
        "agents.create" => result(agents.create(&params(value)?)?),
        "agents.update" => result(agents.update(&params(value)?)?),
        "agents.link" => result(agents.link(&params(value)?)?),
        "agents.archive" => result(agents.archive(&params(value)?)?),
        "agents.restore" => result(agents.restore(&params(value)?)?),
        "agents.readInstructions" => result(agents.read_instructions(&params(value)?)?),
        "agents.saveInstructions" => result(agents.save_instructions(&params(value)?)?),
        _ => Err(Error::invalid(
            "This version of Chitti does not know that request.",
        )),
    }
}

fn send(output: &mut impl Write, value: &Value) -> io::Result<()> {
    serde_json::to_writer(&mut *output, value)?;
    output.write_all(b"\n")?;
    output.flush()
}

fn serve(mut agents: Agents, mut input: impl BufRead, mut output: impl Write) -> io::Result<()> {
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
        let answer = match handle(&mut agents, &request.method, request.params) {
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
        store::open(&database)
            .and_then(|connection| Agents::new(connection, home))
            .map_err(|error| format!("{} {}", error.message, error.detail.unwrap_or_default()))
    });
    let served = started.and_then(|agents| {
        serve(agents, io::stdin().lock(), io::stdout().lock()).map_err(|cause| cause.to_string())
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
        let connection = store::open(&dir.path().join("chitti.sqlite")).unwrap();
        let agents = Agents::new(connection, dir.path().join("agents")).unwrap();
        let mut output = Vec::new();
        let served = serve(agents, input.as_bytes(), &mut output);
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
