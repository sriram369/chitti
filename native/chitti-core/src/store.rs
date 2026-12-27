use std::path::Path;
use std::time::Duration;

use rusqlite::Connection;

use crate::error::{Error, Result};

/// Applied in order, each in its own transaction. Never edit a released entry; add a new one.
const MIGRATIONS: &[&str] = &["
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
"];

pub fn open(path: &Path) -> Result<Connection> {
    let mut connection = Connection::open(path)?;
    connection.busy_timeout(Duration::from_secs(5))?;
    connection.pragma_update(None, "journal_mode", "WAL")?;
    connection.pragma_update(None, "synchronous", "FULL")?;
    connection.pragma_update(None, "foreign_keys", true)?;
    migrate(&mut connection)?;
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
