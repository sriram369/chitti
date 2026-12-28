//! Where passwords are kept: the computer's own keychain, never the database.

use std::path::PathBuf;

use crate::error::{Error, Result};

/// What the person sees beside the entry in Keychain Access and its likes.
const SERVICE: &str = "Chitti email";

/// Keeps one password for each name.
pub trait Secrets: Send + Sync {
    fn set(&self, name: &str, password: &str) -> Result<()>;
    fn get(&self, name: &str) -> Result<Option<String>>;
    fn delete(&self, name: &str) -> Result<()>;
}

pub struct Keychain {
    #[cfg_attr(not(target_os = "macos"), expect(dead_code))]
    database: PathBuf,
}

impl Keychain {
    /// The database is where a Mac keeps the other half of each password.
    pub fn beside(database: PathBuf) -> Self {
        Self { database }
    }
}

fn refused(cause: impl std::fmt::Display) -> Error {
    Error::internal(
        "This computer's keychain could not be used. Unlock it and try again.",
        cause,
    )
}

/// A Mac lets only the program that saved an entry read it, and knows an app Apple has not signed
/// by its exact bytes. Saved by us, every update would ask the person for the password of their
/// Mac. The `security` tool of macOS stays the same program, so it saves and reads the entry.
///
/// Any program can ask that tool, so it gets only half: random bytes are mixed into the password
/// and stay in our database. One half alone says nothing but the length.
#[cfg(target_os = "macos")]
mod mac {
    use std::io::Write;
    use std::process::{Command, Output, Stdio};

    use base64::{Engine, engine::general_purpose::STANDARD};
    use rusqlite::{Connection, OptionalExtension};

    use super::{Keychain, SERVICE, Secrets, refused};
    use crate::error::Result;
    use crate::mail::schema::MAIL;
    use crate::store;

    const TOOL: &str = "/usr/bin/security";
    const NO_ENTRY: i32 = 44;

    /// One word for the tool, whatever characters are in it.
    pub fn word(text: &str) -> String {
        format!("\"{}\"", text.replace('\\', "\\\\").replace('"', "\\\""))
    }

    pub fn mix(bytes: &[u8], other: &[u8]) -> Vec<u8> {
        bytes.iter().zip(other).map(|(a, b)| a ^ b).collect()
    }

    fn done(output: Output) -> Result<Option<Vec<u8>>> {
        match output.status.code() {
            Some(0) => Ok(Some(output.stdout)),
            Some(NO_ENTRY) => Ok(None),
            _ => Err(refused(String::from_utf8_lossy(&output.stderr).trim())),
        }
    }

    fn ask(command: &str, name: &str, more: &[&str]) -> Result<Option<Vec<u8>>> {
        let output = Command::new(TOOL)
            .args([command, "-s", SERVICE, "-a", name])
            .args(more)
            .stdin(Stdio::null())
            .output()
            .map_err(refused)?;
        done(output)
    }

    /// Through a pipe, because other programs can see the arguments of a command.
    fn save(name: &str, half: &[u8]) -> Result<()> {
        let mut tool = Command::new(TOOL)
            .arg("-i")
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::piped())
            .spawn()
            .map_err(refused)?;
        let line = format!(
            "add-generic-password -U -s {} -a {} -w {}\n",
            word(SERVICE),
            word(name),
            STANDARD.encode(half)
        );
        tool.stdin
            .take()
            .ok_or_else(|| refused("no pipe"))?
            .write_all(line.as_bytes())
            .map_err(refused)?;
        done(tool.wait_with_output().map_err(refused)?)?
            .map(drop)
            .ok_or_else(|| refused("not saved"))
    }

    impl Keychain {
        fn open(&self) -> Result<Connection> {
            store::open(&self.database, MAIL)
        }
    }

    impl Secrets for Keychain {
        fn set(&self, name: &str, password: &str) -> Result<()> {
            let mut ours = vec![0; password.len()];
            rustls::crypto::aws_lc_rs::default_provider()
                .secure_random
                .fill(&mut ours)
                .map_err(|_| refused("no random bytes"))?;
            let mut database = self.open()?;
            let change = database.transaction()?;
            change.execute(
                "INSERT OR REPLACE INTO password_halves (name, half) VALUES (?1, ?2)",
                (name, &ours),
            )?;
            save(name, &mix(password.as_bytes(), &ours))?;
            Ok(change.commit()?)
        }

        fn get(&self, name: &str) -> Result<Option<String>> {
            let ours: Option<Vec<u8>> = self
                .open()?
                .query_row(
                    "SELECT half FROM password_halves WHERE name = ?1",
                    [name],
                    |row| row.get(0),
                )
                .optional()?;
            let Some(ours) = ours else { return Ok(None) };
            let Some(answer) = ask("find-generic-password", name, &["-w"])? else {
                return Ok(None);
            };
            let theirs = STANDARD.decode(answer.trim_ascii()).unwrap_or_default();
            // Not a pair, so the person has to enter it again.
            if theirs.len() != ours.len() {
                return Ok(None);
            }
            Ok(String::from_utf8(mix(&theirs, &ours)).ok())
        }

        fn delete(&self, name: &str) -> Result<()> {
            ask("delete-generic-password", name, &[])?;
            self.open()?
                .execute("DELETE FROM password_halves WHERE name = ?1", [name])?;
            Ok(())
        }
    }
}

#[cfg(not(target_os = "macos"))]
mod other {
    use std::sync::Arc;

    use keyring_core::{CredentialStore, Entry, Error as KeyringError};

    use super::{Keychain, SERVICE, Secrets, refused};
    use crate::error::Result;

    fn entry(name: &str) -> Result<Entry> {
        #[cfg(windows)]
        let store = windows_native_keyring_store::Store::new();
        #[cfg(target_os = "linux")]
        let store = zbus_secret_service_keyring_store::Store::new();
        let store: Arc<CredentialStore> = store.map_err(refused)?;
        Entry::new_in_store(&store, SERVICE, name).map_err(refused)
    }

    impl Secrets for Keychain {
        fn set(&self, name: &str, password: &str) -> Result<()> {
            entry(name)?.set_password(password).map_err(refused)
        }

        fn get(&self, name: &str) -> Result<Option<String>> {
            match entry(name)?.get_password() {
                Ok(password) => Ok(Some(password)),
                Err(KeyringError::NoEntry) => Ok(None),
                Err(cause) => Err(refused(cause)),
            }
        }

        fn delete(&self, name: &str) -> Result<()> {
            match entry(name)?.delete_credential() {
                Ok(()) | Err(KeyringError::NoEntry) => Ok(()),
                Err(cause) => Err(refused(cause)),
            }
        }
    }
}

#[cfg(all(test, target_os = "macos"))]
mod tests {
    use super::mac::{mix, word};

    #[test]
    fn a_name_can_not_add_to_the_command() {
        assert_eq!(word(r#"a" -w "b\"#), r#""a\" -w \"b\\""#);
    }

    #[test]
    fn both_halves_give_the_password_back() {
        let ours = [7, 0, 255, 19];
        let theirs = mix(b"pass", &ours);
        assert_ne!(theirs, b"pass");
        assert_eq!(mix(&theirs, &ours), b"pass");
    }
}
