use std::collections::HashSet;
use std::rc::Rc;

use rusqlite::{Connection, OptionalExtension, Row, named_params};
use serde::{Deserialize, Serialize};

use crate::error::{Error, Result};
use crate::input::{line, link_id, now};

const NAME_MAX: usize = 60;
const MEMBERS_MIN: usize = 2;
const MEMBERS_MAX: usize = 8;
const REPLY_LIMIT_MAX: u32 = 30;
const TEXT_MAX: usize = 100_000;
/// Enough for one line in a list, without sending whole replies for every room.
const PREVIEW_MAX: usize = 400;
const PAGE_MAX: u32 = 200;
/// The most an agent is given to catch up on, newest kept. Older talk stays in the room.
const CATCH_UP_MAX: u32 = 40;

#[derive(Debug, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct Member {
    pub agent_id: String,
    /// Where this agent takes part. Null until its first turn.
    pub thread_id: Option<String>,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum Kind {
    User,
    Agent,
    /// An agent's turn ended without a reply. The text says why.
    Failed,
    /// The agents used up their replies and wait for the person.
    Limit,
}

impl Kind {
    fn as_str(self) -> &'static str {
        match self {
            Kind::User => "user",
            Kind::Agent => "agent",
            Kind::Failed => "failed",
            Kind::Limit => "limit",
        }
    }

    fn parse(value: &str) -> Self {
        match value {
            "user" => Kind::User,
            "agent" => Kind::Agent,
            "failed" => Kind::Failed,
            _ => Kind::Limit,
        }
    }
}

#[derive(Debug, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct Message {
    /// Grows with every message in every room, so it also orders them.
    pub seq: i64,
    pub kind: Kind,
    pub agent_id: Option<String>,
    pub text: String,
    pub created_at: i64,
}

#[derive(Debug, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct Room {
    pub id: String,
    pub name: String,
    /// How many replies the agents may write before the person speaks again.
    pub reply_limit: u32,
    pub members: Vec<Member>,
    /// The start of the newest message.
    pub last_message: Option<Message>,
    pub unread: u32,
    pub created_at: i64,
    pub archived_at: Option<i64>,
}

#[derive(Debug, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct Page {
    /// Oldest first.
    pub messages: Vec<Message>,
    pub has_earlier: bool,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Create {
    name: String,
    agent_ids: Vec<String>,
    reply_limit: u32,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Update {
    id: String,
    name: Option<String>,
    agent_ids: Option<Vec<String>>,
    reply_limit: Option<u32>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Target {
    id: String,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Messages {
    id: String,
    before: Option<i64>,
    limit: u32,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Post {
    id: String,
    kind: Kind,
    agent_id: Option<String>,
    text: String,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct MemberTarget {
    id: String,
    agent_id: String,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct LinkMember {
    id: String,
    agent_id: String,
    thread_id: String,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Heard {
    id: String,
    agent_id: String,
    seq: i64,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Seen {
    id: String,
    seq: i64,
}

pub struct Rooms {
    connection: Rc<Connection>,
}

fn reply_limit(value: u32) -> Result<u32> {
    if (1..=REPLY_LIMIT_MAX).contains(&value) {
        Ok(value)
    } else {
        Err(Error::invalid(format!(
            "The reply limit must be between 1 and {REPLY_LIMIT_MAX}."
        )))
    }
}

fn members(ids: &[String]) -> Result<&[String]> {
    if ids.iter().collect::<HashSet<_>>().len() != ids.len() {
        return Err(Error::invalid("An agent can be in a room only once."));
    }
    if (MEMBERS_MIN..=MEMBERS_MAX).contains(&ids.len()) {
        Ok(ids)
    } else {
        Err(Error::invalid(format!(
            "Choose between {MEMBERS_MIN} and {MEMBERS_MAX} agents."
        )))
    }
}

fn unknown_agent(cause: rusqlite::Error) -> Error {
    match cause.sqlite_error_code() {
        Some(rusqlite::ErrorCode::ConstraintViolation) => {
            Error::not_found("One of these agents no longer exists.")
        }
        _ => cause.into(),
    }
}

fn message(row: &Row<'_>) -> rusqlite::Result<Message> {
    Ok(Message {
        seq: row.get("seq")?,
        kind: Kind::parse(&row.get::<_, String>("kind")?),
        agent_id: row.get("agent_id")?,
        text: row.get("text")?,
        created_at: row.get("created_at")?,
    })
}

const COLUMNS: &str = "id, name, reply_limit, created_at, archived_at,
    (SELECT count(*) FROM room_messages
      WHERE room_id = rooms.id AND seq > rooms.seen AND kind <> 'user') AS unread";

impl Rooms {
    pub fn new(connection: Rc<Connection>) -> Self {
        Self { connection }
    }

    fn decode(&self, row: &Row<'_>) -> rusqlite::Result<Room> {
        let id: String = row.get("id")?;
        let members = self
            .connection
            .prepare_cached(
                "SELECT agent_id, thread_id FROM room_members WHERE room_id = ?1 ORDER BY position",
            )?
            .query_map([&id], |row| {
                Ok(Member {
                    agent_id: row.get(0)?,
                    thread_id: row.get(1)?,
                })
            })?
            .collect::<rusqlite::Result<_>>()?;
        let last_message = self
            .connection
            .prepare_cached(&format!(
                "SELECT seq, kind, agent_id, substr(text, 1, {PREVIEW_MAX}) AS text, created_at
                 FROM room_messages WHERE room_id = ?1 ORDER BY seq DESC LIMIT 1"
            ))?
            .query_row([&id], message)
            .optional()?;
        Ok(Room {
            id,
            name: row.get("name")?,
            reply_limit: row.get("reply_limit")?,
            members,
            last_message,
            unread: row.get("unread")?,
            created_at: row.get("created_at")?,
            archived_at: row.get("archived_at")?,
        })
    }

    /// Every room, the one spoken in last first.
    pub fn list(&self) -> Result<Vec<Room>> {
        let mut statement = self.connection.prepare_cached(&format!(
            "SELECT {COLUMNS} FROM rooms ORDER BY
               coalesce((SELECT max(created_at) FROM room_messages WHERE room_id = rooms.id),
                        created_at) DESC, created_at DESC"
        ))?;
        let rooms = statement
            .query_map([], |row| self.decode(row))?
            .collect::<rusqlite::Result<_>>()?;
        Ok(rooms)
    }

    fn get(&self, id: &str) -> Result<Room> {
        self.connection
            .query_row(
                &format!("SELECT {COLUMNS} FROM rooms WHERE id = ?1"),
                [id],
                |row| self.decode(row),
            )
            .optional()?
            .ok_or_else(|| Error::not_found("This meeting room no longer exists."))
    }

    fn set_members(&self, room: &str, agents: &[String]) -> Result<()> {
        // Someone who stays keeps their thread and their place in the conversation.
        let staying: HashSet<&String> = agents.iter().collect();
        for member in self.get(room)?.members {
            if !staying.contains(&member.agent_id) {
                self.connection.execute(
                    "DELETE FROM room_members WHERE room_id = ?1 AND agent_id = ?2",
                    [room, &member.agent_id],
                )?;
            }
        }
        for (position, agent) in agents.iter().enumerate() {
            self.connection
                .execute(
                    "INSERT INTO room_members (room_id, agent_id, position) VALUES (?1, ?2, ?3)
                     ON CONFLICT DO UPDATE SET position = excluded.position",
                    rusqlite::params![room, agent, position as i64],
                )
                .map_err(unknown_agent)?;
        }
        Ok(())
    }

    pub fn create(&self, input: &Create) -> Result<Room> {
        let name = line(&input.name, "name", NAME_MAX)?;
        let limit = reply_limit(input.reply_limit)?;
        let agents = members(&input.agent_ids)?;
        let transaction = self.connection.unchecked_transaction()?;
        let id: String =
            transaction.query_row("SELECT lower(hex(randomblob(16)))", [], |row| row.get(0))?;
        transaction.execute(
            "INSERT INTO rooms (id, name, reply_limit, created_at, updated_at)
             VALUES (:id, :name, :limit, :now, :now)",
            named_params! { ":id": id, ":name": name, ":limit": limit, ":now": now() },
        )?;
        self.set_members(&id, agents)?;
        transaction.commit()?;
        self.get(&id)
    }

    pub fn update(&self, input: &Update) -> Result<Room> {
        let before = self.get(&input.id)?;
        let name = match &input.name {
            Some(name) => line(name, "name", NAME_MAX)?,
            None => before.name,
        };
        let limit = match input.reply_limit {
            Some(limit) => reply_limit(limit)?,
            None => before.reply_limit,
        };
        let transaction = self.connection.unchecked_transaction()?;
        transaction.execute(
            "UPDATE rooms SET name = :name, reply_limit = :limit, updated_at = :now WHERE id = :id",
            named_params! { ":id": input.id, ":name": name, ":limit": limit, ":now": now() },
        )?;
        if let Some(agents) = &input.agent_ids {
            self.set_members(&input.id, members(agents)?)?;
        }
        transaction.commit()?;
        self.get(&input.id)
    }

    /// Takes the room off the list. Its messages are kept.
    pub fn archive(&self, input: &Target) -> Result<Room> {
        self.connection.execute(
            "UPDATE rooms SET archived_at = ?1, updated_at = ?1 WHERE id = ?2 AND archived_at IS NULL",
            rusqlite::params![now(), input.id],
        )?;
        self.get(&input.id)
    }

    pub fn restore(&self, input: &Target) -> Result<Room> {
        self.connection.execute(
            "UPDATE rooms SET archived_at = NULL, updated_at = ?1 WHERE id = ?2",
            rusqlite::params![now(), input.id],
        )?;
        self.get(&input.id)
    }

    pub fn messages(&self, input: &Messages) -> Result<Page> {
        self.get(&input.id)?;
        let limit = input.limit.clamp(1, PAGE_MAX) as usize;
        let mut messages = self
            .connection
            .prepare_cached(
                "SELECT seq, kind, agent_id, text, created_at FROM room_messages
                 WHERE room_id = ?1 AND seq < ?2 ORDER BY seq DESC LIMIT ?3",
            )?
            .query_map(
                rusqlite::params![input.id, input.before.unwrap_or(i64::MAX), limit as i64 + 1],
                message,
            )?
            .collect::<rusqlite::Result<Vec<_>>>()?;
        let has_earlier = messages.len() > limit;
        messages.truncate(limit);
        messages.reverse();
        Ok(Page {
            messages,
            has_earlier,
        })
    }

    pub fn post(&self, input: &Post) -> Result<Message> {
        let room = self.get(&input.id)?;
        let text = input.text.trim();
        let speaks = matches!(input.kind, Kind::User | Kind::Agent);
        if speaks && text.is_empty() {
            return Err(Error::invalid("Write a message first."));
        }
        if text.chars().count() > TEXT_MAX {
            return Err(Error::invalid("This message is too long."));
        }
        let from_agent = matches!(input.kind, Kind::Agent | Kind::Failed);
        let known = input
            .agent_id
            .as_ref()
            .is_some_and(|agent| room.members.iter().any(|member| &member.agent_id == agent));
        if from_agent != input.agent_id.is_some() || (from_agent && !known) {
            return Err(Error::invalid("This agent is not in the meeting room."));
        }
        let at = now();
        let transaction = self.connection.unchecked_transaction()?;
        transaction.execute(
            "INSERT INTO room_messages (room_id, kind, agent_id, text, created_at)
             VALUES (?1, ?2, ?3, ?4, ?5)",
            rusqlite::params![input.id, input.kind.as_str(), input.agent_id, text, at],
        )?;
        let seq = transaction.last_insert_rowid();
        if input.kind == Kind::User {
            // Someone who writes in a room has read it.
            transaction.execute(
                "UPDATE rooms SET seen = ?1 WHERE id = ?2",
                rusqlite::params![seq, input.id],
            )?;
        }
        transaction.commit()?;
        Ok(Message {
            seq,
            kind: input.kind,
            agent_id: input.agent_id.clone(),
            text: text.to_owned(),
            created_at: at,
        })
    }

    pub fn link_member(&self, input: &LinkMember) -> Result<Room> {
        let changed = self.connection.execute(
            "UPDATE room_members SET thread_id = ?1 WHERE room_id = ?2 AND agent_id = ?3",
            [link_id(&input.thread_id)?, &input.id, &input.agent_id],
        )?;
        if changed == 0 {
            return Err(Error::not_found("This agent is not in the meeting room."));
        }
        self.get(&input.id)
    }

    /// What others said since the agent's last turn, oldest first.
    pub fn unheard(&self, input: &MemberTarget) -> Result<Page> {
        let mut messages = self
            .connection
            .prepare_cached(
                "SELECT seq, kind, agent_id, text, created_at FROM room_messages
                 WHERE room_id = :room AND kind IN ('user', 'agent')
                   AND agent_id IS NOT :agent
                   AND seq > (SELECT heard FROM room_members
                               WHERE room_id = :room AND agent_id = :agent)
                 ORDER BY seq DESC LIMIT :limit",
            )?
            .query_map(
                named_params! {
                    ":room": input.id, ":agent": input.agent_id, ":limit": CATCH_UP_MAX + 1,
                },
                message,
            )?
            .collect::<rusqlite::Result<Vec<_>>>()?;
        let has_earlier = messages.len() > CATCH_UP_MAX as usize;
        messages.truncate(CATCH_UP_MAX as usize);
        messages.reverse();
        Ok(Page {
            messages,
            has_earlier,
        })
    }

    pub fn heard(&self, input: &Heard) -> Result<()> {
        self.connection.execute(
            "UPDATE room_members SET heard = max(heard, ?1) WHERE room_id = ?2 AND agent_id = ?3",
            rusqlite::params![input.seq, input.id, input.agent_id],
        )?;
        Ok(())
    }

    pub fn seen(&self, input: &Seen) -> Result<()> {
        self.connection.execute(
            "UPDATE rooms SET seen = max(seen, ?1) WHERE id = ?2",
            rusqlite::params![input.seq, input.id],
        )?;
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::error::Code;
    use crate::store;

    fn setup() -> (tempfile::TempDir, Rooms) {
        let dir = tempfile::tempdir().unwrap();
        let connection = store::open(&dir.path().join("chitti.sqlite")).unwrap();
        for id in ["maya", "theo", "nila"] {
            connection
                .execute(
                    "INSERT INTO agents (id, name, designation, avatar, folder, position, created_at, updated_at)
                     VALUES (?1, ?1, 'Lead', 'a', ?1, 1, 1, 1)",
                    [id],
                )
                .unwrap();
        }
        (dir, Rooms::new(Rc::new(connection)))
    }

    fn ids(ids: &[&str]) -> Vec<String> {
        ids.iter().map(|id| (*id).to_owned()).collect()
    }

    fn room(rooms: &Rooms, agents: &[&str]) -> Room {
        rooms
            .create(&Create {
                name: "Launch".into(),
                agent_ids: ids(agents),
                reply_limit: 4,
            })
            .unwrap()
    }

    fn post(rooms: &Rooms, room: &Room, kind: Kind, agent: Option<&str>, text: &str) -> i64 {
        rooms
            .post(&Post {
                id: room.id.clone(),
                kind,
                agent_id: agent.map(str::to_owned),
                text: text.into(),
            })
            .unwrap()
            .seq
    }

    fn unheard(rooms: &Rooms, room: &Room, agent: &str) -> Vec<String> {
        let page = rooms
            .unheard(&MemberTarget {
                id: room.id.clone(),
                agent_id: agent.into(),
            })
            .unwrap();
        page.messages.into_iter().map(|m| m.text).collect()
    }

    #[test]
    fn an_agent_hears_what_others_said_once_and_never_itself() {
        let (_dir, rooms) = setup();
        let room = room(&rooms, &["maya", "theo"]);
        post(&rooms, &room, Kind::User, None, "Plan the launch");
        post(&rooms, &room, Kind::Agent, Some("maya"), "On it");
        post(&rooms, &room, Kind::Failed, Some("maya"), "No model");
        assert_eq!(unheard(&rooms, &room, "maya"), ["Plan the launch"]);
        assert_eq!(unheard(&rooms, &room, "theo"), ["Plan the launch", "On it"]);

        let seq = post(&rooms, &room, Kind::User, None, "Thanks");
        rooms
            .heard(&Heard {
                id: room.id.clone(),
                agent_id: "theo".into(),
                seq,
            })
            .unwrap();
        assert!(unheard(&rooms, &room, "theo").is_empty());
        assert_eq!(
            unheard(&rooms, &room, "maya"),
            ["Plan the launch", "Thanks"]
        );
    }

    #[test]
    fn changing_members_keeps_the_place_of_those_who_stay() {
        let (_dir, rooms) = setup();
        let room = room(&rooms, &["maya", "theo"]);
        rooms
            .link_member(&LinkMember {
                id: room.id.clone(),
                agent_id: "theo".into(),
                thread_id: "thread-1".into(),
            })
            .unwrap();
        let changed = rooms
            .update(&Update {
                id: room.id.clone(),
                name: None,
                agent_ids: Some(ids(&["nila", "theo"])),
                reply_limit: None,
            })
            .unwrap();
        let members: Vec<_> = changed
            .members
            .iter()
            .map(|m| (m.agent_id.as_str(), m.thread_id.as_deref()))
            .collect();
        assert_eq!(members, [("nila", None), ("theo", Some("thread-1"))]);

        let refused = rooms.update(&Update {
            id: room.id.clone(),
            name: Some("Renamed".into()),
            agent_ids: Some(ids(&["nila", "ghost"])),
            reply_limit: None,
        });
        assert_eq!(refused.unwrap_err().code, Code::NotFound);
        assert_eq!(rooms.list().unwrap()[0], changed);
    }

    #[test]
    fn unread_counts_replies_until_the_person_reads_or_writes() {
        let (_dir, rooms) = setup();
        let room = room(&rooms, &["maya", "theo"]);
        post(&rooms, &room, Kind::User, None, "Hello");
        post(&rooms, &room, Kind::Agent, Some("maya"), "Hi");
        let seq = post(&rooms, &room, Kind::Agent, Some("theo"), "Hey");
        let unread = || rooms.list().unwrap()[0].unread;
        assert_eq!(unread(), 2);
        rooms
            .seen(&Seen {
                id: room.id.clone(),
                seq,
            })
            .unwrap();
        assert_eq!(unread(), 0);
        post(&rooms, &room, Kind::Limit, None, "");
        assert_eq!(unread(), 1);
        post(&rooms, &room, Kind::User, None, "Go on");
        assert_eq!(unread(), 0);
    }

    #[test]
    fn messages_come_in_pages_oldest_first() {
        let (_dir, rooms) = setup();
        let room = room(&rooms, &["maya", "theo"]);
        for text in ["1", "2", "3"] {
            post(&rooms, &room, Kind::User, None, text);
        }
        let page = |before| {
            let page = rooms
                .messages(&Messages {
                    id: room.id.clone(),
                    before,
                    limit: 2,
                })
                .unwrap();
            let texts: Vec<_> = page.messages.iter().map(|m| m.text.clone()).collect();
            (texts, page.has_earlier, page.messages[0].seq)
        };
        let (newest, more, first) = page(None);
        assert_eq!((newest, more), (vec!["2".into(), "3".into()], true));
        let (oldest, more, _) = page(Some(first));
        assert_eq!((oldest, more), (vec!["1".to_owned()], false));
    }

    #[test]
    fn a_room_needs_two_different_agents_and_a_limit() {
        let (_dir, rooms) = setup();
        for (agents, limit) in [
            (vec!["maya"], 4),
            (vec!["maya", "maya"], 4),
            (vec!["maya", "theo"], 0),
        ] {
            let refused = rooms.create(&Create {
                name: "Launch".into(),
                agent_ids: ids(&agents),
                reply_limit: limit,
            });
            assert_eq!(refused.unwrap_err().code, Code::Invalid);
        }
        assert!(rooms.list().unwrap().is_empty());
    }
}
