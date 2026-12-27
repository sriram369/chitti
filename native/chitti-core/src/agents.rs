use std::fs;
use std::io::ErrorKind;
use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};

use rusqlite::{Connection, OptionalExtension, Row, named_params};
use serde::{Deserialize, Serialize};

use crate::error::{Error, Result};
use crate::instructions::{self, Instructions};

const NAME_MAX: usize = 40;
const DESIGNATION_MAX: usize = 60;
const BRIEF_MAX: usize = 4_000;
const AVATAR_MAX: usize = 40;
const LINK_ID_MAX: usize = 200;

#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct Agent {
    pub id: String,
    pub name: String,
    pub designation: String,
    /// A token the interface draws. This program only checks that it is one.
    pub avatar: String,
    /// The agent's own folder, absolute. Its instructions live there and it works there.
    pub folder: String,
    pub project_id: Option<String>,
    pub thread_id: Option<String>,
    pub created_at: i64,
    pub updated_at: i64,
    pub archived_at: Option<i64>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Create {
    name: String,
    designation: String,
    avatar: String,
    brief: Option<String>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Update {
    id: String,
    name: Option<String>,
    designation: Option<String>,
    avatar: Option<String>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Target {
    id: String,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Link {
    id: String,
    project_id: String,
    thread_id: String,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct SaveInstructions {
    id: String,
    content: String,
    /// The revision the edit started from, so a save never drops text written since.
    expected_revision: String,
}

pub struct Agents {
    connection: Connection,
    home: PathBuf,
}

fn now() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_or(0, |elapsed| {
            i64::try_from(elapsed.as_millis()).unwrap_or(i64::MAX)
        })
}

/// One line of text the person typed, without the characters that would break a line or hide.
fn line(value: &str, label: &str, max: usize) -> Result<String> {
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

fn avatar(value: &str) -> Result<String> {
    let valid = !value.is_empty()
        && value.len() <= AVATAR_MAX
        && value
            .bytes()
            .all(|byte| byte.is_ascii_lowercase() || byte.is_ascii_digit() || byte == b'-');
    if valid {
        Ok(value.to_owned())
    } else {
        Err(Error::invalid("Choose an avatar from the list."))
    }
}

fn link_id(value: &str) -> Result<&str> {
    if value.is_empty() || value.len() > LINK_ID_MAX || value.chars().any(char::is_control) {
        return Err(Error::invalid("The agent's chat could not be linked."));
    }
    Ok(value)
}

fn slug(name: &str) -> String {
    let mut slug = String::new();
    for character in name.chars().flat_map(char::to_lowercase) {
        if character.is_ascii_alphanumeric() {
            slug.push(character);
        } else if !slug.is_empty() && !slug.ends_with('-') {
            slug.push('-');
        }
    }
    let slug = slug.trim_end_matches('-');
    // Windows reserves these as file names whatever the extension.
    let reserved = ["con", "prn", "aux", "nul"].contains(&slug)
        || (slug.len() == 4 && (slug.starts_with("com") || slug.starts_with("lpt")));
    if slug.is_empty() || reserved {
        format!("agent-{slug}").trim_end_matches('-').to_owned()
    } else {
        slug.to_owned()
    }
}

fn duplicate_name(cause: rusqlite::Error, name: &str) -> Error {
    match cause.sqlite_error_code() {
        Some(rusqlite::ErrorCode::ConstraintViolation) => {
            Error::conflict(format!("There is already an agent called {name}."))
        }
        _ => cause.into(),
    }
}

const COLUMNS: &str = "id, name, designation, avatar, folder, project_id, thread_id, \
     created_at, updated_at, archived_at";

impl Agents {
    pub fn new(connection: Connection, home: PathBuf) -> Result<Self> {
        fs::create_dir_all(&home)
            .map_err(|cause| Error::internal("The agents folder could not be made.", cause))?;
        Ok(Self { connection, home })
    }

    fn decode(&self, row: &Row<'_>) -> rusqlite::Result<Agent> {
        let folder: String = row.get("folder")?;
        Ok(Agent {
            id: row.get("id")?,
            name: row.get("name")?,
            designation: row.get("designation")?,
            avatar: row.get("avatar")?,
            folder: self.home.join(folder).to_string_lossy().into_owned(),
            project_id: row.get("project_id")?,
            thread_id: row.get("thread_id")?,
            created_at: row.get("created_at")?,
            updated_at: row.get("updated_at")?,
            archived_at: row.get("archived_at")?,
        })
    }

    pub fn list(&self) -> Result<Vec<Agent>> {
        let mut statement = self.connection.prepare_cached(&format!(
            "SELECT {COLUMNS} FROM agents ORDER BY position, created_at"
        ))?;
        let agents = statement
            .query_map([], |row| self.decode(row))?
            .collect::<rusqlite::Result<_>>()?;
        Ok(agents)
    }

    fn get(&self, id: &str) -> Result<Agent> {
        self.connection
            .query_row(
                &format!("SELECT {COLUMNS} FROM agents WHERE id = ?1"),
                [id],
                |row| self.decode(row),
            )
            .optional()?
            .ok_or_else(|| Error::not_found("This agent no longer exists."))
    }

    /// Makes a folder nobody has. Folders outlive their agents, so a name can already be taken.
    fn claim_folder(&self, name: &str) -> Result<String> {
        let base = slug(name);
        for attempt in 1..=1_000 {
            let folder = if attempt == 1 {
                base.clone()
            } else {
                format!("{base}-{attempt}")
            };
            match fs::create_dir(self.home.join(&folder)) {
                Ok(()) => return Ok(folder),
                Err(cause) if cause.kind() == ErrorKind::AlreadyExists => {}
                Err(cause) => {
                    return Err(Error::internal(
                        "The agent's folder could not be made.",
                        cause,
                    ));
                }
            }
        }
        Err(Error::conflict(
            "Too many agents have used this name. Choose another.",
        ))
    }

    pub fn create(&mut self, input: &Create) -> Result<Agent> {
        let name = line(&input.name, "name", NAME_MAX)?;
        let designation = line(&input.designation, "designation", DESIGNATION_MAX)?;
        let avatar = avatar(&input.avatar)?;
        let brief = input
            .brief
            .as_deref()
            .map(str::trim)
            .filter(|brief| !brief.is_empty());
        if brief.is_some_and(|brief| brief.chars().count() > BRIEF_MAX) {
            return Err(Error::invalid(format!(
                "The description can be at most {BRIEF_MAX} characters. You can write more in the agent's instructions."
            )));
        }
        let content = instructions::template(&name, &designation, brief);
        instructions::check_size(&content)?;

        // The row is written first inside the transaction, so a taken name never makes a folder.
        let transaction = self.connection.unchecked_transaction()?;
        let id: String =
            transaction.query_row("SELECT lower(hex(randomblob(16)))", [], |row| row.get(0))?;
        transaction
            .execute(
                "INSERT INTO agents (id, name, designation, avatar, folder, position, created_at, updated_at)
                 VALUES (:id, :name, :designation, :avatar, :id,
                         (SELECT coalesce(max(position), 0) + 1 FROM agents), :now, :now)",
                named_params! {
                    ":id": id, ":name": name, ":designation": designation,
                    ":avatar": avatar, ":now": now(),
                },
            )
            .map_err(|cause| duplicate_name(cause, &name))?;
        let folder = self.claim_folder(&name)?;
        let path = self.home.join(&folder);
        let saved = instructions::write(&path, &content).and_then(|_| {
            transaction.execute(
                "UPDATE agents SET folder = ?1 WHERE id = ?2",
                [&folder, &id],
            )?;
            transaction.commit()?;
            Ok(())
        });
        if let Err(error) = saved {
            // Made a moment ago by this call, so nothing of the person's is in it.
            let _ = fs::remove_dir_all(&path);
            return Err(error);
        }
        self.get(&id)
    }

    pub fn update(&mut self, input: &Update) -> Result<Agent> {
        let before = self.get(&input.id)?;
        let name = match &input.name {
            Some(name) => line(name, "name", NAME_MAX)?,
            None => before.name.clone(),
        };
        let designation = match &input.designation {
            Some(designation) => line(designation, "designation", DESIGNATION_MAX)?,
            None => before.designation.clone(),
        };
        let avatar = match &input.avatar {
            Some(value) => avatar(value)?,
            None => before.avatar.clone(),
        };
        let transaction = self.connection.unchecked_transaction()?;
        transaction
            .execute(
                "UPDATE agents SET name = :name, designation = :designation, avatar = :avatar,
                        updated_at = :now WHERE id = :id",
                named_params! {
                    ":id": before.id, ":name": name, ":designation": designation,
                    ":avatar": avatar, ":now": now(),
                },
            )
            .map_err(|cause| duplicate_name(cause, &name))?;
        if (&name, &designation) != (&before.name, &before.designation) {
            let folder = Path::new(&before.folder);
            // An unreadable file is the person's to sort out; it must not block a rename.
            if let Ok(current) = instructions::read(folder) {
                let next = instructions::renamed(
                    &current.content,
                    (&before.name, &before.designation),
                    (&name, &designation),
                );
                if next != current.content {
                    instructions::write(folder, &next)?;
                }
            }
        }
        transaction.commit()?;
        self.get(&before.id)
    }

    pub fn link(&mut self, input: &Link) -> Result<Agent> {
        let (project, thread) = (link_id(&input.project_id)?, link_id(&input.thread_id)?);
        self.connection
            .execute(
                "UPDATE agents SET project_id = ?1, thread_id = ?2, updated_at = ?3 WHERE id = ?4",
                rusqlite::params![project, thread, now(), input.id],
            )
            .map_err(|cause| match cause.sqlite_error_code() {
                Some(rusqlite::ErrorCode::ConstraintViolation) => {
                    Error::conflict("That chat already belongs to another agent.")
                }
                _ => cause.into(),
            })?;
        self.get(&input.id)
    }

    /// Takes the agent off the list. Its folder, instructions and chat are kept.
    pub fn archive(&mut self, input: &Target) -> Result<Agent> {
        self.connection.execute(
            "UPDATE agents SET archived_at = ?1, updated_at = ?1 WHERE id = ?2 AND archived_at IS NULL",
            rusqlite::params![now(), input.id],
        )?;
        self.get(&input.id)
    }

    pub fn restore(&mut self, input: &Target) -> Result<Agent> {
        let agent = self.get(&input.id)?;
        self.connection
            .execute(
                "UPDATE agents SET archived_at = NULL, updated_at = ?1 WHERE id = ?2",
                rusqlite::params![now(), agent.id],
            )
            .map_err(|cause| duplicate_name(cause, &agent.name))?;
        self.get(&agent.id)
    }

    pub fn read_instructions(&self, input: &Target) -> Result<Instructions> {
        instructions::read(Path::new(&self.get(&input.id)?.folder))
    }

    pub fn save_instructions(&self, input: &SaveInstructions) -> Result<Instructions> {
        let agent = self.get(&input.id)?;
        let folder = Path::new(&agent.folder);
        fs::create_dir_all(folder)
            .map_err(|cause| Error::internal("The agent's folder could not be made.", cause))?;
        if instructions::read(folder)?.revision != input.expected_revision {
            return Err(Error::conflict(
                "These instructions changed since you opened them. Reload to see the new text.",
            ));
        }
        instructions::write(folder, &input.content)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::error::Code;
    use crate::store;

    fn agents(dir: &Path) -> Agents {
        Agents::new(
            store::open(&dir.join("chitti.sqlite")).unwrap(),
            dir.join("agents"),
        )
        .unwrap()
    }

    fn create(name: &str, designation: &str) -> Create {
        Create {
            name: name.into(),
            designation: designation.into(),
            avatar: "round-dots-blue".into(),
            brief: None,
        }
    }

    fn target(agent: &Agent) -> Target {
        Target {
            id: agent.id.clone(),
        }
    }

    #[test]
    fn editing_one_agents_file_leaves_the_other_alone() {
        let dir = tempfile::tempdir().unwrap();
        let mut agents = agents(dir.path());
        let atlas = agents.create(&create("Atlas", "Team lead")).unwrap();
        let mira = agents.create(&create("Mira", "Writer")).unwrap();
        assert_ne!(atlas.folder, mira.folder);
        let before = agents.read_instructions(&target(&mira)).unwrap();
        let opened = agents.read_instructions(&target(&atlas)).unwrap();
        agents
            .save_instructions(&SaveInstructions {
                id: atlas.id.clone(),
                content: "Only Atlas.\n".into(),
                expected_revision: opened.revision.clone(),
            })
            .unwrap();
        assert_eq!(agents.read_instructions(&target(&mira)).unwrap(), before);
        assert_eq!(
            agents.read_instructions(&target(&atlas)).unwrap().content,
            "Only Atlas.\n"
        );
        let stale = agents.save_instructions(&SaveInstructions {
            id: atlas.id.clone(),
            content: "Lost.\n".into(),
            expected_revision: opened.revision,
        });
        assert_eq!(stale.unwrap_err().code, Code::Conflict);
    }

    #[test]
    fn a_taken_name_is_refused_without_leaving_a_folder() {
        let dir = tempfile::tempdir().unwrap();
        let mut agents = agents(dir.path());
        agents.create(&create("Atlas", "Team lead")).unwrap();
        let error = agents.create(&create(" atlas ", "Other")).unwrap_err();
        assert_eq!(error.code, Code::Conflict);
        assert_eq!(fs::read_dir(dir.path().join("agents")).unwrap().count(), 1);
        assert_eq!(agents.list().unwrap().len(), 1);
    }

    #[test]
    fn a_rename_keeps_the_folder_and_updates_the_introduction() {
        let dir = tempfile::tempdir().unwrap();
        let mut agents = agents(dir.path());
        let atlas = agents.create(&create("Atlas", "Team lead")).unwrap();
        let renamed = agents
            .update(&Update {
                id: atlas.id.clone(),
                name: Some("Mira".into()),
                designation: None,
                avatar: None,
            })
            .unwrap();
        assert_eq!(renamed.folder, atlas.folder);
        let text = agents.read_instructions(&target(&atlas)).unwrap().content;
        assert!(text.starts_with("# Mira\n\nYou are Mira. Your role is Team lead.\n"));
    }

    #[test]
    fn archiving_frees_the_name_and_restoring_checks_it() {
        let dir = tempfile::tempdir().unwrap();
        let mut agents = agents(dir.path());
        let first = agents.create(&create("Atlas", "Team lead")).unwrap();
        agents.archive(&target(&first)).unwrap();
        assert!(Path::new(&first.folder).join("AGENTS.md").exists());
        let second = agents.create(&create("Atlas", "Planner")).unwrap();
        assert_ne!(first.folder, second.folder);
        assert_eq!(
            agents.restore(&target(&first)).unwrap_err().code,
            Code::Conflict
        );
        agents.archive(&target(&second)).unwrap();
        assert_eq!(agents.restore(&target(&first)).unwrap().archived_at, None);
    }

    #[test]
    fn one_chat_belongs_to_one_agent() {
        let dir = tempfile::tempdir().unwrap();
        let mut agents = agents(dir.path());
        let atlas = agents.create(&create("Atlas", "Team lead")).unwrap();
        let mira = agents.create(&create("Mira", "Writer")).unwrap();
        let link = |id: &str| Link {
            id: id.into(),
            project_id: "p".into(),
            thread_id: "t".into(),
        };
        assert_eq!(
            agents.link(&link(&atlas.id)).unwrap().thread_id.as_deref(),
            Some("t")
        );
        assert_eq!(
            agents.link(&link(&mira.id)).unwrap_err().code,
            Code::Conflict
        );
        assert_eq!(
            agents.link(&link("nobody")).unwrap_err().code,
            Code::NotFound
        );
    }

    #[test]
    fn names_become_safe_folder_names() {
        for (name, folder) in [
            ("Atlas", "atlas"),
            ("../../etc", "etc"),
            ("சிட்டி", "agent"),
            ("CON", "agent-con"),
            ("Dr. Vaseegaran  2", "dr-vaseegaran-2"),
        ] {
            assert_eq!(slug(name), folder);
        }
        assert_eq!(line("a\u{0}b", "name", 40).unwrap_err().code, Code::Invalid);
        assert_eq!(line("   ", "name", 40).unwrap_err().code, Code::Invalid);
        assert_eq!(line(" two\n words ", "name", 40).unwrap(), "two words");
        assert!(line(&"x".repeat(41), "name", 40).is_err());
    }
}
