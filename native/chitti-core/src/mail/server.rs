//! Reaches a mail server: finds it, checks who it is, and signs in.

use std::io::{self, ErrorKind, Read, Write};
use std::net::{IpAddr, TcpStream, ToSocketAddrs};
use std::sync::{Arc, OnceLock};
use std::time::Duration;

use rustls::pki_types::ServerName;
use rustls::{ClientConfig, ClientConnection, RootCertStore, StreamOwned};
use serde::{Deserialize, Serialize};

use crate::error::{Code, Error, Result};
use crate::input::line;

const CONNECT_TIMEOUT: Duration = Duration::from_secs(12);
const ANSWER_TIMEOUT: Duration = Duration::from_secs(30);

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum Security {
    /// Encrypted from the first byte.
    Tls,
    /// Asks for encryption first, and stops when the server has none.
    StartTls,
    /// Not encrypted, so only for a program on this computer.
    None,
}

impl Security {
    pub fn as_str(self) -> &'static str {
        match self {
            Security::Tls => "tls",
            Security::StartTls => "starttls",
            Security::None => "none",
        }
    }

    pub fn from_str(value: &str) -> Self {
        match value {
            "none" => Security::None,
            "starttls" => Security::StartTls,
            _ => Security::Tls,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(deny_unknown_fields)]
pub struct Server {
    pub host: String,
    pub port: u16,
    pub security: Security,
}

impl Server {
    pub fn checked(&self, label: &str) -> Result<Self> {
        let host = line(&self.host, label, 253)?.to_lowercase();
        if self.port == 0 {
            return Err(Error::invalid("Enter a port from 1 to 65535."));
        }
        if self.security == Security::None && !is_this_computer(&host) {
            return Err(Error::invalid(
                "Without encryption others could read your password. Choose TLS or STARTTLS.",
            ));
        }
        Ok(Self {
            host,
            ..self.clone()
        })
    }
}

fn is_this_computer(host: &str) -> bool {
    host == "localhost"
        || host
            .trim_matches(['[', ']'])
            .parse::<IpAddr>()
            .is_ok_and(|address| address.is_loopback())
}

/// Why a server could not be used.
#[derive(Debug)]
pub struct Trouble {
    /// The server knows the account and refused it, so trying again changes nothing.
    pub signed_out: bool,
    /// The connection broke, so a new one may work.
    pub broken: bool,
    pub message: String,
    pub detail: String,
}

pub type Reached<T> = std::result::Result<T, Trouble>;

impl Trouble {
    pub fn new(message: impl Into<String>, detail: impl ToString) -> Self {
        Self {
            signed_out: false,
            broken: false,
            message: message.into(),
            detail: detail.to_string(),
        }
    }

    fn no_answer(host: &str, cause: impl ToString) -> Self {
        Self {
            broken: true,
            ..Self::new(
                format!("{host} did not answer. Check your internet connection."),
                cause,
            )
        }
    }
}

impl From<Error> for Trouble {
    fn from(error: Error) -> Self {
        Self::new(error.message, error.detail.unwrap_or_default())
    }
}

impl From<rusqlite::Error> for Trouble {
    fn from(cause: rusqlite::Error) -> Self {
        Error::from(cause).into()
    }
}

impl From<Trouble> for Error {
    fn from(trouble: Trouble) -> Self {
        Error {
            code: if trouble.signed_out {
                Code::Refused
            } else if trouble.broken {
                Code::Unreachable
            } else {
                Code::Invalid
            },
            detail: (!trouble.detail.is_empty()).then_some(trouble.detail),
            ..Error::invalid(trouble.message)
        }
    }
}

pub trait Stream: Read + Write + Send {}
impl<T: Read + Write + Send> Stream for T {}

pub type Session = imap::Session<Box<dyn Stream>>;

fn tls() -> Arc<ClientConfig> {
    static CONFIG: OnceLock<Arc<ClientConfig>> = OnceLock::new();
    CONFIG
        .get_or_init(|| {
            let mut roots = RootCertStore::empty();
            let found = rustls_native_certs::load_native_certs();
            for error in &found.errors {
                eprintln!("a trusted certificate could not be read: {error}");
            }
            roots.add_parsable_certificates(found.certs);
            let provider = Arc::new(rustls::crypto::aws_lc_rs::default_provider());
            let config = ClientConfig::builder_with_provider(provider)
                .with_safe_default_protocol_versions()
                .expect("aws-lc supports the default TLS versions")
                .with_root_certificates(roots)
                .with_no_client_auth();
            Arc::new(config)
        })
        .clone()
}

fn dial(server: &Server) -> Reached<TcpStream> {
    let host = server.host.trim_matches(['[', ']']);
    let addresses = (host, server.port).to_socket_addrs().map_err(|cause| Trouble {
        broken: true,
        ..Trouble::new(
            format!("Chitti could not find {host}. Check the server's name and your internet connection."),
            cause,
        )
    })?;
    let mut last = io::Error::from(ErrorKind::AddrNotAvailable);
    for address in addresses {
        match TcpStream::connect_timeout(&address, CONNECT_TIMEOUT) {
            Ok(socket) => {
                let ready = socket
                    .set_read_timeout(Some(ANSWER_TIMEOUT))
                    .and_then(|()| socket.set_write_timeout(Some(ANSWER_TIMEOUT)))
                    .and_then(|()| socket.set_nodelay(true));
                return ready
                    .map(|()| socket)
                    .map_err(|cause| Trouble::no_answer(host, cause));
            }
            Err(cause) => last = cause,
        }
    }
    Err(Trouble::no_answer(host, last))
}

fn encrypt(server: &Server, mut socket: TcpStream) -> Reached<Box<dyn Stream>> {
    let host = server.host.trim_matches(['[', ']']).to_owned();
    let name = ServerName::try_from(host.clone())
        .map_err(|cause| Trouble::new("Check the server's name.", cause))?;
    let mut connection = ClientConnection::new(tls(), name)
        .map_err(|cause| Trouble::new("Chitti could not start encryption.", cause))?;
    while connection.is_handshaking() {
        connection.complete_io(&mut socket).map_err(|cause| {
            let refused = cause
                .get_ref()
                .is_some_and(|inner| inner.is::<rustls::Error>());
            if refused {
                Trouble::new(
                    format!(
                        "{host} could not prove who it is, so Chitti did not send your password."
                    ),
                    cause,
                )
            } else {
                Trouble::no_answer(&host, cause)
            }
        })?;
    }
    Ok(Box::new(StreamOwned::new(connection, socket)))
}

/// Reads one line byte by byte. Nothing after it may be kept, because a stranger in between could
/// have written it before the encryption began.
fn plain_line(socket: &mut TcpStream) -> io::Result<String> {
    let mut line = Vec::new();
    let mut byte = [0];
    while line.len() < 4096 {
        socket.read_exact(&mut byte)?;
        if byte[0] == b'\n' {
            break;
        }
        line.push(byte[0]);
    }
    Ok(String::from_utf8_lossy(&line).trim().to_owned())
}

fn start_tls(server: &Server, mut socket: TcpStream) -> Reached<Box<dyn Stream>> {
    let mut ask = || -> io::Result<bool> {
        plain_line(&mut socket)?;
        socket.write_all(b"a STARTTLS\r\n")?;
        loop {
            let line = plain_line(&mut socket)?;
            if let Some(answer) = line.strip_prefix("a ") {
                return Ok(answer.to_uppercase().starts_with("OK"));
            }
            if line.is_empty() {
                return Err(ErrorKind::UnexpectedEof.into());
            }
        }
    };
    match ask() {
        Ok(true) => encrypt(server, socket),
        Ok(false) => Err(Trouble::new(
            format!(
                "{} does not offer encryption, so Chitti did not send your password.",
                server.host
            ),
            "STARTTLS refused",
        )),
        Err(cause) => Err(Trouble::no_answer(&server.host, cause)),
    }
}

/// What the server itself said, for the person to look up.
pub fn said(reason: &str) -> String {
    let reason: String = reason
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" ")
        .chars()
        .filter(|character| !character.is_control())
        .take(200)
        .collect();
    if reason.is_empty() {
        String::new()
    } else {
        format!(" The server said: {reason}")
    }
}

/// Puts a failure of an IMAP command into words.
pub fn trouble(host: &str, error: imap::Error) -> Trouble {
    let detail = error.to_string();
    match error {
        imap::Error::No(no) => {
            Trouble::new(format!("{host} refused.{}", said(&no.information)), detail)
        }
        imap::Error::Io(_) | imap::Error::ConnectionLost | imap::Error::Bye(_) => {
            Trouble::no_answer(host, detail)
        }
        _ => Trouble {
            // What follows on this connection could be read as the answer to something else.
            broken: true,
            ..Trouble::new(
                format!("{host} gave an answer Chitti does not understand."),
                detail,
            )
        },
    }
}

pub fn sign_in(server: &Server, username: &str, password: &str) -> Reached<Session> {
    let socket = dial(server)?;
    let host = &server.host;
    let (stream, greeted) = match server.security {
        Security::Tls => (encrypt(server, socket)?, false),
        Security::StartTls => (start_tls(server, socket)?, true),
        Security::None => (Box::new(socket) as Box<dyn Stream>, false),
    };
    let mut client = imap::Client::new(stream);
    if !greeted {
        client
            .read_greeting()
            .map_err(|error| trouble(host, error))?;
    }
    client
        .login(username, password)
        .map_err(|(error, _)| match error {
            imap::Error::No(no) => Trouble {
                signed_out: true,
                ..Trouble::new(refused(host, &no.information), "sign-in refused")
            },
            // The command holds the password, so its error text stays out of the log.
            imap::Error::Validate(_) | imap::Error::Bad(_) => Trouble {
                signed_out: true,
                ..Trouble::new(refused(host, ""), "sign-in not understood")
            },
            other => trouble(host, other),
        })
}

pub fn refused(host: &str, reason: &str) -> String {
    format!(
        "{host} did not accept the address and password.{}",
        said(reason)
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_password_only_travels_unencrypted_inside_this_computer() {
        let server = |host: &str| Server {
            host: host.into(),
            port: 143,
            security: Security::None,
        };
        for near in ["localhost", "127.0.0.1", "[::1]"] {
            assert!(server(near).checked("server").is_ok(), "{near}");
        }
        for far in ["mail.example.com", "192.168.1.4", "localhost.example.com"] {
            assert!(server(far).checked("server").is_err(), "{far}");
        }
    }
}
