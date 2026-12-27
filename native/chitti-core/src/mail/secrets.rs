//! Where passwords are kept: the computer's own keychain, never the database.

use std::sync::Arc;

use keyring_core::{CredentialStore, Entry, Error as KeyringError};

use crate::error::{Error, Result};

/// What the person sees beside the entry in Keychain Access and its likes.
const SERVICE: &str = "Chitti email";

/// Keeps one password for each name.
pub trait Secrets: Send + Sync {
    fn set(&self, name: &str, password: &str) -> Result<()>;
    fn get(&self, name: &str) -> Result<Option<String>>;
    fn delete(&self, name: &str) -> Result<()>;
}

pub struct Keychain;

fn refused(cause: KeyringError) -> Error {
    Error::internal(
        "This computer's keychain could not be used. Unlock it and try again.",
        cause,
    )
}

fn entry(name: &str) -> Result<Entry> {
    #[cfg(target_os = "macos")]
    let store = apple_native_keyring_store::keychain::Store::new();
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
