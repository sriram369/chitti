//! Reads messages. Whatever is in them was written by strangers.

use std::collections::HashMap;
use std::sync::Arc;
use std::sync::atomic::{AtomicBool, Ordering};

use ammonia::{Builder, UrlRelative};
use base64::Engine;
use base64::engine::general_purpose::STANDARD as BASE64;
use mail_parser::{Address, DateTime, HeaderValue, Message, MessageParser, MimeHeaders};
use serde::{Deserialize, Serialize};

const SNIPPET_MAX: usize = 200;
/// How much of a message the search looks through.
const WORDS_MAX: usize = 20_000;
/// Pictures inside the message are sent along with its text, so together they stay small.
const PICTURES_MAX: usize = 4 * 1024 * 1024;
const TEXT_MAX: usize = 1_000_000;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct Person {
    pub name: String,
    pub address: String,
}

/// What a list shows of a message, and what the search finds.
#[derive(Debug, PartialEq, Eq)]
pub struct Outline {
    pub message_id: String,
    pub from: Person,
    pub recipients: Vec<Person>,
    pub subject: String,
    pub sent_at: Option<i64>,
    pub snippet: String,
    pub words: String,
    pub files: bool,
}

#[derive(Debug, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct File {
    /// Where it is in the message.
    pub index: u32,
    pub name: String,
    pub mime: String,
    pub size: usize,
}

#[derive(Debug, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct Content {
    pub to: Vec<Person>,
    pub cc: Vec<Person>,
    /// Where answers go when it is not the sender.
    pub reply_to: Vec<Person>,
    pub text: String,
    /// Cleaned, with the pictures that came in the message. Pictures on the web are still links.
    pub html: Option<String>,
    pub web_pictures: bool,
    pub files: Vec<File>,
}

/// What an answer or a forwarded copy needs from the message it is about.
pub struct Source {
    pub message_id: String,
    pub references: Vec<String>,
    pub from: Person,
    pub reply_to: Vec<Person>,
    pub to: Vec<Person>,
    pub cc: Vec<Person>,
    pub subject: String,
    pub date: String,
    pub text: String,
}

fn parse(raw: &[u8]) -> Message<'_> {
    MessageParser::default().parse(raw).unwrap_or_default()
}

/// One line without the characters that would break it or hide something.
fn tidy(value: &str) -> String {
    value
        .split(|character: char| character.is_whitespace() || character.is_control())
        .filter(|word| !word.is_empty())
        .collect::<Vec<_>>()
        .join(" ")
}

fn shorten(value: &str, max: usize) -> String {
    match value.char_indices().nth(max) {
        Some((end, _)) => value[..end].to_owned(),
        None => value.to_owned(),
    }
}

/// An id goes back out in the headers of an answer, so anything unusual is dropped.
fn id(value: &str) -> Option<String> {
    let value = value.trim().trim_matches(['<', '>']);
    let plain = !value.is_empty()
        && value.len() <= 900
        && value
            .bytes()
            .all(|byte| byte.is_ascii_graphic() && !matches!(byte, b'<' | b'>'));
    plain.then(|| value.to_owned())
}

fn people(address: Option<&Address<'_>>) -> Vec<Person> {
    address
        .into_iter()
        .flat_map(Address::iter)
        .filter_map(|person| {
            Some(Person {
                name: tidy(person.name().unwrap_or_default()),
                address: tidy(person.address()?),
            })
        })
        .filter(|person| !person.address.is_empty())
        .collect()
}

fn sender(message: &Message<'_>) -> Person {
    people(message.from())
        .into_iter()
        .chain(people(message.sender()))
        .next()
        .unwrap_or(Person {
            name: String::new(),
            address: String::new(),
        })
}

fn body_text(message: &Message<'_>) -> String {
    let texts: Vec<_> = (0..message.text_body_count())
        .filter_map(|index| message.body_text(index))
        .collect();
    let text = texts.join("\n").replace("\r\n", "\n");
    shorten(text.trim(), TEXT_MAX)
}

fn references(value: &HeaderValue<'_>) -> Vec<String> {
    match value {
        HeaderValue::Text(text) => id(text).into_iter().collect(),
        HeaderValue::TextList(texts) => texts.iter().filter_map(|text| id(text)).collect(),
        _ => Vec::new(),
    }
}

pub fn outline(raw: &[u8]) -> Outline {
    let message = parse(raw);
    let text = shorten(&body_text(&message), WORDS_MAX);
    let mut recipients = people(message.to());
    recipients.extend(people(message.cc()));
    Outline {
        message_id: message.message_id().and_then(id).unwrap_or_default(),
        from: sender(&message),
        recipients,
        subject: tidy(message.subject().unwrap_or_default()),
        sent_at: message.date().map(|date| date.to_timestamp() * 1000),
        snippet: shorten(&tidy(&shorten(&text, SNIPPET_MAX * 8)), SNIPPET_MAX),
        files: !files(&message).is_empty(),
        words: text,
    }
}

fn content_id(part: &mail_parser::MessagePart<'_>) -> Option<String> {
    part.content_id().and_then(id)
}

fn mime(part: &mail_parser::MessagePart<'_>) -> String {
    part.content_type()
        .and_then(|kind| {
            let kind = format!("{}/{}", kind.ctype(), kind.subtype()?).to_lowercase();
            kind.bytes()
                .all(|byte| byte.is_ascii_graphic())
                .then_some(kind)
        })
        .unwrap_or_else(|| "application/octet-stream".into())
}

/// A name that is safe to save under, whatever the sender wrote.
fn file_name(name: &str) -> String {
    let name: String = tidy(name)
        .chars()
        .map(|character| match character {
            '/' | '\\' | ':' | '*' | '?' | '"' | '<' | '>' | '|' => '_',
            // These turn the direction of the text, which can make "exe" look like "txt".
            '\u{200e}' | '\u{200f}' | '\u{202a}'..='\u{202e}' | '\u{2066}'..='\u{2069}' => '_',
            other => other,
        })
        .collect();
    shorten(name.trim_start_matches('.').trim(), 200)
}

/// The files of a message, without the pictures its own text shows.
fn files(message: &Message<'_>) -> Vec<File> {
    let shown: String = (0..message.html_body_count())
        .filter_map(|index| message.body_html(index))
        .collect();
    (0..)
        .zip(message.attachments())
        .filter(|(_, part)| {
            !content_id(part).is_some_and(|id| shown.contains(&format!("cid:{id}")))
        })
        .map(|(index, part)| {
            let name = file_name(part.attachment_name().unwrap_or_default());
            File {
                index,
                name: if name.is_empty() { "file".into() } else { name },
                mime: mime(part),
                size: part.contents().len(),
            }
        })
        .collect()
}

/// The bytes of one file.
pub fn file(raw: &[u8], index: u32) -> Option<(File, Vec<u8>)> {
    let message = parse(raw);
    let file = files(&message)
        .into_iter()
        .find(|file| file.index == index)?;
    let content = message.attachment(index)?.contents().to_vec();
    Some((file, content))
}

/// The files of a message, to send along with a forwarded copy.
pub fn all_files(raw: &[u8]) -> Vec<(File, Vec<u8>)> {
    let message = parse(raw);
    files(&message)
        .into_iter()
        .filter_map(|file| {
            let content = message.attachment(file.index)?.contents().to_vec();
            Some((file, content))
        })
        .collect()
}

pub fn content(raw: &[u8]) -> Content {
    let message = parse(raw);
    let from = sender(&message);
    let html = has_html(&message).then(|| {
        let parts: Vec<_> = (0..message.html_body_count())
            .filter_map(|index| message.body_html(index))
            .collect();
        clean(&shorten(&parts.join("\n"), TEXT_MAX), pictures(&message))
    });
    let (html, web_pictures) = html.map_or((None, false), |(html, web)| (Some(html), web));
    Content {
        to: people(message.to()),
        cc: people(message.cc()),
        reply_to: people(message.reply_to())
            .into_iter()
            .filter(|person| !person.address.eq_ignore_ascii_case(&from.address))
            .collect(),
        text: body_text(&message),
        html,
        web_pictures,
        files: files(&message),
    }
}

/// Whether the sender wrote HTML. The parser also makes some from plain text.
fn has_html(message: &Message<'_>) -> bool {
    message.html_bodies().any(|part| part.is_text_html())
}

fn pictures(message: &Message<'_>) -> HashMap<String, String> {
    let mut left = PICTURES_MAX;
    message
        .attachments()
        .filter_map(|part| {
            let kind = mime(part);
            let size = part.contents().len();
            // SVG is a document of its own rather than a picture.
            if !kind.starts_with("image/") || kind.starts_with("image/svg") || size > left {
                return None;
            }
            left -= size;
            let data = BASE64.encode(part.contents());
            Some((content_id(part)?, format!("data:{kind};base64,{data}")))
        })
        .collect()
}

/// Leaves only what gives a message its look. The page that shows it runs no scripts either.
fn clean(html: &str, pictures: HashMap<String, String>) -> (String, bool) {
    let web_pictures = Arc::new(AtomicBool::new(false));
    let found = web_pictures.clone();
    let html = Builder::default()
        .add_tags(["font", "center", "big"])
        .add_generic_attributes([
            "style",
            "align",
            "valign",
            "bgcolor",
            "color",
            "face",
            "size",
            "width",
            "height",
            "border",
            "cellpadding",
            "cellspacing",
            "dir",
        ])
        .url_schemes(["http", "https", "mailto", "tel", "cid"].into())
        .url_relative(UrlRelative::Deny)
        .link_rel(Some("noopener noreferrer"))
        .set_tag_attribute_value("a", "target", "_blank")
        .attribute_filter(move |element, attribute, value| {
            let cid = value.strip_prefix("cid:");
            let on_the_web = match attribute {
                "src" => cid.is_none(),
                "style" => value.to_lowercase().contains("url("),
                _ => false,
            };
            if on_the_web {
                found.store(true, Ordering::Relaxed);
            }
            match cid {
                None => Some(value.into()),
                Some(id) if element == "img" && attribute == "src" => {
                    pictures.get(id).map(|data| data.clone().into())
                }
                Some(_) => None,
            }
        })
        .clean(html)
        .to_string();
    (html, web_pictures.load(Ordering::Relaxed))
}

fn written(date: &DateTime) -> String {
    const MONTHS: [&str; 12] = [
        "Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
    ];
    let month = MONTHS
        .get(usize::from(date.month).wrapping_sub(1))
        .unwrap_or(&"");
    // The sender's clock, so the reader needs the zone to make sense of it.
    let zone = match (date.tz_hour, date.tz_minute) {
        (0, 0) => String::new(),
        (hour, minute) => {
            let sign = if date.tz_before_gmt { '-' } else { '+' };
            let minutes = if minute == 0 {
                String::new()
            } else {
                format!(":{minute:02}")
            };
            format!("{sign}{hour}{minutes}")
        }
    };
    format!(
        "{} {month} {} at {:02}:{:02} UTC{zone}",
        date.day, date.year, date.hour, date.minute
    )
}

pub fn source(raw: &[u8]) -> Source {
    let message = parse(raw);
    let message_id = message.message_id().and_then(id).unwrap_or_default();
    let mut references = references(message.references());
    if references.is_empty() {
        references = self::references(message.in_reply_to());
    }
    if !message_id.is_empty() {
        references.retain(|reference| *reference != message_id);
        references.push(message_id.clone());
    }
    // The first one names the conversation. Of the rest the newest matter most.
    if references.len() > 20 {
        references.drain(1..references.len() - 19);
    }
    Source {
        message_id,
        references,
        from: sender(&message),
        reply_to: people(message.reply_to()),
        to: people(message.to()),
        cc: people(message.cc()),
        subject: tidy(message.subject().unwrap_or_default()),
        date: message.date().map(written).unwrap_or_default(),
        text: body_text(&message),
    }
}
