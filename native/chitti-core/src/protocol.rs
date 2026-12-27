//! The lines the server and this program write to each other, one JSON object each.

use std::io::{self, BufRead, Read, Write};

use serde::de::DeserializeOwned;
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};

use crate::error::{Error, Result};

pub const PROTOCOL: u32 = 1;
const MAX_LINE_BYTES: u64 = 4 * 1024 * 1024;

#[derive(Deserialize)]
pub struct Request {
    pub id: String,
    pub method: String,
    #[serde(default)]
    pub params: Value,
}

pub fn params<T: DeserializeOwned>(value: Value) -> Result<T> {
    serde_json::from_value(value).map_err(|cause| Error {
        detail: Some(cause.to_string()),
        ..Error::invalid("This request is not valid.")
    })
}

pub fn result(value: impl Serialize) -> Result<Value> {
    serde_json::to_value(value)
        .map_err(|cause| Error::internal("The answer could not be written.", cause))
}

pub fn unknown_method() -> Error {
    Error::invalid("This version of Chitti does not know that request.")
}

pub fn hello() -> Value {
    json!({ "hello": { "protocol": PROTOCOL, "version": env!("CARGO_PKG_VERSION") } })
}

/// The line that answers a request. What went wrong inside goes to the log, not to the person.
pub fn answer(id: &str, method: &str, outcome: Result<Value>) -> Value {
    match outcome {
        Ok(value) => json!({ "id": id, "ok": value }),
        Err(error) => {
            if let Some(detail) = &error.detail {
                eprintln!("{method} failed: {detail}");
            }
            json!({ "id": id, "error": { "code": error.code.as_str(), "message": error.message } })
        }
    }
}

pub fn send(output: &mut impl Write, value: &Value) -> io::Result<()> {
    let mut line = serde_json::to_vec(value)?;
    line.push(b'\n');
    output.write_all(&line)?;
    output.flush()
}

/// Hands every request to `handle` until the server closes stdin.
pub fn read(
    mut input: impl BufRead,
    mut handle: impl FnMut(Request) -> io::Result<()>,
) -> io::Result<()> {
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
        handle(serde_json::from_slice(&line)?)?;
    }
}
