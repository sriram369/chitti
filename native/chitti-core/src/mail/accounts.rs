//! The mailboxes the person connected.

use rusqlite::{Connection, OptionalExtension, Row, named_params};
use serde::{Deserialize, Serialize};

use super::server::{Security, Server};
use crate::error::{Error, Result};
use crate::input::{line, now, optional_line};
use crate::store::new_id;

const ADDRESS_MAX: usize = 254;
const NAME_MAX: usize = 120;
const PASSWORD_MAX: usize = 1_000;

#[derive(Debug, Clone)]
pub struct Account {
    pub id: String,
    pub email: String,
    /// The name other people see on mail from this account.
    pub name: String,
    pub username: String,
    pub imap: Server,
    pub smtp: Server,
}

impl Account {
    /// The name of its password in the keychain, readable for a person who looks there.
    pub fn secret(&self) -> String {
        format!("{} ({})", self.email, self.id)
    }

    /// Gmail puts a copy of what it sends in Sent by itself.
    pub fn files_sent_mail(&self) -> bool {
        ["gmail.com", "googlemail.com"]
            .iter()
            .any(|host| self.smtp.host.ends_with(host))
    }
}

/// An account with how it is doing, for the person.
#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Overview {
    id: String,
    email: String,
    name: String,
    username: String,
    imap: Server,
    smtp: Server,
    agents_may_read: bool,
    /// Why the newest look at the server failed, or empty.
    problem: String,
    signed_out: bool,
    synced_at: Option<i64>,
    unread: u32,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Connect {
    pub email: String,
    #[serde(default)]
    pub name: String,
    /// Left empty when it is the email address, as it nearly always is.
    #[serde(default)]
    pub username: String,
    pub password: String,
    pub imap: Server,
    pub smtp: Server,
    pub agents_may_read: bool,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Update {
    pub id: String,
    pub name: Option<String>,
    pub password: Option<String>,
    pub agents_may_read: Option<bool>,
}

pub fn address(value: &str) -> Result<String> {
    let value = line(value, "email address", ADDRESS_MAX)?;
    value
        .parse::<lettre::Address>()
        .map(|address| address.to_string())
        .map_err(|_| Error::invalid(format!("\"{value}\" is not an email address.")))
}

pub fn password(value: &str) -> Result<&str> {
    if value.is_empty() {
        Err(Error::invalid("Enter the password."))
    } else if value.len() > PASSWORD_MAX || value.chars().any(char::is_control) {
        Err(Error::invalid(
            "The password has a character that cannot be used.",
        ))
    } else {
        Ok(value)
    }
}

impl Connect {
    /// The account as it would be saved. Nothing has been tried yet.
    pub fn checked(&self, connection: &Connection) -> Result<Account> {
        let email = address(&self.email)?;
        password(&self.password)?;
        let known: bool = connection.query_row(
            "SELECT EXISTS (SELECT 1 FROM accounts WHERE email = ?1)",
            [&email],
            |row| row.get(0),
        )?;
        if known {
            return Err(Error {
                code: crate::error::Code::Conflict,
                ..Error::invalid(format!("{email} is already connected."))
            });
        }
        let username = optional_line(&self.username, "user name", ADDRESS_MAX)?;
        Ok(Account {
            id: new_id(connection)?,
            name: optional_line(&self.name, "name", NAME_MAX)?,
            username: if username.is_empty() {
                email.clone()
            } else {
                username
            },
            email,
            imap: self.imap.checked("server for incoming mail")?,
            smtp: self.smtp.checked("server for outgoing mail")?,
        })
    }
}

const COLUMNS: &str = "id, email, name, username, imap_host, imap_port, imap_security, smtp_host, \
                       smtp_port, smtp_security";

fn server(row: &Row<'_>, start: usize) -> rusqlite::Result<Server> {
    Ok(Server {
        host: row.get(start)?,
        port: row.get(start + 1)?,
        security: Security::from_str(&row.get::<_, String>(start + 2)?),
    })
}

fn read(row: &Row<'_>) -> rusqlite::Result<Account> {
    Ok(Account {
        id: row.get(0)?,
        email: row.get(1)?,
        name: row.get(2)?,
        username: row.get(3)?,
        imap: server(row, 4)?,
        smtp: server(row, 7)?,
    })
}

pub fn all(connection: &Connection) -> Result<Vec<Account>> {
    let mut statement = connection.prepare(&format!(
        "SELECT {COLUMNS} FROM accounts ORDER BY created_at, id"
    ))?;
    let accounts = statement
        .query_map([], read)?
        .collect::<rusqlite::Result<_>>()?;
    Ok(accounts)
}

/// Why agents have no email, for an agent to pass on. Someone who turned on Gmail under Apps may ask
/// an agent that cannot use it, because only Claude can.
pub fn none_for_agents(connection: &Connection) -> Result<Error> {
    let any: bool = connection.query_row("SELECT EXISTS (SELECT 1 FROM accounts)", [], |row| {
        row.get(0)
    })?;
    Ok(Error::invalid(if any {
        "The user has not let agents use any email account. They can turn it on in Chitti under \
         Email, Accounts."
    } else {
        "No account is connected on the Email page. If you run on Claude and have tools for the \
         user's Gmail, use those. If not, tell the user the two ways: connect an account under \
         Email, or turn on Gmail under Apps and ask an agent that runs on Claude."
    }))
}

pub fn get(connection: &Connection, id: &str) -> Result<Account> {
    connection
        .query_row(
            &format!("SELECT {COLUMNS} FROM accounts WHERE id = ?1"),
            [id],
            read,
        )
        .optional()?
        .ok_or_else(|| Error::not_found("This email account is no longer connected."))
}

pub fn overview(connection: &Connection) -> Result<Vec<Overview>> {
    let mut statement = connection.prepare(&format!(
        "SELECT {COLUMNS}, agents_may_read, problem, signed_out, synced_at, (
             SELECT count(*) FROM messages JOIN folders ON folders.id = folder_id
             WHERE messages.account_id = accounts.id AND role = 'inbox' AND unread AND NOT hidden
         )
         FROM accounts ORDER BY created_at, id"
    ))?;
    let accounts = statement
        .query_map([], |row| {
            let account = read(row)?;
            Ok(Overview {
                id: account.id,
                email: account.email,
                name: account.name,
                username: account.username,
                imap: account.imap,
                smtp: account.smtp,
                agents_may_read: row.get(10)?,
                problem: row.get(11)?,
                signed_out: row.get(12)?,
                synced_at: row.get(13)?,
                unread: row.get(14)?,
            })
        })?
        .collect::<rusqlite::Result<_>>()?;
    Ok(accounts)
}

pub fn insert(connection: &Connection, account: &Account, agents_may_read: bool) -> Result<()> {
    connection.execute(
        "INSERT INTO accounts (id, email, name, username, imap_host, imap_port, imap_security,
                               smtp_host, smtp_port, smtp_security, agents_may_read, created_at)
         VALUES (:id, :email, :name, :username, :imap_host, :imap_port, :imap_security,
                 :smtp_host, :smtp_port, :smtp_security, :agents_may_read, :now)",
        named_params! {
            ":id": account.id,
            ":email": account.email,
            ":name": account.name,
            ":username": account.username,
            ":imap_host": account.imap.host,
            ":imap_port": account.imap.port,
            ":imap_security": account.imap.security.as_str(),
            ":smtp_host": account.smtp.host,
            ":smtp_port": account.smtp.port,
            ":smtp_security": account.smtp.security.as_str(),
            ":agents_may_read": agents_may_read,
            ":now": now(),
        },
    )?;
    Ok(())
}

impl Update {
    /// Saves everything but the password, which goes to the keychain.
    pub fn apply(&self, connection: &Connection) -> Result<()> {
        let name = self
            .name
            .as_deref()
            .map(|name| optional_line(name, "name", NAME_MAX))
            .transpose()?;
        connection.execute(
            "UPDATE accounts SET name = coalesce(:name, name),
                                 agents_may_read = coalesce(:agents_may_read, agents_may_read)
             WHERE id = :id",
            named_params! {
                ":id": self.id,
                ":name": name,
                ":agents_may_read": self.agents_may_read,
            },
        )?;
        Ok(())
    }
}

pub fn delete(connection: &Connection, id: &str) -> Result<()> {
    connection.execute("DELETE FROM accounts WHERE id = ?1", [id])?;
    Ok(())
}

/// Takes the name the person already writes under, so nobody has to type it. Only while the account
/// is new: a name that was emptied later stays empty.
pub fn take_name(connection: &Connection, id: &str) -> rusqlite::Result<Option<String>> {
    connection
        .query_row(
            "UPDATE accounts SET name = (
                 SELECT from_name FROM messages JOIN folders ON folders.id = folder_id
                 WHERE messages.account_id = accounts.id AND role = 'sent' AND from_name <> ''
                   AND lower(from_address) = lower(accounts.email)
                 ORDER BY date DESC LIMIT 1
             )
             WHERE id = ?1 AND name = '' AND synced_at IS NULL AND EXISTS (
                 SELECT 1 FROM messages JOIN folders ON folders.id = folder_id
                 WHERE messages.account_id = accounts.id AND role = 'sent' AND from_name <> ''
                   AND lower(from_address) = lower(accounts.email)
             )
             RETURNING name",
            [id],
            |row| row.get(0),
        )
        .optional()
}

/// Notes how the newest look at the server went. Says whether that changed anything.
pub fn note(
    connection: &Connection,
    id: &str,
    problem: &str,
    signed_out: bool,
) -> rusqlite::Result<bool> {
    let changed = connection.execute(
        "UPDATE accounts SET problem = ?2, signed_out = ?3
         WHERE id = ?1 AND (problem <> ?2 OR signed_out <> ?3)",
        (id, problem, signed_out),
    )?;
    if problem.is_empty() {
        connection.execute(
            "UPDATE accounts SET synced_at = ?2 WHERE id = ?1",
            (id, now()),
        )?;
    }
    Ok(changed > 0)
}
