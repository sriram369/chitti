use std::rc::Rc;

use rusqlite::{Connection, OptionalExtension, Row, named_params};
use serde::{Deserialize, Serialize};

use super::customers::{self, Summary};
use super::{Target, payments};
use crate::error::{Error, Result};
use crate::input::{now, paragraphs};
use crate::store::new_id;

const REASON_MAX: usize = 1_000;
const NOTE_MAX: usize = 4_000;
/// An agent that keeps suggesting is stopped here instead of burying the person.
const OPEN_MAX: i64 = 200;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(
    tag = "kind",
    rename_all = "camelCase",
    rename_all_fields = "camelCase",
    deny_unknown_fields
)]
pub enum Change {
    AddCustomer {
        customer: customers::Fields,
    },
    UpdateCustomer {
        customer_id: String,
        changes: customers::Fields,
        /// Goes below the notes that are there. Agents cannot rewrite notes.
        note: String,
    },
    AddPayment {
        customer_id: String,
        payment: payments::Fields,
    },
}

impl Change {
    fn customer_id(&self) -> Option<&str> {
        match self {
            Change::AddCustomer { .. } => None,
            Change::UpdateCustomer { customer_id, .. } | Change::AddPayment { customer_id, .. } => {
                Some(customer_id)
            }
        }
    }
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Suggestion {
    pub id: String,
    /// Null when it came from a chat that is no agent's.
    pub agent_id: Option<String>,
    /// The customer as they are now, unless the change adds them.
    pub customer: Option<Summary>,
    pub change: Change,
    pub reason: String,
    pub created_at: i64,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Make {
    agent_id: Option<String>,
    change: Change,
    reason: String,
}

struct Stored {
    id: String,
    agent_id: Option<String>,
    change: String,
    reason: String,
    created_at: i64,
}

const COLUMNS: &str = "id, agent_id, change, reason, created_at";

fn stored(row: &Row<'_>) -> rusqlite::Result<Stored> {
    Ok(Stored {
        id: row.get("id")?,
        agent_id: row.get("agent_id")?,
        change: row.get("change")?,
        reason: row.get("reason")?,
        created_at: row.get("created_at")?,
    })
}

pub struct Suggestions {
    connection: Rc<Connection>,
}

impl Suggestions {
    pub fn new(connection: Rc<Connection>) -> Self {
        Self { connection }
    }

    fn open(&self, stored: Stored) -> Result<Suggestion> {
        let change: Change = serde_json::from_str(&stored.change)
            .map_err(|cause| Error::internal("A suggestion could not be read.", cause))?;
        let customer = match change.customer_id() {
            Some(id) => Some(customers::get(&self.connection, id)?.summary),
            None => None,
        };
        Ok(Suggestion {
            id: stored.id,
            agent_id: stored.agent_id,
            customer,
            change,
            reason: stored.reason,
            created_at: stored.created_at,
        })
    }

    fn get(&self, id: &str) -> Result<Suggestion> {
        let found = self
            .connection
            .query_row(
                &format!("SELECT {COLUMNS} FROM suggestions WHERE id = ?1"),
                [id],
                stored,
            )
            .optional()?
            .ok_or_else(|| Error::not_found("This suggestion was already answered."))?;
        self.open(found)
    }

    /// Oldest first, so what waits longest is answered first.
    pub fn list(&self) -> Result<Vec<Suggestion>> {
        let rows = self
            .connection
            .prepare_cached(&format!(
                "SELECT {COLUMNS} FROM suggestions ORDER BY created_at, id"
            ))?
            .query_map([], stored)?
            .collect::<rusqlite::Result<Vec<_>>>()?;
        rows.into_iter().map(|row| self.open(row)).collect()
    }

    /// Refuses what could not be accepted later, while the agent can still correct it.
    fn checked(&self, change: &Change) -> Result<Change> {
        Ok(match change {
            Change::AddCustomer { customer } => {
                let customer = customer.checked()?;
                if customer.name.is_none() {
                    return Err(Error::invalid("Enter a name."));
                }
                if let Some(known) = customers::with_email(
                    &self.connection,
                    customer.email.as_deref().unwrap_or_default(),
                )? {
                    return Err(Error::conflict(format!(
                        "{} already has this email. Suggest an update to customer {} instead.",
                        known.name, known.id
                    )));
                }
                Change::AddCustomer { customer }
            }
            Change::UpdateCustomer {
                customer_id,
                changes,
                note,
            } => {
                customers::get(&self.connection, customer_id)?;
                let changes = changes.checked()?;
                let note = paragraphs(note, "note", NOTE_MAX)?;
                if changes.notes.is_some() {
                    return Err(Error::invalid(
                        "Notes can be added to but not replaced. Use the note field.",
                    ));
                }
                if changes.is_empty() && note.is_empty() {
                    return Err(Error::invalid("Suggest at least one change."));
                }
                Change::UpdateCustomer {
                    customer_id: customer_id.clone(),
                    changes,
                    note,
                }
            }
            Change::AddPayment {
                customer_id,
                payment,
            } => {
                customers::get(&self.connection, customer_id)?;
                Change::AddPayment {
                    customer_id: customer_id.clone(),
                    payment: payment.checked()?,
                }
            }
        })
    }

    pub fn make(&self, input: &Make) -> Result<Suggestion> {
        let change = self.checked(&input.change)?;
        let reason = paragraphs(&input.reason, "reason", REASON_MAX)?;
        let written = serde_json::to_string(&change)
            .map_err(|cause| Error::internal("The suggestion could not be saved.", cause))?;
        let same: Option<String> = self
            .connection
            .query_row(
                "SELECT id FROM suggestions WHERE change = ?1",
                [&written],
                |row| row.get(0),
            )
            .optional()?;
        if let Some(id) = same {
            return self.get(&id);
        }
        let open: i64 =
            self.connection
                .query_row("SELECT count(*) FROM suggestions", [], |row| row.get(0))?;
        if open >= OPEN_MAX {
            return Err(Error::conflict(format!(
                "{OPEN_MAX} suggestions already wait for an answer. Ask the person to go through them first."
            )));
        }
        let id = new_id(&self.connection)?;
        self.connection.execute(
            "INSERT INTO suggestions (id, agent_id, customer_id, change, reason, created_at)
             VALUES (:id, :agent, :customer, :change, :reason, :now)",
            named_params! {
                ":id": id, ":agent": input.agent_id, ":customer": change.customer_id(),
                ":change": written, ":reason": reason, ":now": now(),
            },
        )?;
        self.get(&id)
    }

    /// Makes the change and closes the suggestion together, or does neither.
    pub fn accept(&self, input: &Target) -> Result<()> {
        let suggestion = self.get(&input.id)?;
        let transaction = self.connection.unchecked_transaction()?;
        match suggestion.change {
            Change::AddCustomer { customer } => {
                customers::create(&transaction, &customer)?;
            }
            Change::UpdateCustomer {
                customer_id,
                changes,
                note,
            } => {
                if !note.is_empty() {
                    customers::add_note(&transaction, &customer_id, &note)?;
                }
                customers::update(
                    &transaction,
                    &customers::Update {
                        id: customer_id,
                        changes,
                    },
                )?;
            }
            Change::AddPayment {
                customer_id,
                payment,
            } => {
                payments::create(
                    &transaction,
                    &payments::Create {
                        customer_id,
                        payment,
                    },
                )?;
            }
        }
        transaction.execute("DELETE FROM suggestions WHERE id = ?1", [&input.id])?;
        transaction.commit()?;
        Ok(())
    }

    pub fn decline(&self, input: &Target) -> Result<()> {
        self.connection
            .execute("DELETE FROM suggestions WHERE id = ?1", [&input.id])?;
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::super::customers::{Customers, Query, Stage};
    use super::super::payments::{Payments, Status};
    use super::*;
    use crate::error::Code;
    use crate::store;

    struct Crm {
        _dir: tempfile::TempDir,
        customers: Customers,
        payments: Payments,
        suggestions: Suggestions,
    }

    fn setup() -> Crm {
        let dir = tempfile::tempdir().unwrap();
        let connection =
            Rc::new(store::open(&dir.path().join("chitti.sqlite"), store::RECORDS).unwrap());
        Crm {
            _dir: dir,
            customers: Customers::new(connection.clone()),
            payments: Payments::new(connection.clone()),
            suggestions: Suggestions::new(connection),
        }
    }

    fn named(name: &str) -> customers::Fields {
        customers::Fields {
            name: Some(name.into()),
            ..Default::default()
        }
    }

    fn target(id: &str) -> Target {
        Target { id: id.into() }
    }

    fn make(crm: &Crm, change: Change) -> Result<Suggestion> {
        crm.suggestions.make(&Make {
            agent_id: None,
            change,
            reason: "They wrote back".into(),
        })
    }

    fn names(crm: &Crm, search: &str) -> Vec<String> {
        let query = Query {
            search: search.into(),
            stage: None,
            sort: customers::Sort::Name,
            limit: 10,
        };
        let page = crm.customers.list(&query).unwrap();
        page.customers.into_iter().map(|c| c.name).collect()
    }

    #[test]
    fn nothing_changes_until_the_person_accepts() {
        let crm = setup();
        let suggestion = make(
            &crm,
            Change::AddCustomer {
                customer: named("Zoë Öst"),
            },
        )
        .unwrap();
        assert!(names(&crm, "").is_empty());
        crm.suggestions.accept(&target(&suggestion.id)).unwrap();
        assert_eq!(names(&crm, "ZOË öst"), ["Zoë Öst"]);
        // A second click must not add them twice.
        let again = crm.suggestions.accept(&target(&suggestion.id));
        assert_eq!(again.unwrap_err().code, Code::NotFound);
        assert_eq!(names(&crm, "").len(), 1);
    }

    #[test]
    fn an_update_keeps_what_the_person_wrote_since() {
        let crm = setup();
        let ada = crm.customers.create(&named("Ada")).unwrap().summary.id;
        let suggestion = make(
            &crm,
            Change::UpdateCustomer {
                customer_id: ada.clone(),
                changes: customers::Fields {
                    stage: Some(Stage::Talking),
                    ..Default::default()
                },
                note: "Wants a demo".into(),
            },
        )
        .unwrap();
        crm.customers
            .update(&customers::Update {
                id: ada.clone(),
                changes: customers::Fields {
                    notes: Some("Met in Paris".into()),
                    phone: Some("+1 555".into()),
                    ..Default::default()
                },
            })
            .unwrap();
        crm.suggestions.accept(&target(&suggestion.id)).unwrap();
        let after = crm.customers.get(&target(&ada)).unwrap();
        assert_eq!(after.notes, "Met in Paris\n\nWants a demo");
        assert_eq!(after.summary.phone, "+1 555");
        assert_eq!(after.summary.stage, Stage::Talking);
    }

    #[test]
    fn what_could_not_be_accepted_is_refused_and_repeats_are_one() {
        let crm = setup();
        let known = customers::Fields {
            email: Some("ada@example.com".into()),
            ..named("Ada")
        };
        crm.customers.create(&known).unwrap();
        let twin = customers::Fields {
            email: Some("ADA@example.com".into()),
            ..named("Ada L")
        };
        let refused = make(&crm, Change::AddCustomer { customer: twin });
        assert_eq!(refused.unwrap_err().code, Code::Conflict);

        let add = Change::AddCustomer {
            customer: named("Grace"),
        };
        let first = make(&crm, add.clone()).unwrap();
        assert_eq!(make(&crm, add).unwrap().id, first.id);
    }

    #[test]
    fn deleting_a_customer_takes_their_payments_and_suggestions() {
        let crm = setup();
        let ada = crm.customers.create(&named("Ada")).unwrap().summary.id;
        let payment = payments::Fields {
            description: "Website".into(),
            amount: 125_000,
            currency: "usd".into(),
            status: Status::Due,
            day: "2026-12-31".into(),
        };
        crm.payments
            .create(&payments::Create {
                customer_id: ada.clone(),
                payment: payment.clone(),
            })
            .unwrap();
        make(
            &crm,
            Change::AddPayment {
                customer_id: ada.clone(),
                payment,
            },
        )
        .unwrap();
        let all = payments::Query {
            search: "ada".into(),
            status: None,
            customer_id: None,
            limit: 10,
        };
        let page = crm.payments.list(&all).unwrap();
        assert_eq!((page.count, page.payments[0].amount), (1, 125_000));
        assert_eq!(page.payments[0].currency, "USD");

        crm.customers.delete(&target(&ada)).unwrap();
        assert_eq!(crm.payments.list(&all).unwrap().count, 0);
        assert!(crm.suggestions.list().unwrap().is_empty());
    }
}
