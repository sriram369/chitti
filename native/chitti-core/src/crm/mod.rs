//! Customers, what they owe or paid, and the changes agents suggest.
//!
//! Agents only ever add suggestions. A customer or payment changes when the person says so.

mod customers;
mod payments;
mod suggestions;

pub use customers::Customers;
pub use payments::Payments;
pub use suggestions::Suggestions;

use rusqlite::Connection;
use serde::Deserialize;

use crate::error::Result;

/// The most rows one answer holds. Longer lists are read in pages by asking for more.
const PAGE_MAX: u32 = 5_000;

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Target {
    id: String,
}

fn new_id(connection: &Connection) -> Result<String> {
    Ok(connection.query_row("SELECT lower(hex(randomblob(16)))", [], |row| row.get(0))?)
}
