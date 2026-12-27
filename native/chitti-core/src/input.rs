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

/// Like [`line`], for something the person may leave empty.
pub fn optional_line(value: &str, label: &str, max: usize) -> Result<String> {
    if value.trim().is_empty() {
        Ok(String::new())
    } else {
        line(value, label, max)
    }
}

/// Text that may run over several lines, or be empty.
pub fn paragraphs(value: &str, label: &str, max: usize) -> Result<String> {
    let value = value.trim().replace("\r\n", "\n");
    if value
        .chars()
        .any(|character| character.is_control() && !matches!(character, '\n' | '\t'))
    {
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

/// A calendar day written as 2026-12-31, so days sort as text.
pub fn day(value: &str) -> Result<String> {
    let value = value.trim();
    if is_day(value) {
        Ok(value.to_owned())
    } else {
        Err(Error::invalid("Enter a date like 2026-12-31."))
    }
}

fn is_day(value: &str) -> bool {
    let bytes = value.as_bytes();
    let shaped = bytes.len() == 10
        && bytes.iter().enumerate().all(|(index, byte)| match index {
            4 | 7 => *byte == b'-',
            _ => byte.is_ascii_digit(),
        });
    if !shaped {
        return false;
    }
    let number = |range: std::ops::Range<usize>| value[range].parse::<u32>().unwrap_or(0);
    let (year, month, day) = (number(0..4), number(5..7), number(8..10));
    let leap = year % 4 == 0 && (year % 100 != 0 || year % 400 == 0);
    let days = match month {
        2 if leap => 29,
        2 => 28,
        4 | 6 | 9 | 11 => 30,
        1..=12 => 31,
        _ => 0,
    };
    year > 0 && (1..=days).contains(&day)
}

/// The id of a project or thread the server made.
pub fn link_id(value: &str) -> Result<&str> {
    if value.is_empty() || value.len() > LINK_ID_MAX || value.chars().any(char::is_control) {
        return Err(Error::invalid("The agent's chat could not be linked."));
    }
    Ok(value)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_days_on_the_calendar_are_days() {
        for real in ["2026-12-31", "2028-02-29", "2000-02-29"] {
            assert!(is_day(real), "{real}");
        }
        for wrong in [
            "2026-02-29",
            "1900-02-29",
            "2026-13-01",
            "2026-04-31",
            "2026-4-3",
            "31-12-2026",
            "2026-12-é",
            "",
        ] {
            assert!(!is_day(wrong), "{wrong}");
        }
    }
}
