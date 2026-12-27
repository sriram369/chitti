//! Hands finished emails to the server for outgoing mail.

use std::time::Duration;

use lettre::Message;
use lettre::transport::smtp::Error as SmtpError;
use lettre::transport::smtp::authentication::{Credentials, DEFAULT_MECHANISMS};
use lettre::transport::smtp::client::{SmtpConnection, TlsParameters};
use lettre::transport::smtp::extension::ClientId;

use super::accounts::Account;
use super::server::{Reached, Security, Trouble, refused, said};

/// Long enough for a server that checks a large email before it accepts it.
const TIMEOUT: Duration = Duration::from_secs(60);

/// The server's own words, without the ones the library puts in front.
fn reason(error: &SmtpError) -> String {
    let text = error.to_string();
    match text.split_once(": ") {
        Some((_, reason)) => reason.to_owned(),
        None => text,
    }
}

fn trouble(host: &str, error: &SmtpError) -> Trouble {
    if error.is_tls() {
        return Trouble::new(
            format!("{host} could not prove who it is, so Chitti did not send your password."),
            error,
        );
    }
    if error.is_transient() || error.is_permanent() {
        return Trouble::new(format!("{host} refused.{}", said(&reason(error))), error);
    }
    Trouble {
        broken: true,
        ..Trouble::new(
            format!("{host} did not answer. Check your internet connection."),
            error,
        )
    }
}

/// Connects and signs in. Nothing has been sent when this fails.
pub fn sign_in(account: &Account, password: &str) -> Reached<SmtpConnection> {
    let server = &account.smtp;
    let host = server.host.trim_matches(['[', ']']);
    let hello = ClientId::default();
    let failed = |error: SmtpError| trouble(host, &error);
    let tls = match server.security {
        Security::None => None,
        _ => Some(
            TlsParameters::builder(host.to_owned())
                .build_rustls()
                .map_err(failed)?,
        ),
    };
    let wrapped = tls.as_ref().filter(|_| server.security == Security::Tls);
    let mut connection =
        SmtpConnection::connect((host, server.port), Some(TIMEOUT), &hello, wrapped, None)
            .map_err(failed)?;
    if let (Security::StartTls, Some(tls)) = (server.security, &tls) {
        if !connection.can_starttls() {
            connection.abort();
            return Err(Trouble::new(
                format!("{host} does not offer encryption, so Chitti did not send your password."),
                "STARTTLS missing",
            ));
        }
        connection.starttls(tls, &hello).map_err(failed)?;
    }
    // A program on this computer may trust everyone who reaches it.
    let open = connection
        .server_info()
        .get_auth_mechanism(DEFAULT_MECHANISMS)
        .is_none()
        && server.security == Security::None;
    if !open {
        let credentials = Credentials::new(account.username.clone(), password.to_owned());
        connection
            .auth(DEFAULT_MECHANISMS, &credentials)
            .map_err(|error| {
                if error.is_permanent() {
                    Trouble {
                        signed_out: true,
                        ..Trouble::new(refused(host, &reason(&error)), "sign-in refused")
                    }
                } else {
                    failed(error)
                }
            })?;
    }
    Ok(connection)
}

pub enum Sent {
    Yes,
    /// The server refused it, so nobody got it.
    No(Trouble),
    /// The connection broke in the middle.
    Unsure(String),
}

pub fn send(account: &Account, mut connection: SmtpConnection, message: &Message) -> Sent {
    match connection.send(message.envelope(), &message.formatted()) {
        Ok(_) => {
            let _ = connection.quit();
            Sent::Yes
        }
        Err(error) if error.is_transient() || error.is_permanent() || error.is_client() => {
            connection.abort();
            Sent::No(trouble(&account.smtp.host, &error))
        }
        Err(error) => Sent::Unsure(error.to_string()),
    }
}
