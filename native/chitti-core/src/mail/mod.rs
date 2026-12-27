//! Email: the accounts, copies of their newest messages, and what is being written.
//!
//! This thread answers from the database and never waits for a mail server. Each account has a
//! worker thread that does. Agents reach this through the server, which only lets them search,
//! read and add drafts. Sending always starts with the person.

mod accounts;
mod drafts;
mod message;
mod messages;
mod output;
mod post;
mod schema;
mod secrets;
mod server;
#[cfg(test)]
mod tests;
mod worker;

use std::collections::HashMap;
use std::io::{self, BufRead, Write};
use std::path::{Path, PathBuf};
use std::sync::mpsc::{Sender, channel};
use std::sync::{Arc, Mutex, MutexGuard, PoisonError};
use std::thread;

use base64::Engine;
use base64::engine::general_purpose::STANDARD as BASE64;
use rusqlite::Connection;
use serde::Deserialize;
use serde_json::{Value, json};

use crate::error::{Error, Result};
use crate::protocol::{self, Request, params, result};
use crate::store;
use accounts::Account;
use output::{Output, Reply};
use schema::MAIL;
pub use secrets::Keychain;
use secrets::Secrets;
use worker::{Job, Then, Worker};

/// Files leave in parts of this size, because one line cannot hold a large one.
const PART: usize = 2 * 1024 * 1024;

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct Target {
    id: String,
    #[serde(default)]
    for_agent: bool,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Act {
    id: String,
    action: messages::Action,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct ReadFile {
    id: String,
    index: u32,
    offset: usize,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct Detach {
    id: String,
    file_id: String,
}

/// What the threads need to look after accounts.
#[derive(Clone)]
struct Office {
    path: PathBuf,
    secrets: Arc<dyn Secrets>,
    output: Output,
    workers: Arc<Mutex<HashMap<String, Sender<Job>>>>,
}

impl Office {
    fn workers(&self) -> MutexGuard<'_, HashMap<String, Sender<Job>>> {
        self.workers.lock().unwrap_or_else(PoisonError::into_inner)
    }

    fn start(&self, account: Account) -> Result<()> {
        let (jobs, inbox) = channel();
        let id = account.id.clone();
        let (secrets, output) = (self.secrets.clone(), self.output.clone());
        let worker = Worker::new(&self.path, account, secrets, output)?;
        thread::spawn(move || worker.run(&inbox));
        self.workers().insert(id, jobs);
        Ok(())
    }

    fn give(&self, account: &str, job: Job) -> Result<()> {
        self.workers()
            .get(account)
            .and_then(|worker| worker.send(job).ok())
            .ok_or_else(|| Error::not_found("This email account is no longer connected."))
    }
}

/// Tries both servers, so a mistake shows while the person still looks at the form.
fn try_sign_in(account: &Account, password: &str) -> Result<()> {
    let mut session = server::sign_in(&account.imap, &account.username, password)?;
    let _ = session.logout();
    let mut connection = post::sign_in(account, password)?;
    let _ = connection.quit();
    Ok(())
}

pub struct Mail {
    database: Connection,
    office: Office,
}

impl Mail {
    pub fn open(
        path: &Path,
        secrets: Arc<dyn Secrets>,
        output: impl Write + Send + 'static,
    ) -> Result<Self> {
        let database = store::open(path, MAIL)?;
        drafts::recover(&database)?;
        let office = Office {
            path: path.to_owned(),
            secrets,
            output: Output::new(output),
            workers: Arc::default(),
        };
        for account in accounts::all(&database)? {
            office.start(account)?;
        }
        Ok(Self { database, office })
    }

    pub fn serve(mut self, input: impl BufRead) -> io::Result<()> {
        self.office.output.send(&protocol::hello());
        protocol::read(input, |request| {
            self.handle(request);
            Ok(())
        })
    }

    fn handle(&mut self, request: Request) {
        let Request { id, method, params } = request;
        let reply = self.office.output.reply(id, method.clone());
        // These may have to wait for a mail server, so another thread may answer.
        let done = match method.as_str() {
            "accounts.connect" => self.connect(params, reply),
            "accounts.update" => self.update(params, reply),
            "messages.act" => self.act(params, reply),
            "messages.open" => self.open_message(params, reply),
            "messages.file" => self.file(params, reply),
            "drafts.create" => self.create(params, reply),
            _ => {
                let outcome = self.answer(&method, params);
                reply.answer(outcome);
                Ok(())
            }
        };
        if let Err((reply, error)) = done {
            reply.answer(Err(error));
        }
    }

    /// Requests that need only the database.
    fn answer(&mut self, method: &str, value: Value) -> Result<Value> {
        match method {
            "accounts.list" => result(accounts::overview(&self.database)?),
            "accounts.disconnect" => {
                let Target { id, .. } = params(value)?;
                let account = accounts::get(&self.database, &id)?;
                self.office.secrets.delete(&account.secret())?;
                self.office.workers().remove(&id);
                accounts::delete(&self.database, &id)?;
                self.changed(Value::Null)
            }
            "accounts.look" => {
                for worker in self.office.workers().values() {
                    let _ = worker.send(Job::Look);
                }
                Ok(Value::Null)
            }
            "messages.list" => result(messages::list(&self.database, &params(value)?)?),
            "drafts.list" => result(drafts::list(&self.database)?),
            "drafts.save" => {
                let draft = drafts::save(&self.database, &params(value)?)?;
                self.changed(result(draft)?)
            }
            "drafts.delete" => {
                let Target { id, .. } = params(value)?;
                drafts::delete(&self.database, &id)?;
                self.changed(Value::Null)
            }
            "drafts.attach" => {
                let attach: drafts::Attach = params(value)?;
                let file = drafts::attach(&mut self.database, &attach)?;
                if attach.last {
                    self.office.output.changed();
                }
                Ok(json!({ "fileId": file }))
            }
            "drafts.detach" => {
                let Detach { id, file_id } = params(value)?;
                drafts::detach(&self.database, &id, &file_id)?;
                self.changed(Value::Null)
            }
            "drafts.send" => {
                let Target { id, .. } = params(value)?;
                self.send(&id)?;
                self.changed(Value::Null)
            }
            _ => Err(protocol::unknown_method()),
        }
    }

    fn changed(&self, value: Value) -> Result<Value> {
        self.office.output.changed();
        Ok(value)
    }

    fn send(&self, id: &str) -> Result<()> {
        let draft = drafts::get(&self.database, id)?;
        if draft.status == "sending" {
            return Ok(());
        }
        // Says right away what is missing, while the draft is still open.
        drafts::ready(&self.database, id)?;
        drafts::mark(&self.database, id, "sending", "")?;
        let job = Job::Send {
            draft: id.to_owned(),
        };
        self.office.give(&draft.account_id, job)
    }

    fn connect(&self, value: Value, reply: Reply) -> Started {
        let ready = params::<accounts::Connect>(value)
            .and_then(|connect| Ok((connect.checked(&self.database)?, connect)));
        let (account, connect) = match ready {
            Ok(ready) => ready,
            Err(error) => return Err((reply, error)),
        };
        let office = self.office.clone();
        thread::spawn(move || {
            let outcome = (|| {
                try_sign_in(&account, &connect.password)?;
                office.secrets.set(&account.secret(), &connect.password)?;
                let database = store::open(&office.path, MAIL)?;
                accounts::insert(&database, &account, connect.agents_may_read)?;
                let id = account.id.clone();
                office.start(account)?;
                Ok(json!({ "id": id }))
            })();
            office.output.changed();
            reply.answer(outcome);
        });
        Ok(())
    }

    fn update(&self, value: Value, reply: Reply) -> Started {
        let ready = params::<accounts::Update>(value)
            .and_then(|update| Ok((accounts::get(&self.database, &update.id)?, update)));
        let (account, update) = match ready {
            Ok(ready) => ready,
            Err(error) => return Err((reply, error)),
        };
        let office = self.office.clone();
        thread::spawn(move || {
            let outcome = (|| {
                let database = store::open(&office.path, MAIL)?;
                if let Some(password) = &update.password {
                    try_sign_in(&account, accounts::password(password)?)?;
                    office.secrets.set(&account.secret(), password)?;
                    accounts::note(&database, &account.id, "", false)?;
                }
                update.apply(&database)?;
                if update.password.is_some() || update.name.is_some() {
                    // The worker keeps the account as it was when it started.
                    office.start(accounts::get(&database, &account.id)?)?;
                }
                Ok(Value::Null)
            })();
            office.output.changed();
            reply.answer(outcome);
        });
        Ok(())
    }

    fn act(&self, value: Value, reply: Reply) -> Started {
        let ready = params::<Act>(value).and_then(|act| {
            let place = messages::place(&self.database, &act.id, false)?;
            act.action.apply(&self.database, &act.id)?;
            Ok((act, place))
        });
        let (Act { id, action }, place) = match ready {
            Ok(ready) => ready,
            Err(error) => return Err((reply, error)),
        };
        self.office.output.changed();
        let account = place.account_id.clone();
        let job = Job::Act {
            id,
            place,
            action,
            reply,
        };
        // Only a disconnected account has no worker, and then its messages are gone as well.
        let _ = self.office.give(&account, job);
        Ok(())
    }

    /// Answers with `then`, after fetching the rest of the message when only its beginning is here.
    fn whole(&mut self, id: &str, for_agent: bool, reply: Reply, then: Then) -> Started {
        let place = match messages::place(&self.database, id, for_agent) {
            Ok(place) => place,
            Err(error) => return Err((reply, error)),
        };
        if place.complete {
            reply.answer(then(&mut self.database));
            return Ok(());
        }
        let account = place.account_id.clone();
        let job = Job::Complete {
            id: id.to_owned(),
            place,
            then,
            reply,
        };
        let _ = self.office.give(&account, job);
        Ok(())
    }

    fn open_message(&mut self, value: Value, reply: Reply) -> Started {
        let Target { id, for_agent } = match params(value) {
            Ok(target) => target,
            Err(error) => return Err((reply, error)),
        };
        let wanted = id.clone();
        self.whole(
            &id,
            for_agent,
            reply,
            Box::new(move |database| result(messages::open(database, &wanted)?)),
        )
    }

    fn file(&mut self, value: Value, reply: Reply) -> Started {
        let ReadFile { id, index, offset } = match params(value) {
            Ok(file) => file,
            Err(error) => return Err((reply, error)),
        };
        let wanted = id.clone();
        self.whole(
            &id,
            false,
            reply,
            Box::new(move |database| {
                let (file, content) = message::file(&messages::raw(database, &wanted)?, index)
                    .ok_or_else(|| Error::not_found("This file is not in the message."))?;
                let rest = content.get(offset..).unwrap_or_default();
                let part = &rest[..rest.len().min(PART)];
                Ok(json!({
                    "name": file.name,
                    "mime": file.mime,
                    "size": content.len(),
                    "data": BASE64.encode(part),
                }))
            }),
        )
    }

    fn create(&mut self, value: Value, reply: Reply) -> Started {
        let create: drafts::Create = match params(value) {
            Ok(create) => create,
            Err(error) => return Err((reply, error)),
        };
        let about = create.about.as_ref().map(|about| about.message_id.clone());
        let for_agent = create.author.is_some();
        let output = self.office.output.clone();
        let then: Then = Box::new(move |database| {
            let draft = drafts::create(database, &create)?;
            output.changed();
            result(draft)
        });
        match about {
            Some(id) => self.whole(&id, for_agent, reply, then),
            None => {
                reply.answer(then(&mut self.database));
                Ok(())
            }
        }
    }
}

/// Handed to another thread, or refused before that.
type Started = std::result::Result<(), (Reply, Error)>;
