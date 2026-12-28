//! What agents asked to change in the person's apps, such as Notion, until the person answers.
//!
//! The server makes a change only after it is allowed, and removes it here once the app answered.

use std::rc::Rc;

use rusqlite::{Connection, OptionalExtension, Row, named_params};
use serde::{Deserialize, Serialize};

use crate::error::{Error, Result};
use crate::input::{line, link_id, now};
use crate::store::new_id;

const NAME_MAX: usize = 200;
/// A person has to be able to read it, and every open window gets all of them.
const ARGUMENTS_MAX: usize = 200_000;
/// An agent that keeps asking is stopped here instead of burying the person.
const OPEN_MAX: i64 = 50;

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AppChange {
    pub id: String,
    /// Null when a chat that is no agent's asked.
    pub agent_id: Option<String>,
    pub thread_id: String,
    pub app: String,
    pub tool: String,
    pub title: String,
    /// The tool's arguments as JSON text, in the order the agent wrote them.
    pub arguments: String,
    pub created_at: i64,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Make {
    agent_id: Option<String>,
    thread_id: String,
    app: String,
    tool: String,
    title: String,
    arguments: String,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Target {
    id: String,
}

const COLUMNS: &str = "id, agent_id, thread_id, app, tool, title, arguments, created_at";

fn change(row: &Row<'_>) -> rusqlite::Result<AppChange> {
    Ok(AppChange {
        id: row.get("id")?,
        agent_id: row.get("agent_id")?,
        thread_id: row.get("thread_id")?,
        app: row.get("app")?,
        tool: row.get("tool")?,
        title: row.get("title")?,
        arguments: row.get("arguments")?,
        created_at: row.get("created_at")?,
    })
}

pub struct AppChanges {
    connection: Rc<Connection>,
}

impl AppChanges {
    pub fn new(connection: Rc<Connection>) -> Self {
        Self { connection }
    }

    /// Oldest first, so what waits longest is answered first.
    pub fn list(&self) -> Result<Vec<AppChange>> {
        Ok(self
            .connection
            .prepare_cached(&format!(
                "SELECT {COLUMNS} FROM app_changes ORDER BY created_at, id"
            ))?
            .query_map([], change)?
            .collect::<rusqlite::Result<_>>()?)
    }

    pub fn get(&self, input: &Target) -> Result<AppChange> {
        self.connection
            .query_row(
                &format!("SELECT {COLUMNS} FROM app_changes WHERE id = ?1"),
                [&input.id],
                change,
            )
            .optional()?
            .ok_or_else(|| Error::not_found("This was already answered."))
    }

    /// The same change asked for again by the same chat is the one that already waits.
    pub fn make(&self, input: &Make) -> Result<AppChange> {
        link_id(&input.thread_id)?;
        let app = line(&input.app, "app", NAME_MAX)?;
        let tool = line(&input.tool, "action", NAME_MAX)?;
        let title = line(&input.title, "action", NAME_MAX)?;
        if input.arguments.len() > ARGUMENTS_MAX {
            return Err(Error::invalid(
                "This is too much for the person to check at once. Ask for it in smaller parts.",
            ));
        }
        let same: Option<String> = self
            .connection
            .query_row(
                "SELECT id FROM app_changes
                 WHERE thread_id = :thread AND app = :app AND tool = :tool AND arguments = :arguments",
                named_params! {
                    ":thread": input.thread_id, ":app": app, ":tool": tool,
                    ":arguments": input.arguments,
                },
                |row| row.get(0),
            )
            .optional()?;
        if let Some(id) = same {
            return self.get(&Target { id });
        }
        let open: i64 =
            self.connection
                .query_row("SELECT count(*) FROM app_changes", [], |row| row.get(0))?;
        if open >= OPEN_MAX {
            return Err(Error::conflict(format!(
                "{OPEN_MAX} changes already wait for an answer. Ask the person to go through them first."
            )));
        }
        let id = new_id(&self.connection)?;
        self.connection.execute(
            "INSERT INTO app_changes (id, agent_id, thread_id, app, tool, title, arguments, created_at)
             VALUES (:id, :agent, :thread, :app, :tool, :title, :arguments, :now)",
            named_params! {
                ":id": id, ":agent": input.agent_id, ":thread": input.thread_id, ":app": app,
                ":tool": tool, ":title": title, ":arguments": input.arguments, ":now": now(),
            },
        )?;
        self.get(&Target { id })
    }

    pub fn remove(&self, input: &Target) -> Result<()> {
        self.connection
            .execute("DELETE FROM app_changes WHERE id = ?1", [&input.id])?;
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::error::Code;
    use crate::store;

    fn ask(thread: &str, arguments: String) -> Make {
        Make {
            agent_id: None,
            thread_id: thread.into(),
            app: "linear".into(),
            tool: "create_issue".into(),
            title: "Create issue".into(),
            arguments,
        }
    }

    #[test]
    fn a_change_waits_once_until_it_is_removed() {
        let dir = tempfile::tempdir().unwrap();
        let connection = store::open(&dir.path().join("chitti.sqlite"), store::RECORDS).unwrap();
        let changes = AppChanges::new(Rc::new(connection));
        let first = changes
            .make(&ask("one", "{\"b\":1,\"a\":2}".into()))
            .unwrap();
        assert_eq!(first.arguments, "{\"b\":1,\"a\":2}");
        let again = changes
            .make(&ask("one", "{\"b\":1,\"a\":2}".into()))
            .unwrap();
        assert_eq!(again.id, first.id);
        // Another chat asking for the same is told the answer itself, so it waits by itself.
        changes
            .make(&ask("two", "{\"b\":1,\"a\":2}".into()))
            .unwrap();
        assert_eq!(changes.list().unwrap().len(), 2);

        let target = Target { id: first.id };
        changes.remove(&target).unwrap();
        assert_eq!(changes.get(&target).unwrap_err().code, Code::NotFound);
        assert_eq!(changes.list().unwrap().len(), 1);

        let long = changes.make(&ask("one", "x".repeat(ARGUMENTS_MAX + 1)));
        assert_eq!(long.unwrap_err().code, Code::Invalid);
        for index in 1..OPEN_MAX {
            changes.make(&ask("one", index.to_string())).unwrap();
        }
        let more = changes.make(&ask("one", "more".into()));
        assert_eq!(more.unwrap_err().code, Code::Conflict);
    }
}
