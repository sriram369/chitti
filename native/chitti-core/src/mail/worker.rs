//! One thread for each account. It holds the connection to the mail server, looks for new mail,
//! and does there what the person did here.

use std::collections::{HashMap, HashSet, VecDeque};
use std::path::Path;
use std::sync::Arc;
use std::sync::mpsc::{Receiver, RecvTimeoutError, TryRecvError};
use std::time::{Duration, Instant};

use imap::types::Flag;
use imap_proto::NameAttribute;
use rusqlite::{Connection, OptionalExtension};
use serde_json::Value;

use super::accounts::{self, Account};
use super::drafts;
use super::messages::{self, Action, Arrival, Place, Role};
use super::output::{Output, Reply};
use super::post::{self, Sent};
use super::schema::MAIL;
use super::secrets::Secrets;
use super::server::{self, Reached, Session, Trouble, trouble};
use crate::error::{Error, Result};
use crate::store;

/// The newest messages of each folder are kept here. Older ones stay on the server.
const WINDOW: u32 = 500;
/// How much of a message is fetched before somebody opens it.
const BEGINNING: usize = 64 * 1024;
const MESSAGE_MAX: u32 = 60 * 1024 * 1024;
const BATCH: usize = 10;
const INBOX_EVERY: Duration = Duration::from_secs(60);
const OTHERS_EVERY: Duration = Duration::from_secs(300);
/// Servers hang up on quiet connections, and a computer that slept has lost its own.
const SESSION_IDLE_MAX: Duration = Duration::from_secs(90);

/// What to do with a message once all of it is here.
pub type Then = Box<dyn FnOnce(&mut Connection) -> Result<Value> + Send>;

pub enum Job {
    /// Look at every folder now.
    Look,
    Act {
        id: String,
        place: Place,
        action: Action,
        reply: Reply,
    },
    Complete {
        id: String,
        place: Place,
        then: Then,
        reply: Reply,
    },
    Send {
        draft: String,
    },
}

enum Step {
    Look(Role),
    Fetch { folder: Folder, uids: Vec<u32> },
}

#[derive(Clone)]
struct Folder {
    id: i64,
    path: String,
    uid_validity: Option<u32>,
}

struct Live {
    session: Session,
    used: Instant,
    can_move: bool,
    can_expunge_one: bool,
}

pub struct Worker {
    database: Connection,
    account: Account,
    secrets: Arc<dyn Secrets>,
    output: Output,
    live: Option<Live>,
    steps: VecDeque<Step>,
    inbox_due: Instant,
    others_due: Instant,
}

/// The names of the special folders on servers that do not mark them.
const NAMES: [(Role, &[&str]); 3] = [
    (
        Role::Sent,
        &["sent", "sent items", "sent messages", "sent mail"],
    ),
    (Role::Archive, &["archive", "archives", "all mail"]),
    (
        Role::Trash,
        &["trash", "deleted items", "deleted messages", "bin"],
    ),
];

impl Worker {
    pub fn new(
        database: &Path,
        account: Account,
        secrets: Arc<dyn Secrets>,
        output: Output,
    ) -> Result<Self> {
        let now = Instant::now();
        Ok(Self {
            database: store::open(database, MAIL)?,
            account,
            secrets,
            output,
            live: None,
            steps: VecDeque::new(),
            inbox_due: now,
            others_due: now,
        })
    }

    /// Works until the account is disconnected.
    pub fn run(mut self, jobs: &Receiver<Job>) {
        loop {
            // The person's own clicks go before the next batch of old mail.
            let job = if self.steps.is_empty() {
                self.schedule();
                let wait = self
                    .inbox_due
                    .min(self.others_due)
                    .saturating_duration_since(Instant::now());
                let idle = self.steps.is_empty();
                match jobs.recv_timeout(if idle { wait } else { Duration::ZERO }) {
                    Ok(job) => Some(job),
                    Err(RecvTimeoutError::Timeout) => None,
                    Err(RecvTimeoutError::Disconnected) => return,
                }
            } else {
                match jobs.try_recv() {
                    Ok(job) => Some(job),
                    Err(TryRecvError::Empty) => None,
                    Err(TryRecvError::Disconnected) => return,
                }
            };
            match job {
                Some(job) => self.handle(job),
                None => {
                    if let Some(step) = self.steps.pop_front() {
                        let done = self.step(step);
                        self.note(done);
                    }
                }
            }
        }
    }

    fn schedule(&mut self) {
        let now = Instant::now();
        // After a refused password only the person can make it work again.
        let signed_out = self
            .database
            .query_row(
                "SELECT signed_out FROM accounts WHERE id = ?1",
                [&self.account.id],
                |row| row.get(0),
            )
            .unwrap_or(true);
        if now >= self.inbox_due {
            self.inbox_due = now + INBOX_EVERY;
            if !signed_out {
                self.steps.push_back(Step::Look(Role::Inbox));
            }
        }
        if now >= self.others_due {
            self.others_due = now + OTHERS_EVERY;
            if !signed_out {
                self.steps.push_back(Step::Look(Role::Sent));
                self.steps.push_back(Step::Look(Role::Archive));
            }
        }
    }

    fn look_soon(&mut self, role: Role) {
        let waiting = |step: &Step| matches!(step, Step::Look(other) if *other == role);
        if !self.steps.iter().any(waiting) {
            self.steps.push_back(Step::Look(role));
        }
    }

    /// Tells the person how the last look went.
    fn note(&mut self, done: Reached<()>) {
        let (problem, signed_out) = match done {
            Ok(()) if self.steps.is_empty() => (String::new(), false),
            Ok(()) => return,
            Err(trouble) => {
                eprintln!("mail: {} ({})", trouble.message, trouble.detail);
                self.steps.clear();
                (trouble.message, trouble.signed_out)
            }
        };
        match accounts::note(&self.database, &self.account.id, &problem, signed_out) {
            Ok(changed) => {
                if changed {
                    self.output.changed();
                }
            }
            Err(cause) => eprintln!("mail: the account could not be updated: {cause}"),
        }
    }

    pub fn handle(&mut self, job: Job) {
        match job {
            Job::Look => {
                self.look_soon(Role::Inbox);
                self.look_soon(Role::Sent);
                self.look_soon(Role::Archive);
            }
            Job::Act {
                id,
                place,
                action,
                reply,
            } => {
                let done = self.act(&place, action);
                let settled = match &done {
                    Ok(()) => action.settle(&self.database, &id),
                    Err(_) => action.revert(&self.database, &id),
                };
                if done.is_ok() {
                    match action {
                        Action::Archive => self.look_soon(Role::Archive),
                        Action::Restore => self.look_soon(Role::Inbox),
                        _ => {}
                    }
                }
                self.output.changed();
                reply.answer(done.map_err(Error::from).and(settled).map(|()| Value::Null));
            }
            Job::Complete {
                id,
                place,
                then,
                reply,
            } => {
                let outcome = self
                    .fetch_all(&place)
                    .map_err(Error::from)
                    .and_then(|raw| messages::complete(&self.database, &id, &raw))
                    .and_then(|()| then(&mut self.database));
                self.output.changed();
                reply.answer(outcome);
            }
            Job::Send { draft } => {
                self.send(&draft);
                self.output.changed();
            }
        }
    }

    fn password(&self) -> Reached<String> {
        self.secrets
            .get(&self.account.secret())?
            .ok_or_else(|| Trouble {
                signed_out: true,
                ..Trouble::new(
                    "The password is no longer in this computer's keychain. Enter it again.",
                    "no keychain entry",
                )
            })
    }

    /// Runs commands on the connection, and once more on a new one when an old one broke.
    fn reach<T>(&mut self, run: impl Fn(&mut Live, &str) -> Reached<T>) -> Reached<T> {
        let host = self.account.imap.host.clone();
        if let Some(live) = &self.live
            && live.used.elapsed() > SESSION_IDLE_MAX
        {
            self.live = None;
        }
        if let Some(live) = &mut self.live {
            match run(live, &host) {
                Err(trouble) if trouble.broken => self.live = None,
                other => {
                    live.used = Instant::now();
                    return other;
                }
            }
        }
        let live = self.connect(&host)?;
        let live = self.live.insert(live);
        let outcome = run(live, &host);
        live.used = Instant::now();
        if matches!(&outcome, Err(trouble) if trouble.broken) {
            self.live = None;
        }
        outcome
    }

    fn connect(&self, host: &str) -> Reached<Live> {
        let password = self.password()?;
        let mut session = server::sign_in(&self.account.imap, &self.account.username, &password)?;
        let failed = |error| trouble(host, error);
        let able = session.capabilities().map_err(failed)?;
        let (can_move, can_expunge_one) = (able.has_str("MOVE"), able.has_str("UIDPLUS"));
        let mut found: HashMap<&'static str, String> = HashMap::from([("inbox", "INBOX".into())]);
        let names = session.list(Some(""), Some("*")).map_err(failed)?;
        let usable = || {
            names
                .iter()
                .filter(|name| !name.attributes().contains(&NameAttribute::NoSelect))
        };
        let marks: [(Role, NameAttribute<'_>); 4] = [
            (Role::Sent, NameAttribute::Sent),
            (Role::Archive, NameAttribute::Archive),
            (Role::Archive, NameAttribute::All),
            (Role::Trash, NameAttribute::Trash),
        ];
        for (role, mark) in marks {
            if let Some(name) = usable().find(|name| name.attributes().contains(&mark)) {
                found
                    .entry(role.as_str())
                    .or_insert_with(|| name.name().to_owned());
            }
        }
        for (role, known) in NAMES {
            for name in usable() {
                let last = name
                    .delimiter()
                    .and_then(|mark| name.name().rsplit(mark).next())
                    .unwrap_or(name.name())
                    .to_lowercase();
                if known.contains(&last.as_str()) {
                    found
                        .entry(role.as_str())
                        .or_insert_with(|| name.name().to_owned());
                }
            }
        }
        for (role, path) in found {
            self.know(role, &path)?;
        }
        Ok(Live {
            session,
            used: Instant::now(),
            can_move,
            can_expunge_one,
        })
    }

    fn know(&self, role: &str, path: &str) -> rusqlite::Result<()> {
        self.database.execute(
            "INSERT INTO folders (account_id, role, path) VALUES (?1, ?2, ?3)
             ON CONFLICT (account_id, role) DO UPDATE SET path = excluded.path, uid_validity = NULL
             WHERE path <> excluded.path",
            (&self.account.id, role, path),
        )?;
        Ok(())
    }

    fn folder(&self, role: Role) -> Reached<Option<Folder>> {
        Ok(self
            .database
            .query_row(
                "SELECT id, path, uid_validity FROM folders WHERE account_id = ?1 AND role = ?2",
                (&self.account.id, role.as_str()),
                |row| {
                    Ok(Folder {
                        id: row.get(0)?,
                        path: row.get(1)?,
                        uid_validity: row.get(2)?,
                    })
                },
            )
            .optional()?)
    }

    fn step(&mut self, step: Step) -> Reached<()> {
        match step {
            Step::Look(role) => self.look(role),
            Step::Fetch { folder, uids } => self.fetch(&folder, &uids),
        }
    }

    /// Compares a folder with the copy here, and plans to fetch what is new.
    fn look(&mut self, role: Role) -> Reached<()> {
        // Signing in finds the folders, so that has to come first.
        self.reach(|_, _| Ok(()))?;
        let Some(folder) = self.folder(role)? else {
            return Ok(());
        };
        let path = folder.path.clone();
        let (uid_validity, there) = self.reach(|live, host| {
            let failed = |error| trouble(host, error);
            let mailbox = live.session.examine(&path).map_err(failed)?;
            let mut there: HashMap<u32, (bool, bool)> = HashMap::new();
            if mailbox.exists > 0 {
                let first = mailbox.exists.saturating_sub(WINDOW - 1).max(1);
                let range = format!("{first}:{}", mailbox.exists);
                let found = live.session.fetch(range, "(UID FLAGS)").map_err(failed)?;
                for message in found.iter() {
                    let flags = message.flags();
                    if let Some(uid) = message.uid
                        && !flags.contains(&Flag::Deleted)
                    {
                        let unread = !flags.contains(&Flag::Seen);
                        there.insert(uid, (unread, flags.contains(&Flag::Flagged)));
                    }
                }
            }
            Ok((mailbox.uid_validity, there))
        })?;
        let transaction = self.database.transaction()?;
        let mut changed = 0;
        if folder.uid_validity != uid_validity {
            // The server numbered its messages anew, so the old numbers mean nothing now.
            changed +=
                transaction.execute("DELETE FROM messages WHERE folder_id = ?1", [folder.id])?;
            transaction.execute(
                "UPDATE folders SET uid_validity = ?2 WHERE id = ?1",
                (folder.id, uid_validity),
            )?;
        }
        let here: HashSet<u32> = transaction
            .prepare("SELECT uid FROM messages WHERE folder_id = ?1")?
            .query_map([folder.id], |row| row.get(0))?
            .collect::<rusqlite::Result<_>>()?;
        for uid in &here {
            changed += match there.get(uid) {
                Some((unread, starred)) => transaction.execute(
                    "UPDATE messages SET unread = ?3, starred = ?4
                     WHERE folder_id = ?1 AND uid = ?2 AND pending = 0
                       AND (unread <> ?3 OR starred <> ?4)",
                    (folder.id, uid, unread, starred),
                )?,
                None => transaction.execute(
                    "DELETE FROM messages WHERE folder_id = ?1 AND uid = ?2",
                    (folder.id, uid),
                )?,
            };
        }
        transaction.commit()?;
        let mut missing: Vec<u32> = there
            .into_keys()
            .filter(|uid| !here.contains(uid))
            .collect();
        missing.sort_unstable_by(|one, other| other.cmp(one));
        let folder = Folder {
            uid_validity,
            ..folder
        };
        for uids in missing.chunks(BATCH) {
            self.steps.push_back(Step::Fetch {
                folder: folder.clone(),
                uids: uids.to_vec(),
            });
        }
        if role == Role::Sent && missing.is_empty() {
            changed += usize::from(drafts::settle(&self.database, &self.account.id)?);
        }
        if changed > 0 {
            self.output.changed();
        }
        Ok(())
    }

    fn fetch(&mut self, folder: &Folder, uids: &[u32]) -> Reached<()> {
        let set = uids
            .iter()
            .map(u32::to_string)
            .collect::<Vec<_>>()
            .join(",");
        let query = format!("(UID FLAGS INTERNALDATE RFC822.SIZE BODY.PEEK[]<0.{BEGINNING}>)");
        let arrived = self.reach(|live, host| {
            let failed = |error| trouble(host, error);
            let mailbox = live.session.examine(&folder.path).map_err(failed)?;
            if mailbox.uid_validity != folder.uid_validity {
                return Ok(None);
            }
            live.session
                .uid_fetch(&set, &query)
                .map(Some)
                .map_err(failed)
        })?;
        let Some(arrived) = arrived else {
            return Ok(());
        };
        let transaction = self.database.transaction()?;
        for message in arrived.iter() {
            let (Some(uid), Some(raw)) = (message.uid, message.body()) else {
                continue;
            };
            let flags = message.flags();
            let size = message.size.unwrap_or_default() as usize;
            messages::insert(
                &transaction,
                &self.account.id,
                folder.id,
                &Arrival {
                    uid,
                    received_at: message.internal_date().map(|date| date.timestamp_millis()),
                    unread: !flags.contains(&Flag::Seen),
                    starred: flags.contains(&Flag::Flagged),
                    complete: raw.len() < BEGINNING || size == raw.len(),
                    raw,
                },
            )?;
        }
        transaction.commit()?;
        drafts::settle(&self.database, &self.account.id)?;
        if self.account.name.is_empty()
            && let Some(name) = accounts::take_name(&self.database, &self.account.id)?
        {
            self.account.name = name;
        }
        self.output.changed();
        Ok(())
    }

    fn fetch_all(&mut self, place: &Place) -> Reached<Vec<u8>> {
        self.reach(|live, host| {
            let failed = |error| trouble(host, error);
            let mailbox = live.session.examine(&place.path).map_err(failed)?;
            let gone = || Trouble::new("This message is no longer in the mailbox.", "");
            if mailbox.uid_validity != place.uid_validity {
                return Err(gone());
            }
            let uid = place.uid.to_string();
            let size = live
                .session
                .uid_fetch(&uid, "RFC822.SIZE")
                .map_err(failed)?
                .iter()
                .find_map(|message| message.size)
                .ok_or_else(gone)?;
            if size > MESSAGE_MAX {
                return Err(Trouble::new(
                    "This message is too large to open here.",
                    size,
                ));
            }
            let found = live
                .session
                .uid_fetch(&uid, "BODY.PEEK[]")
                .map_err(failed)?;
            found
                .iter()
                .find_map(|message| message.body().map(<[u8]>::to_vec))
                .ok_or_else(gone)
        })
    }

    fn act(&mut self, place: &Place, action: Action) -> Reached<()> {
        let target = match action {
            Action::Archive => Some(self.folder_or_new(Role::Archive, "Archive")?),
            Action::Restore => Some(self.folder_or_new(Role::Inbox, "INBOX")?),
            Action::Delete => Some(self.folder_or_new(Role::Trash, "Trash")?),
            _ => None,
        };
        self.reach(|live, host| {
            let failed = |error| trouble(host, error);
            let mailbox = live.session.select(&place.path).map_err(failed)?;
            if mailbox.uid_validity != place.uid_validity {
                return Err(Trouble::new(
                    "This message is no longer in the mailbox.",
                    "",
                ));
            }
            let uid = place.uid.to_string();
            let flags = match action {
                Action::Read => "+FLAGS (\\Seen)",
                Action::Unread => "-FLAGS (\\Seen)",
                Action::Star => "+FLAGS (\\Flagged)",
                Action::Unstar => "-FLAGS (\\Flagged)",
                Action::Archive | Action::Restore | Action::Delete => "+FLAGS (\\Deleted)",
            };
            if let Some(target) = &target {
                if live.can_move {
                    return live.session.uid_mv(&uid, target).map_err(failed);
                }
                live.session.uid_copy(&uid, target).map_err(failed)?;
            }
            live.session.uid_store(&uid, flags).map_err(failed)?;
            // Without UIDPLUS this would also remove what other programs marked, so it stays marked.
            if target.is_some() && live.can_expunge_one {
                live.session.uid_expunge(&uid).map_err(failed)?;
            }
            Ok(())
        })
    }

    fn folder_or_new(&mut self, role: Role, name: &str) -> Reached<String> {
        self.reach(|_, _| Ok(()))?;
        if let Some(folder) = self.folder(role)? {
            return Ok(folder.path);
        }
        self.reach(|live, host| {
            live.session
                .create(name)
                .map_err(|error| trouble(host, error))
        })?;
        self.know(role.as_str(), name)?;
        Ok(name.to_owned())
    }

    fn send(&mut self, id: &str) {
        let sent = (|| -> Reached<(Sent, Vec<u8>)> {
            let ready = drafts::ready(&self.database, id)?;
            let connection = post::sign_in(&self.account, &self.password()?)?;
            Ok((
                post::send(&self.account, connection, &ready.message),
                ready.copy,
            ))
        })();
        let marked = match sent {
            Ok((Sent::Yes, copy)) => {
                // It is out. Nothing that goes wrong from here on may invite sending it again.
                let gone = self
                    .database
                    .execute("DELETE FROM drafts WHERE id = ?1", [id])
                    .map(|_| ());
                if !self.account.files_sent_mail()
                    && let Err(trouble) = self.file(&copy)
                {
                    eprintln!("mail: {} ({})", trouble.message, trouble.detail);
                    self.output.notice(&format!(
                        "Your email was sent, but {} did not save a copy in Sent.",
                        self.account.imap.host
                    ));
                }
                self.look_soon(Role::Sent);
                gone
            }
            Ok((Sent::No(trouble), _)) | Err(trouble) => {
                eprintln!("mail: not sent: {} ({})", trouble.message, trouble.detail);
                drafts::mark(&self.database, id, "failed", &trouble.message)
            }
            Ok((Sent::Unsure(detail), _)) => {
                eprintln!("mail: may not have been sent: {detail}");
                self.look_soon(Role::Sent);
                drafts::mark(&self.database, id, "unsure", drafts::UNSURE)
            }
        };
        if let Err(cause) = marked {
            eprintln!("mail: a draft could not be updated: {cause}");
        }
    }

    /// Puts a copy of a sent email in the Sent folder.
    fn file(&mut self, copy: &[u8]) -> Reached<()> {
        let path = self.folder_or_new(Role::Sent, "Sent")?;
        self.reach(|live, host| {
            live.session
                .append(&path, copy)
                .flag(Flag::Seen)
                .finish()
                .map(|_| ())
                .map_err(|error| trouble(host, error))
        })
    }
}
