//! What agents did in the person's calendar, so the calendar can show who did it.

use std::rc::Rc;

use rusqlite::{Connection, Row, named_params};
use serde::{Deserialize, Serialize};

use crate::error::{Error, Result};
use crate::input::{link_id, now};

const KINDS: [&str; 4] = ["added", "changed", "cancelled", "answered"];
const TITLE_MAX: usize = 300;
/// Older ones belong to events nobody looks at any more.
const KEPT: i64 = 500;

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CalendarChange {
    pub id: String,
    pub event_id: String,
    /// Null when a chat that is no agent's did it.
    pub agent_id: Option<String>,
    pub kind: String,
    pub title: String,
    pub at: i64,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Add {
    id: String,
    event_id: String,
    agent_id: Option<String>,
    kind: String,
    title: String,
}

fn change(row: &Row<'_>) -> rusqlite::Result<CalendarChange> {
    Ok(CalendarChange {
        id: row.get("id")?,
        event_id: row.get("event_id")?,
        agent_id: row.get("agent_id")?,
        kind: row.get("kind")?,
        title: row.get("title")?,
        at: row.get("at")?,
    })
}

pub struct CalendarChanges {
    connection: Rc<Connection>,
}

impl CalendarChanges {
    pub fn new(connection: Rc<Connection>) -> Self {
        Self { connection }
    }

    /// Newest first.
    pub fn list(&self) -> Result<Vec<CalendarChange>> {
        Ok(self
            .connection
            .prepare_cached(
                "SELECT id, event_id, agent_id, kind, title, at FROM calendar_changes
                 ORDER BY at DESC, rowid DESC",
            )?
            .query_map([], change)?
            .collect::<rusqlite::Result<_>>()?)
    }

    /// The same one told twice is kept once.
    pub fn add(&self, input: &Add) -> Result<()> {
        link_id(&input.id)?;
        if input.event_id.trim().is_empty() || input.event_id.len() > 2_000 {
            return Err(Error::invalid("The event has no usable id."));
        }
        if !KINDS.contains(&input.kind.as_str()) {
            return Err(Error::invalid("This is not something done to an event."));
        }
        let title: String = input.title.trim().chars().take(TITLE_MAX).collect();
        self.connection.execute(
            "INSERT OR IGNORE INTO calendar_changes (id, event_id, agent_id, kind, title, at)
             VALUES (:id, :event, :agent, :kind, :title, :now)",
            named_params! {
                ":id": input.id, ":event": input.event_id, ":agent": input.agent_id,
                ":kind": input.kind, ":title": title, ":now": now(),
            },
        )?;
        self.connection.execute(
            "DELETE FROM calendar_changes WHERE rowid NOT IN
                (SELECT rowid FROM calendar_changes ORDER BY at DESC, rowid DESC LIMIT ?1)",
            [KEPT],
        )?;
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::error::Code;
    use crate::store;

    #[test]
    fn keeps_each_change_once_and_only_the_newest() {
        let dir = tempfile::tempdir().unwrap();
        let connection = store::open(&dir.path().join("chitti.sqlite"), store::RECORDS).unwrap();
        let changes = CalendarChanges::new(Rc::new(connection));
        let add = |id: String, kind: &str| {
            changes.add(&Add {
                id,
                event_id: "abc_20270105T150000Z".into(),
                agent_id: None,
                kind: kind.into(),
                title: " Dentist ".into(),
            })
        };
        add("one".into(), "added").unwrap();
        add("one".into(), "added").unwrap();
        assert_eq!(changes.list().unwrap().len(), 1);
        assert_eq!(changes.list().unwrap()[0].title, "Dentist");
        assert_eq!(add("two".into(), "eaten").unwrap_err().code, Code::Invalid);
        for index in 0..KEPT {
            add(format!("more-{index}"), "changed").unwrap();
        }
        let all = changes.list().unwrap();
        assert_eq!(all.len(), KEPT as usize);
        assert!(all.iter().all(|change| change.id != "one"));
    }
}
