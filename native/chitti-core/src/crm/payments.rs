use std::rc::Rc;

use rusqlite::types::{FromSql, FromSqlError, FromSqlResult, ToSql, ToSqlOutput, ValueRef};
use rusqlite::{Connection, OptionalExtension, Row, named_params};
use serde::{Deserialize, Serialize};

use super::{PAGE_MAX, Target, customers};
use crate::error::{Error, Result};
use crate::input::{day, line, now};
use crate::store::new_id;

const DESCRIPTION_MAX: usize = 200;
/// Keeps every sum exact in JavaScript as well.
const AMOUNT_MAX: i64 = 1_000_000_000_000;

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum Status {
    Due,
    Paid,
}

impl ToSql for Status {
    fn to_sql(&self) -> rusqlite::Result<ToSqlOutput<'_>> {
        Ok(match self {
            Status::Due => "due",
            Status::Paid => "paid",
        }
        .into())
    }
}

impl FromSql for Status {
    fn column_result(value: ValueRef<'_>) -> FromSqlResult<Self> {
        match value.as_str()? {
            "due" => Ok(Status::Due),
            "paid" => Ok(Status::Paid),
            _ => Err(FromSqlError::InvalidType),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Fields {
    pub description: String,
    /// In the currency's smallest unit.
    pub amount: i64,
    pub currency: String,
    pub status: Status,
    /// The day it is due, or the day it was paid.
    pub day: String,
}

impl Fields {
    /// The same fields as they would be saved, or why they cannot be.
    pub fn checked(&self) -> Result<Self> {
        if !(1..=AMOUNT_MAX).contains(&self.amount) {
            return Err(Error::invalid("Enter an amount above zero."));
        }
        let currency = self.currency.trim().to_ascii_uppercase();
        if currency.len() != 3 || !currency.bytes().all(|byte| byte.is_ascii_uppercase()) {
            return Err(Error::invalid("Enter a currency code like USD."));
        }
        Ok(Self {
            description: line(&self.description, "description", DESCRIPTION_MAX)?,
            amount: self.amount,
            currency,
            status: self.status,
            day: day(&self.day)?,
        })
    }
}

#[derive(Debug, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct Payment {
    pub id: String,
    pub customer_id: String,
    pub customer_name: String,
    pub description: String,
    pub amount: i64,
    pub currency: String,
    pub status: Status,
    pub day: String,
    pub created_at: i64,
}

/// What the matching payments add up to. Currencies are never mixed.
#[derive(Debug, Serialize, PartialEq, Eq)]
pub struct Total {
    currency: String,
    due: i64,
    paid: i64,
}

#[derive(Debug, Serialize)]
pub struct Page {
    pub payments: Vec<Payment>,
    pub totals: Vec<Total>,
    /// How many match, whether shown or not.
    pub count: u32,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Query {
    #[serde(default)]
    pub search: String,
    pub status: Option<Status>,
    pub customer_id: Option<String>,
    pub limit: u32,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Create {
    pub customer_id: String,
    pub payment: Fields,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Update {
    pub id: String,
    pub payment: Fields,
}

const COLUMNS: &str = "payments.id, customer_id, customers.name AS customer_name, description, \
     amount, currency, status, day, payments.created_at";
const JOINED: &str = "payments JOIN customers ON customers.id = customer_id";
const MATCHING: &str = "(:status IS NULL OR status = :status)
     AND (:customer IS NULL OR customer_id = :customer)
     AND found(:search, description, customers.name, customers.company)";

fn payment(row: &Row<'_>) -> rusqlite::Result<Payment> {
    Ok(Payment {
        id: row.get("id")?,
        customer_id: row.get("customer_id")?,
        customer_name: row.get("customer_name")?,
        description: row.get("description")?,
        amount: row.get("amount")?,
        currency: row.get("currency")?,
        status: row.get("status")?,
        day: row.get("day")?,
        created_at: row.get("created_at")?,
    })
}

fn get(connection: &Connection, id: &str) -> Result<Payment> {
    connection
        .query_row(
            &format!("SELECT {COLUMNS} FROM {JOINED} WHERE payments.id = ?1"),
            [id],
            payment,
        )
        .optional()?
        .ok_or_else(|| Error::not_found("This payment no longer exists."))
}

pub fn create(connection: &Connection, input: &Create) -> Result<Payment> {
    let fields = input.payment.checked()?;
    customers::get(connection, &input.customer_id)?;
    let id = new_id(connection)?;
    connection.execute(
        "INSERT INTO payments (id, customer_id, description, amount, currency, status, day, created_at)
         VALUES (:id, :customer, :description, :amount, :currency, :status, :day, :now)",
        named_params! {
            ":id": id, ":customer": input.customer_id, ":description": fields.description,
            ":amount": fields.amount, ":currency": fields.currency, ":status": fields.status,
            ":day": fields.day, ":now": now(),
        },
    )?;
    get(connection, &id)
}

pub struct Payments {
    connection: Rc<Connection>,
}

impl Payments {
    pub fn new(connection: Rc<Connection>) -> Self {
        Self { connection }
    }

    fn rows(&self, query: &Query, limit: u32) -> Result<Vec<Payment>> {
        // What is still owed comes first, longest waiting on top, then what was paid last.
        let rows = self
            .connection
            .prepare_cached(&format!(
                "SELECT {COLUMNS} FROM {JOINED} WHERE {MATCHING}
                 ORDER BY status, CASE status WHEN 'due' THEN day END, day DESC, payments.id
                 LIMIT :limit"
            ))?
            .query_map(
                named_params! {
                    ":search": query.search, ":status": query.status,
                    ":customer": query.customer_id, ":limit": limit,
                },
                payment,
            )?
            .collect::<rusqlite::Result<_>>()?;
        Ok(rows)
    }

    pub fn list(&self, query: &Query) -> Result<Page> {
        let mut statement = self.connection.prepare_cached(&format!(
            "SELECT currency, sum(iif(status = 'due', amount, 0)),
                    sum(iif(status = 'paid', amount, 0)), count(*)
             FROM {JOINED} WHERE {MATCHING} GROUP BY currency ORDER BY count(*) DESC, currency"
        ))?;
        let mut rows = statement.query(named_params! {
            ":search": query.search, ":status": query.status, ":customer": query.customer_id,
        })?;
        let (mut totals, mut count) = (Vec::new(), 0);
        while let Some(row) = rows.next()? {
            totals.push(Total {
                currency: row.get(0)?,
                due: row.get(1)?,
                paid: row.get(2)?,
            });
            count += row.get::<_, u32>(3)?;
        }
        Ok(Page {
            payments: self.rows(query, query.limit.clamp(1, PAGE_MAX))?,
            totals,
            count,
        })
    }

    pub fn export(&self, query: &Query) -> Result<Vec<Payment>> {
        self.rows(query, query.limit)
    }

    pub fn create(&self, input: &Create) -> Result<Payment> {
        create(&self.connection, input)
    }

    pub fn update(&self, input: &Update) -> Result<Payment> {
        let fields = input.payment.checked()?;
        self.connection.execute(
            "UPDATE payments SET description = :description, amount = :amount,
                    currency = :currency, status = :status, day = :day WHERE id = :id",
            named_params! {
                ":id": input.id, ":description": fields.description, ":amount": fields.amount,
                ":currency": fields.currency, ":status": fields.status, ":day": fields.day,
            },
        )?;
        get(&self.connection, &input.id)
    }

    pub fn delete(&self, input: &Target) -> Result<()> {
        self.connection
            .execute("DELETE FROM payments WHERE id = ?1", [&input.id])?;
        Ok(())
    }
}
