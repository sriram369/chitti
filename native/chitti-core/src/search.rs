//! Search that ignores case in every language. SQLite's own LIKE only does so for English.

use rusqlite::Connection;
use rusqlite::functions::FunctionFlags;

use crate::error::Result;

/// Adds `found(search, text, ...)`: every word of the search is somewhere in the texts.
pub fn register(connection: &Connection) -> Result<()> {
    connection.create_scalar_function(
        "found",
        -1,
        FunctionFlags::SQLITE_UTF8 | FunctionFlags::SQLITE_DETERMINISTIC,
        |context| {
            let mut texts = Vec::with_capacity(context.len());
            for index in 0..context.len() {
                texts.push(context.get::<String>(index)?.to_lowercase());
            }
            let (search, texts) = texts
                .split_first()
                .map_or(("", &[][..]), |(search, rest)| (search.as_str(), rest));
            Ok(search
                .split_whitespace()
                .all(|word| texts.iter().any(|text| text.contains(word))))
        },
    )?;
    Ok(())
}
