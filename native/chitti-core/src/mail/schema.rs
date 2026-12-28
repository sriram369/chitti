//! The tables of `mail.sqlite`. It holds copies of what the mail servers have, and the drafts.

use crate::store::Migrations;

pub const MAIL: Migrations = &[
    "
    CREATE TABLE accounts (
        id               TEXT PRIMARY KEY,
        email            TEXT NOT NULL UNIQUE COLLATE NOCASE,
        name             TEXT NOT NULL,
        username         TEXT NOT NULL,
        imap_host        TEXT NOT NULL,
        imap_port        INTEGER NOT NULL,
        imap_security    TEXT NOT NULL,
        smtp_host        TEXT NOT NULL,
        smtp_port        INTEGER NOT NULL,
        smtp_security    TEXT NOT NULL,
        agents_may_read  INTEGER NOT NULL,
        -- Why the newest look at the server failed, or empty.
        problem          TEXT NOT NULL DEFAULT '',
        -- The server refused the password, so trying again by itself would only lock the account.
        signed_out       INTEGER NOT NULL DEFAULT 0,
        synced_at        INTEGER,
        created_at       INTEGER NOT NULL
    ) STRICT;
    CREATE TABLE folders (
        id            INTEGER PRIMARY KEY,
        account_id    TEXT NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
        role          TEXT NOT NULL CHECK (role IN ('inbox', 'sent', 'archive', 'trash')),
        path          TEXT NOT NULL,
        uid_validity  INTEGER,
        UNIQUE (account_id, role)
    ) STRICT;
    CREATE TABLE messages (
        id            TEXT PRIMARY KEY,
        account_id    TEXT NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
        folder_id     INTEGER NOT NULL REFERENCES folders (id) ON DELETE CASCADE,
        uid           INTEGER NOT NULL,
        message_id    TEXT NOT NULL,
        from_name     TEXT NOT NULL,
        from_address  TEXT NOT NULL,
        -- A JSON list of names and addresses.
        recipients    TEXT NOT NULL,
        subject       TEXT NOT NULL,
        date          INTEGER NOT NULL,
        snippet       TEXT NOT NULL,
        unread        INTEGER NOT NULL,
        starred       INTEGER NOT NULL,
        files         INTEGER NOT NULL,
        -- Changes made here that the server has not confirmed. Its flags are older than ours.
        pending       INTEGER NOT NULL DEFAULT 0,
        -- Moved away here, and waiting for the server to do it too.
        hidden        INTEGER NOT NULL DEFAULT 0,
        -- Whether raw is the whole message or only its beginning.
        complete      INTEGER NOT NULL,
        words         TEXT NOT NULL,
        raw           BLOB NOT NULL,
        UNIQUE (folder_id, uid)
    ) STRICT;
    CREATE INDEX messages_date ON messages (folder_id, date);
    CREATE INDEX messages_message_id ON messages (account_id, message_id);
    CREATE TABLE drafts (
        id           TEXT PRIMARY KEY,
        account_id   TEXT NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
        to_line      TEXT NOT NULL,
        cc_line      TEXT NOT NULL,
        bcc_line     TEXT NOT NULL,
        subject      TEXT NOT NULL,
        body         TEXT NOT NULL,
        in_reply_to  TEXT NOT NULL,
        refs         TEXT NOT NULL,
        -- Chosen with the draft, so a copy in the Sent folder shows that it went out.
        message_id   TEXT NOT NULL UNIQUE,
        status       TEXT NOT NULL CHECK (status IN ('open', 'sending', 'failed', 'unsure')),
        problem      TEXT NOT NULL DEFAULT '',
        -- The agent that wrote it, or null for the person.
        agent_id     TEXT,
        by_agent     INTEGER NOT NULL,
        reason       TEXT NOT NULL,
        created_at   INTEGER NOT NULL,
        updated_at   INTEGER NOT NULL
    ) STRICT;
    CREATE TABLE draft_files (
        id        TEXT PRIMARY KEY,
        draft_id  TEXT NOT NULL REFERENCES drafts (id) ON DELETE CASCADE,
        name      TEXT NOT NULL,
        mime      TEXT NOT NULL,
        content   BLOB NOT NULL,
        -- False while the parts of a large file are still arriving.
        whole     INTEGER NOT NULL
    ) STRICT;
    CREATE INDEX draft_files_draft ON draft_files (draft_id);
",
    "
    -- On a Mac, half of each password. The other half is in the keychain.
    CREATE TABLE password_halves (
        name  TEXT PRIMARY KEY,
        half  BLOB NOT NULL
    ) STRICT;
",
];
