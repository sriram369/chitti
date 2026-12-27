//! The messages that were copied from the mail servers.

use rusqlite::{Connection, OptionalExtension, Row, named_params};
use serde::{Deserialize, Serialize};

use super::message::{self, Content, Outline, Person};
use crate::error::{Error, Result};
use crate::store::new_id;

const PAGE_MAX: u32 = 1_000;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Role {
    Inbox,
    Sent,
    Archive,
    Trash,
}

impl Role {
    pub fn as_str(self) -> &'static str {
        match self {
            Role::Inbox => "inbox",
            Role::Sent => "sent",
            Role::Archive => "archive",
            Role::Trash => "trash",
        }
    }
}

#[derive(Debug, Clone, Copy, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum View {
    Inbox,
    Unread,
    Starred,
    Sent,
    Archive,
    /// Everything, for the search and for agents.
    All,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Query {
    pub view: View,
    pub account_id: Option<String>,
    #[serde(default)]
    pub search: String,
    pub limit: u32,
    /// Only what agents may see.
    #[serde(default)]
    pub for_agent: bool,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Summary {
    pub id: String,
    pub account_id: String,
    pub folder: String,
    pub from: Person,
    pub recipients: Vec<Person>,
    pub subject: String,
    pub date: i64,
    pub snippet: String,
    pub unread: bool,
    pub starred: bool,
    pub has_files: bool,
}

#[derive(Debug, Serialize)]
pub struct Page {
    pub messages: Vec<Summary>,
    /// How many match, whether shown or not.
    pub count: u32,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Opened {
    #[serde(flatten)]
    pub summary: Summary,
    #[serde(flatten)]
    pub content: Content,
}

/// Where a message is on its server.
#[derive(Debug, Clone)]
pub struct Place {
    pub account_id: String,
    pub path: String,
    pub uid_validity: Option<u32>,
    pub uid: u32,
    pub complete: bool,
}

const SUMMARY: &str = "messages.id, messages.account_id, role, from_name, from_address, recipients, \
                       subject, date, snippet, unread, starred, files";

fn summary(row: &Row<'_>) -> rusqlite::Result<Summary> {
    Ok(Summary {
        id: row.get(0)?,
        account_id: row.get(1)?,
        folder: row.get(2)?,
        from: Person {
            name: row.get(3)?,
            address: row.get(4)?,
        },
        recipients: serde_json::from_str(&row.get::<_, String>(5)?).unwrap_or_default(),
        subject: row.get(6)?,
        date: row.get(7)?,
        snippet: row.get(8)?,
        unread: row.get(9)?,
        starred: row.get(10)?,
        has_files: row.get(11)?,
    })
}

/// Gmail keeps every message in its archive too, and mail to oneself is in the inbox and in Sent.
/// Such a message is shown once, from the first of these folders that has it.
const ONCE: &str = "NOT EXISTS (
    SELECT 1 FROM messages other JOIN folders place ON place.id = other.folder_id
    WHERE other.account_id = messages.account_id AND other.message_id = messages.message_id
      AND messages.message_id <> '' AND NOT other.hidden
      AND CASE place.role WHEN 'inbox' THEN 0 WHEN 'sent' THEN 1 ELSE 2 END
        < CASE folders.role WHEN 'inbox' THEN 0 WHEN 'sent' THEN 1 ELSE 2 END
)";

pub fn list(connection: &Connection, query: &Query) -> Result<Page> {
    if query.for_agent {
        let any: bool = connection.query_row(
            "SELECT EXISTS (SELECT 1 FROM accounts WHERE agents_may_read)",
            [],
            |row| row.get(0),
        )?;
        // An empty answer would sound as if there were no email.
        if !any {
            return Err(Error::invalid(
                "The user has not let agents read any email account. They can turn it on in Chitti \
                 under Email, Accounts.",
            ));
        }
    }
    let view = match query.view {
        View::Inbox => "role = 'inbox'".to_owned(),
        View::Unread => "role = 'inbox' AND unread".to_owned(),
        View::Sent => "role = 'sent'".to_owned(),
        View::Archive => format!("role = 'archive' AND {ONCE}"),
        View::Starred => format!("starred AND {ONCE}"),
        View::All => ONCE.to_owned(),
    };
    let from = format!(
        "FROM messages JOIN folders ON folders.id = folder_id
         JOIN accounts ON accounts.id = messages.account_id
         WHERE {view} AND NOT hidden
           AND (:account IS NULL OR messages.account_id = :account)
           AND (NOT :for_agent OR agents_may_read)
           AND (:search = ''
                OR found(:search, subject, from_name, from_address, recipients, words))"
    );
    let search = query.search.trim();
    let mut statement = connection.prepare(&format!(
        "SELECT {SUMMARY} {from} ORDER BY date DESC, messages.id LIMIT :limit"
    ))?;
    let messages = statement
        .query_map(
            named_params! {
                ":account": query.account_id,
                ":for_agent": query.for_agent,
                ":search": search,
                ":limit": query.limit.clamp(1, PAGE_MAX),
            },
            summary,
        )?
        .collect::<rusqlite::Result<_>>()?;
    let count = connection.query_row(
        &format!("SELECT count(*) {from}"),
        named_params! {
            ":account": query.account_id,
            ":for_agent": query.for_agent,
            ":search": search,
        },
        |row| row.get(0),
    )?;
    Ok(Page { messages, count })
}

fn gone() -> Error {
    Error::not_found("This message is no longer here.")
}

pub fn place(connection: &Connection, id: &str, for_agent: bool) -> Result<Place> {
    connection
        .query_row(
            "SELECT messages.account_id, path, uid_validity, uid, complete
             FROM messages JOIN folders ON folders.id = folder_id
             JOIN accounts ON accounts.id = messages.account_id
             WHERE messages.id = ?1 AND (NOT ?2 OR agents_may_read)",
            (id, for_agent),
            |row| {
                Ok(Place {
                    account_id: row.get(0)?,
                    path: row.get(1)?,
                    uid_validity: row.get(2)?,
                    uid: row.get(3)?,
                    complete: row.get(4)?,
                })
            },
        )
        .optional()?
        .ok_or_else(gone)
}

pub fn raw(connection: &Connection, id: &str) -> Result<Vec<u8>> {
    connection
        .query_row("SELECT raw FROM messages WHERE id = ?1", [id], |row| {
            row.get(0)
        })
        .optional()?
        .ok_or_else(gone)
}

pub fn open(connection: &Connection, id: &str) -> Result<Opened> {
    let summary = connection
        .query_row(
            &format!(
                "SELECT {SUMMARY} FROM messages JOIN folders ON folders.id = folder_id
                 WHERE messages.id = ?1"
            ),
            [id],
            summary,
        )
        .optional()?
        .ok_or_else(gone)?;
    Ok(Opened {
        summary,
        content: message::content(&raw(connection, id)?),
    })
}

/// A message as the server handed it over.
pub struct Arrival<'a> {
    pub uid: u32,
    pub received_at: Option<i64>,
    pub unread: bool,
    pub starred: bool,
    pub complete: bool,
    pub raw: &'a [u8],
}

pub fn insert(
    connection: &Connection,
    account_id: &str,
    folder_id: i64,
    arrival: &Arrival<'_>,
) -> Result<()> {
    let Outline {
        message_id,
        from,
        recipients,
        subject,
        sent_at,
        snippet,
        words,
        files,
    } = message::outline(arrival.raw);
    connection.execute(
        "INSERT INTO messages (id, account_id, folder_id, uid, message_id, from_name, from_address,
                               recipients, subject, date, snippet, unread, starred, files,
                               complete, words, raw)
         VALUES (:id, :account, :folder, :uid, :message_id, :from_name, :from_address,
                 :recipients, :subject, :date, :snippet, :unread, :starred, :files,
                 :complete, :words, :raw)
         ON CONFLICT (folder_id, uid) DO NOTHING",
        named_params! {
            ":id": new_id(connection)?,
            ":account": account_id,
            ":folder": folder_id,
            ":uid": arrival.uid,
            ":message_id": message_id,
            ":from_name": from.name,
            ":from_address": from.address,
            ":recipients": serde_json::to_string(&recipients).unwrap_or_else(|_| "[]".into()),
            ":subject": subject,
            // The date in the message is whatever the sender claims.
            ":date": arrival.received_at.or(sent_at).unwrap_or_default(),
            ":snippet": snippet,
            ":unread": arrival.unread,
            ":starred": arrival.starred,
            ":files": files,
            ":complete": arrival.complete,
            ":words": words,
            ":raw": arrival.raw,
        },
    )?;
    Ok(())
}

/// Replaces the beginning of a message with all of it.
pub fn complete(connection: &Connection, id: &str, raw: &[u8]) -> Result<()> {
    let files = message::outline(raw).files;
    connection.execute(
        "UPDATE messages SET raw = ?2, files = ?3, complete = 1 WHERE id = ?1",
        (id, raw, files),
    )?;
    Ok(())
}

#[derive(Debug, Clone, Copy, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum Action {
    Read,
    Unread,
    Star,
    Unstar,
    Archive,
    /// Back to the inbox.
    Restore,
    /// To the trash of the mail server, which empties it in its own time.
    Delete,
}

impl Action {
    /// Shows the change here before the server confirms it.
    pub fn apply(self, connection: &Connection, id: &str) -> Result<()> {
        self.set(connection, id, true, 1)
    }

    /// The server did it. A message that moved arrives in its new folder with the next look.
    pub fn settle(self, connection: &Connection, id: &str) -> Result<()> {
        connection.execute(
            match self {
                Action::Archive | Action::Restore | Action::Delete => {
                    "DELETE FROM messages WHERE id = ?1"
                }
                _ => "UPDATE messages SET pending = max(pending - 1, 0) WHERE id = ?1",
            },
            [id],
        )?;
        Ok(())
    }

    /// The server did not do it, so it is shown as before again.
    pub fn revert(self, connection: &Connection, id: &str) -> Result<()> {
        self.set(connection, id, false, -1)
    }

    fn set(self, connection: &Connection, id: &str, done: bool, pending: i32) -> Result<()> {
        let (column, value) = match self {
            Action::Read => ("unread", !done),
            Action::Unread => ("unread", done),
            Action::Star => ("starred", done),
            Action::Unstar => ("starred", !done),
            Action::Archive | Action::Restore | Action::Delete => ("hidden", done),
        };
        connection.execute(
            &format!(
                "UPDATE messages SET {column} = ?2, pending = max(pending + ?3, 0) WHERE id = ?1"
            ),
            (id, value, pending),
        )?;
        Ok(())
    }
}
