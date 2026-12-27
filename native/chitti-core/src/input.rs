//! Checks shared by everything a person can type or the server can name.

use std::time::{SystemTime, UNIX_EPOCH};

use crate::error::{Error, Result};

const LINK_ID_MAX: usize = 200;

pub fn now() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_or(0, |elapsed| {
            i64::try_from(elapsed.as_millis()).unwrap_or(i64::MAX)
        })
}

/// One line of text the person typed, without the characters that would break a line or hide.
pub fn line(value: &str, label: &str, max: usize) -> Result<String> {
    let value = value.split_whitespace().collect::<Vec<_>>().join(" ");
    if value.is_empty() {
        return Err(Error::invalid(format!("Enter a {label}.")));
    }
    if value.chars().any(char::is_control) {
        return Err(Error::invalid(format!(
            "The {label} has a character that cannot be used."
        )));
    }
    if value.chars().count() > max {
        return Err(Error::invalid(format!(
            "The {label} can be at most {max} characters."
        )));
    }
    Ok(value)
}

/// The id of a project or thread the server made.
pub fn link_id(value: &str) -> Result<&str> {
    if value.is_empty() || value.len() > LINK_ID_MAX || value.chars().any(char::is_control) {
        return Err(Error::invalid("The agent's chat could not be linked."));
    }
    Ok(value)
}
