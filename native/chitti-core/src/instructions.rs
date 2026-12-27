//! The one file that tells an agent who it is.
//!
//! Codex reads `AGENTS.md` from the folder it runs in and Claude reads `CLAUDE.md`, so the text
//! lives in `AGENTS.md` and `CLAUDE.md` only imports it. Each agent runs in its own folder, which
//! is what keeps one agent's file from reaching another.

use std::fs;
use std::io::{ErrorKind, Write};
use std::path::Path;

use serde::Serialize;
use sha2::{Digest, Sha256};

use crate::error::{Error, Result};

const FILE: &str = "AGENTS.md";
const CLAUDE_FILE: &str = "CLAUDE.md";
const CLAUDE_IMPORT: &str = "@AGENTS.md\n";

/// Codex stops reading project instructions at 32 KiB by default, so a longer file would be cut
/// for one provider and not the other.
pub const MAX_BYTES: usize = 32 * 1024;

#[derive(Debug, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct Instructions {
    pub content: String,
    /// Changes whenever the text does. A save must name the revision it started from.
    pub revision: String,
}

fn revision(content: &str) -> String {
    Sha256::digest(content.as_bytes())
        .iter()
        .map(|byte| format!("{byte:02x}"))
        .collect()
}

fn identity(name: &str, designation: &str) -> String {
    format!("You are {name}. Your role is {designation}.")
}

pub fn template(name: &str, designation: &str, brief: Option<&str>) -> String {
    let what = match brief {
        Some(brief) => format!("## What you do\n\n{brief}\n\n"),
        None => String::new(),
    };
    format!(
        "# {name}\n\n{}\n\n{what}## How you work\n\n\
         - Keep replies short and in plain words.\n\
         - Say what you did and what is left to do.\n\
         - Ask before doing anything that cannot be undone.\n",
        identity(name, designation)
    )
}

/// Follows a rename in the lines the template wrote. Text the person changed is left alone.
pub fn renamed(content: &str, from: (&str, &str), to: (&str, &str)) -> String {
    let (old_title, new_title) = (format!("# {}", from.0), format!("# {}", to.0));
    let (old_identity, new_identity) = (identity(from.0, from.1), identity(to.0, to.1));
    let (mut title_done, mut identity_done) = (false, false);
    content
        .split_inclusive('\n')
        .map(|line| {
            let text = line.trim_end_matches(['\r', '\n']);
            let ending = &line[text.len()..];
            if !title_done && text == old_title {
                title_done = true;
                format!("{new_title}{ending}")
            } else if !identity_done && text == old_identity {
                identity_done = true;
                format!("{new_identity}{ending}")
            } else {
                line.to_owned()
            }
        })
        .collect()
}

pub fn check_size(content: &str) -> Result<()> {
    if content.len() > MAX_BYTES {
        return Err(Error::invalid(format!(
            "Instructions can be at most {} KB. Move long material into a separate file in the agent's folder and mention it here.",
            MAX_BYTES / 1024
        )));
    }
    Ok(())
}

/// Writes beside the target and renames over it, so a crash leaves the old text or the new one,
/// and a link planted at the target is replaced instead of followed.
fn replace(folder: &Path, name: &str, content: &str) -> std::io::Result<()> {
    let temporary = folder.join(format!(".{name}.tmp-{}", std::process::id()));
    match fs::remove_file(&temporary) {
        Err(cause) if cause.kind() != ErrorKind::NotFound => return Err(cause),
        _ => {}
    }
    let written = (|| {
        let mut file = fs::OpenOptions::new()
            .write(true)
            .create_new(true)
            .open(&temporary)?;
        file.write_all(content.as_bytes())?;
        file.sync_all()?;
        fs::rename(&temporary, folder.join(name))
    })();
    if written.is_err() {
        let _ = fs::remove_file(&temporary);
    }
    written
}

/// Also puts `CLAUDE.md` back, so both providers read the same text after either file was removed.
pub fn write(folder: &Path, content: &str) -> Result<Instructions> {
    check_size(content)?;
    replace(folder, FILE, content)
        .and_then(|()| match fs::symlink_metadata(folder.join(CLAUDE_FILE)) {
            Ok(_) => Ok(()),
            Err(cause) if cause.kind() == ErrorKind::NotFound => {
                replace(folder, CLAUDE_FILE, CLAUDE_IMPORT)
            }
            Err(cause) => Err(cause),
        })
        .map_err(|cause| Error::internal("The instructions could not be saved.", cause))?;
    Ok(Instructions {
        content: content.to_owned(),
        revision: revision(content),
    })
}

pub fn read(folder: &Path) -> Result<Instructions> {
    let path = folder.join(FILE);
    let unreadable =
        |cause: std::io::Error| Error::internal("The instructions could not be read.", cause);
    let content = match fs::symlink_metadata(&path) {
        // The agent can write in its own folder. A link there must not show another file here.
        Ok(info) if !info.is_file() => {
            return Err(Error::conflict(
                "AGENTS.md in this agent's folder is not a regular file.",
            ));
        }
        Ok(info) if info.len() > (MAX_BYTES * 8) as u64 => {
            return Err(Error::conflict(
                "AGENTS.md in this agent's folder is too large to edit here.",
            ));
        }
        Ok(_) => String::from_utf8(fs::read(&path).map_err(unreadable)?)
            .map_err(|_| Error::conflict("AGENTS.md in this agent's folder is not plain text."))?,
        Err(cause) if cause.kind() == ErrorKind::NotFound => String::new(),
        Err(cause) => return Err(unreadable(cause)),
    };
    Ok(Instructions {
        revision: revision(&content),
        content,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_rename_follows_only_the_lines_the_template_wrote() {
        let original = template("Atlas", "Team lead", Some("Plan the week with Atlas."));
        let next = renamed(&original, ("Atlas", "Team lead"), ("Mira", "Planner"));
        assert!(next.starts_with("# Mira\n\nYou are Mira. Your role is Planner.\n"));
        assert!(next.contains("Plan the week with Atlas."));
        let edited = "I am whoever you want.\n";
        assert_eq!(
            renamed(edited, ("Atlas", "Team lead"), ("Mira", "Planner")),
            edited
        );
    }

    #[test]
    fn writing_gives_both_providers_the_same_text() {
        let dir = tempfile::tempdir().unwrap();
        let saved = write(dir.path(), "hello\n").unwrap();
        assert_eq!(read(dir.path()).unwrap(), saved);
        assert_eq!(
            fs::read_to_string(dir.path().join("CLAUDE.md")).unwrap(),
            "@AGENTS.md\n"
        );
        assert_eq!(fs::read_dir(dir.path()).unwrap().count(), 2);
    }

    #[test]
    fn too_long_text_is_refused_and_the_old_text_stays() {
        let dir = tempfile::tempdir().unwrap();
        write(dir.path(), "old").unwrap();
        assert!(write(dir.path(), &"x".repeat(MAX_BYTES + 1)).is_err());
        assert_eq!(read(dir.path()).unwrap().content, "old");
    }

    #[cfg(unix)]
    #[test]
    fn a_link_is_neither_read_nor_written_through() {
        let dir = tempfile::tempdir().unwrap();
        let outside = tempfile::tempdir().unwrap();
        let secret = outside.path().join("secret");
        fs::write(&secret, "private").unwrap();
        std::os::unix::fs::symlink(&secret, dir.path().join(FILE)).unwrap();
        assert!(read(dir.path()).is_err());
        write(dir.path(), "mine").unwrap();
        assert_eq!(fs::read_to_string(&secret).unwrap(), "private");
        assert_eq!(read(dir.path()).unwrap().content, "mine");
    }
}
