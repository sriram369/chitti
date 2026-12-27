use std::rc::Rc;

use rusqlite::types::{FromSql, FromSqlError, FromSqlResult, ToSql, ToSqlOutput, ValueRef};
use rusqlite::{Connection, OptionalExtension, Row, named_params};
use serde::{Deserialize, Serialize};

use super::{PAGE_MAX, Target};
use crate::error::{Error, Result};
use crate::input::{day, line, now, optional_line, paragraphs};
use crate::store::new_id;

const NAME_MAX: usize = 120;
const EMAIL_MAX: usize = 254;
const PHONE_MAX: usize = 40;
const NEXT_STEP_MAX: usize = 200;
const NOTES_MAX: usize = 20_000;

#[derive(Debug, Clone, Copy, Default, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum Stage {
    #[default]
    Lead,
    Talking,
    Customer,
    Past,
}

impl Stage {
    fn as_str(self) -> &'static str {
        match self {
            Stage::Lead => "lead",
            Stage::Talking => "talking",
            Stage::Customer => "customer",
            Stage::Past => "past",
        }
    }
}

impl ToSql for Stage {
    fn to_sql(&self) -> rusqlite::Result<ToSqlOutput<'_>> {
        Ok(self.as_str().into())
    }
}

impl FromSql for Stage {
    fn column_result(value: ValueRef<'_>) -> FromSqlResult<Self> {
        match value.as_str()? {
            "lead" => Ok(Stage::Lead),
            "talking" => Ok(Stage::Talking),
            "customer" => Ok(Stage::Customer),
            "past" => Ok(Stage::Past),
            _ => Err(FromSqlError::InvalidType),
        }
    }
}

/// A customer in a list, without the notes, which can be long.
#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct Summary {
    pub id: String,
    pub name: String,
    pub company: String,
    pub email: String,
    pub phone: String,
    pub stage: Stage,
    pub next_step: String,
    pub next_step_on: String,
    pub created_at: i64,
    pub updated_at: i64,
}

#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct Customer {
    #[serde(flatten)]
    pub summary: Summary,
    pub notes: String,
}

#[derive(Debug, Default, Serialize, PartialEq, Eq)]
pub struct Counts {
    lead: u32,
    talking: u32,
    customer: u32,
    past: u32,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Page {
    pub customers: Vec<Summary>,
    /// How many match the search in each stage, whichever stage is shown.
    pub counts: Counts,
}

/// What a person or an agent may fill in. A field that is left out keeps its value.
#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase", deny_unknown_fields, default)]
pub struct Fields {
    #[serde(skip_serializing_if = "Option::is_none")]
    pub name: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub company: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub email: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub phone: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub stage: Option<Stage>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub next_step: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub next_step_on: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub notes: Option<String>,
}

fn email(value: &str) -> Result<String> {
    let value = optional_line(value, "email", EMAIL_MAX)?;
    let plausible = match value.split_once('@') {
        Some((name, host)) => {
            !name.is_empty() && host.contains('.') && !host.contains('@') && !value.contains(' ')
        }
        None => value.is_empty(),
    };
    if plausible {
        Ok(value)
    } else {
        Err(Error::invalid("Enter an email like name@example.com."))
    }
}

impl Fields {
    /// The same fields as they would be saved, or why they cannot be.
    pub fn checked(&self) -> Result<Self> {
        let optional = |value: &Option<String>, label: &str, max: usize| {
            value
                .as_deref()
                .map(|value| optional_line(value, label, max))
                .transpose()
        };
        Ok(Self {
            name: self
                .name
                .as_deref()
                .map(|name| line(name, "name", NAME_MAX))
                .transpose()?,
            company: optional(&self.company, "company", NAME_MAX)?,
            email: self.email.as_deref().map(email).transpose()?,
            phone: optional(&self.phone, "phone number", PHONE_MAX)?,
            stage: self.stage,
            next_step: optional(&self.next_step, "next step", NEXT_STEP_MAX)?,
            next_step_on: self
                .next_step_on
                .as_deref()
                .map(|value| {
                    if value.trim().is_empty() {
                        Ok(String::new())
                    } else {
                        day(value)
                    }
                })
                .transpose()?,
            notes: self
                .notes
                .as_deref()
                .map(|notes| paragraphs(notes, "notes", NOTES_MAX))
                .transpose()?,
        })
    }

    pub fn is_empty(&self) -> bool {
        self == &Self::default()
    }
}

#[derive(Debug, Clone, Copy, Default, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum Sort {
    #[default]
    Recent,
    Name,
    /// Soonest first. Customers without a dated next step come last.
    NextStep,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Query {
    #[serde(default)]
    pub search: String,
    pub stage: Option<Stage>,
    #[serde(default)]
    pub sort: Sort,
    pub limit: u32,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Update {
    pub id: String,
    pub changes: Fields,
}

const SUMMARY: &str = "id, name, company, email, phone, stage, next_step, next_step_on, \
     created_at, updated_at";
const FOUND: &str = "found(:search, name, company, email, phone)";

fn summary(row: &Row<'_>) -> rusqlite::Result<Summary> {
    Ok(Summary {
        id: row.get("id")?,
        name: row.get("name")?,
        company: row.get("company")?,
        email: row.get("email")?,
        phone: row.get("phone")?,
        stage: row.get("stage")?,
        next_step: row.get("next_step")?,
        next_step_on: row.get("next_step_on")?,
        created_at: row.get("created_at")?,
        updated_at: row.get("updated_at")?,
    })
}

fn customer(row: &Row<'_>) -> rusqlite::Result<Customer> {
    Ok(Customer {
        summary: summary(row)?,
        notes: row.get("notes")?,
    })
}

pub fn get(connection: &Connection, id: &str) -> Result<Customer> {
    connection
        .prepare_cached(&format!(
            "SELECT {SUMMARY}, notes FROM customers WHERE id = ?1"
        ))?
        .query_row([id], customer)
        .optional()?
        .ok_or_else(|| Error::not_found("This customer no longer exists."))
}

pub fn with_email(connection: &Connection, email: &str) -> Result<Option<Summary>> {
    Ok(connection
        .query_row(
            &format!(
                "SELECT {SUMMARY} FROM customers WHERE email <> '' AND email = ?1 COLLATE NOCASE"
            ),
            [email],
            summary,
        )
        .optional()?)
}

pub fn create(connection: &Connection, input: &Fields) -> Result<Customer> {
    let fields = input.checked()?;
    let id = new_id(connection)?;
    connection.execute(
        "INSERT INTO customers (id, name, company, email, phone, stage, next_step, next_step_on,
                                notes, created_at, updated_at)
         VALUES (:id, :name, :company, :email, :phone, :stage, :next_step, :next_step_on,
                 :notes, :now, :now)",
        named_params! {
            ":id": id,
            ":name": fields.name.ok_or_else(|| Error::invalid("Enter a name."))?,
            ":company": fields.company.unwrap_or_default(),
            ":email": fields.email.unwrap_or_default(),
            ":phone": fields.phone.unwrap_or_default(),
            ":stage": fields.stage.unwrap_or_default(),
            ":next_step": fields.next_step.unwrap_or_default(),
            ":next_step_on": fields.next_step_on.unwrap_or_default(),
            ":notes": fields.notes.unwrap_or_default(),
            ":now": now(),
        },
    )?;
    get(connection, &id)
}

pub fn update(connection: &Connection, input: &Update) -> Result<Customer> {
    let fields = input.changes.checked()?;
    connection.execute(
        "UPDATE customers SET
             name = coalesce(:name, name), company = coalesce(:company, company),
             email = coalesce(:email, email), phone = coalesce(:phone, phone),
             stage = coalesce(:stage, stage), next_step = coalesce(:next_step, next_step),
             next_step_on = coalesce(:next_step_on, next_step_on),
             notes = coalesce(:notes, notes), updated_at = :now
         WHERE id = :id",
        named_params! {
            ":id": input.id, ":name": fields.name, ":company": fields.company,
            ":email": fields.email, ":phone": fields.phone, ":stage": fields.stage,
            ":next_step": fields.next_step, ":next_step_on": fields.next_step_on,
            ":notes": fields.notes, ":now": now(),
        },
    )?;
    get(connection, &input.id)
}

/// Adds to the notes, so nothing the person wrote meanwhile is lost.
pub fn add_note(connection: &Connection, id: &str, note: &str) -> Result<()> {
    let before = get(connection, id)?.notes;
    let notes = if before.is_empty() {
        note.to_owned()
    } else {
        format!("{before}\n\n{note}")
    };
    update(
        connection,
        &Update {
            id: id.to_owned(),
            changes: Fields {
                notes: Some(notes),
                ..Fields::default()
            },
        },
    )?;
    Ok(())
}

pub struct Customers {
    connection: Rc<Connection>,
}

impl Customers {
    pub fn new(connection: Rc<Connection>) -> Self {
        Self { connection }
    }

    fn rows<T>(
        &self,
        query: &Query,
        columns: &str,
        decode: fn(&Row<'_>) -> rusqlite::Result<T>,
    ) -> Result<Vec<T>> {
        let order = match query.sort {
            Sort::Recent => "updated_at DESC, id",
            Sort::Name => "name COLLATE NOCASE, id",
            Sort::NextStep => "next_step_on = '', next_step_on, updated_at DESC, id",
        };
        let rows = self
            .connection
            .prepare_cached(&format!(
                "SELECT {columns} FROM customers
                 WHERE (:stage IS NULL OR stage = :stage) AND {FOUND}
                 ORDER BY {order} LIMIT :limit"
            ))?
            .query_map(
                named_params! {
                    ":search": query.search, ":stage": query.stage, ":limit": query.limit,
                },
                decode,
            )?
            .collect::<rusqlite::Result<_>>()?;
        Ok(rows)
    }

    pub fn list(&self, query: &Query) -> Result<Page> {
        let limited = Query {
            search: query.search.clone(),
            limit: query.limit.clamp(1, PAGE_MAX),
            ..*query
        };
        let mut counts = Counts::default();
        let mut statement = self.connection.prepare_cached(&format!(
            "SELECT stage, count(*) FROM customers WHERE {FOUND} GROUP BY stage"
        ))?;
        let mut rows = statement.query(named_params! { ":search": query.search })?;
        while let Some(row) = rows.next()? {
            let count = row.get(1)?;
            match row.get(0)? {
                Stage::Lead => counts.lead = count,
                Stage::Talking => counts.talking = count,
                Stage::Customer => counts.customer = count,
                Stage::Past => counts.past = count,
            }
        }
        Ok(Page {
            customers: self.rows(&limited, SUMMARY, summary)?,
            counts,
        })
    }

    /// Everything that matches, notes included, for a file the person saves.
    pub fn export(&self, query: &Query) -> Result<Vec<Customer>> {
        self.rows(query, &format!("{SUMMARY}, notes"), customer)
    }

    pub fn get(&self, input: &Target) -> Result<Customer> {
        get(&self.connection, &input.id)
    }

    pub fn create(&self, input: &Fields) -> Result<Customer> {
        create(&self.connection, input)
    }

    pub fn update(&self, input: &Update) -> Result<Customer> {
        update(&self.connection, input)
    }

    /// Also removes the customer's payments and the suggestions about them.
    pub fn delete(&self, input: &Target) -> Result<()> {
        self.connection
            .execute("DELETE FROM customers WHERE id = ?1", [&input.id])?;
        Ok(())
    }
}
