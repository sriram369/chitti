use std::path::Path;
use std::time::Duration;

use rusqlite::Connection;

use crate::error::{Error, Result};
use crate::search;

/// Applied in order, each in its own transaction. Never edit a released entry; add a new one.
const MIGRATIONS: &[&str] = &[
    "
    CREATE TABLE agents (
        id           TEXT PRIMARY KEY,
        name         TEXT NOT NULL,
        designation  TEXT NOT NULL,
        avatar       TEXT NOT NULL,
        folder       TEXT NOT NULL UNIQUE,
        project_id   TEXT,
        thread_id    TEXT,
        position     INTEGER NOT NULL,
        created_at   INTEGER NOT NULL,
        updated_at   INTEGER NOT NULL,
        archived_at  INTEGER
    ) STRICT;
    CREATE UNIQUE INDEX agents_active_name
        ON agents (name COLLATE NOCASE) WHERE archived_at IS NULL;
    CREATE UNIQUE INDEX agents_thread ON agents (thread_id) WHERE thread_id IS NOT NULL;
",
    "
    CREATE TABLE rooms (
        id           TEXT PRIMARY KEY,
        name         TEXT NOT NULL,
        reply_limit  INTEGER NOT NULL,
        -- The newest message the person has seen.
        seen         INTEGER NOT NULL DEFAULT 0,
        created_at   INTEGER NOT NULL,
        updated_at   INTEGER NOT NULL,
        archived_at  INTEGER
    ) STRICT;
    CREATE TABLE room_members (
        room_id    TEXT NOT NULL REFERENCES rooms (id),
        agent_id   TEXT NOT NULL REFERENCES agents (id),
        position   INTEGER NOT NULL,
        thread_id  TEXT,
        -- The newest message this agent has been given.
        heard      INTEGER NOT NULL DEFAULT 0,
        PRIMARY KEY (room_id, agent_id)
    ) STRICT, WITHOUT ROWID;
    CREATE TABLE room_messages (
        seq         INTEGER PRIMARY KEY AUTOINCREMENT,
        room_id     TEXT NOT NULL REFERENCES rooms (id),
        kind        TEXT NOT NULL,
        agent_id    TEXT REFERENCES agents (id),
        text        TEXT NOT NULL,
        created_at  INTEGER NOT NULL
    ) STRICT;
    CREATE INDEX room_messages_room ON room_messages (room_id, seq);
",
    "
    -- An optional text is '' when it is not known, dates included.
    CREATE TABLE customers (
        id            TEXT PRIMARY KEY,
        name          TEXT NOT NULL,
        company       TEXT NOT NULL,
        email         TEXT NOT NULL,
        phone         TEXT NOT NULL,
        stage         TEXT NOT NULL,
        next_step     TEXT NOT NULL,
        next_step_on  TEXT NOT NULL,
        notes         TEXT NOT NULL,
        created_at    INTEGER NOT NULL,
        updated_at    INTEGER NOT NULL
    ) STRICT;
    CREATE INDEX customers_recent ON customers (updated_at);
    CREATE TABLE payments (
        id           TEXT PRIMARY KEY,
        customer_id  TEXT NOT NULL REFERENCES customers (id) ON DELETE CASCADE,
        description  TEXT NOT NULL,
        -- In the currency's smallest unit, so sums are exact.
        amount       INTEGER NOT NULL,
        currency     TEXT NOT NULL,
        status       TEXT NOT NULL,
        -- The day it is due, or the day it was paid.
        day          TEXT NOT NULL,
        created_at   INTEGER NOT NULL
    ) STRICT;
    CREATE INDEX payments_customer ON payments (customer_id);
    CREATE TABLE suggestions (
        id           TEXT PRIMARY KEY,
        -- Null when it came from a chat that is no agent's.
        agent_id     TEXT REFERENCES agents (id),
        customer_id  TEXT REFERENCES customers (id) ON DELETE CASCADE,
        change       TEXT NOT NULL UNIQUE,
        reason       TEXT NOT NULL,
        created_at   INTEGER NOT NULL
    ) STRICT;
    CREATE INDEX suggestions_customer ON suggestions (customer_id);
",
];

pub fn open(path: &Path) -> Result<Connection> {
    let mut connection = Connection::open(path)?;
    connection.busy_timeout(Duration::from_secs(5))?;
    connection.pragma_update(None, "journal_mode", "WAL")?;
    connection.pragma_update(None, "synchronous", "FULL")?;
    connection.pragma_update(None, "foreign_keys", true)?;
    migrate(&mut connection)?;
    search::register(&connection)?;
    Ok(connection)
}

fn migrate(connection: &mut Connection) -> Result<()> {
    // Immediate, so two processes opening a new database cannot both run a migration.
    let transaction =
        connection.transaction_with_behavior(rusqlite::TransactionBehavior::Immediate)?;
    let applied: usize = transaction.pragma_query_value(None, "user_version", |row| row.get(0))?;
    if applied > MIGRATIONS.len() {
        return Err(Error::internal(
            "This Chitti database was made by a newer version of Chitti. Update the app to open it.",
            format!("schema {applied}, known {}", MIGRATIONS.len()),
        ));
    }
    for sql in &MIGRATIONS[applied..] {
        transaction.execute_batch(sql)?;
    }
    transaction.pragma_update(None, "user_version", MIGRATIONS.len())?;
    transaction.commit()?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reopening_keeps_the_schema_and_a_newer_one_is_refused() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("chitti.sqlite");
        drop(open(&path).unwrap());
        let connection = open(&path).unwrap();
        connection.pragma_update(None, "user_version", 999).unwrap();
        drop(connection);
        assert!(open(&path).unwrap_err().message.contains("newer version"));
    }
}
