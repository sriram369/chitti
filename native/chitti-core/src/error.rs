use std::fmt;

/// What went wrong, in a form the server can map without reading the message.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Code {
    Invalid,
    NotFound,
    Conflict,
    /// A mail server knows the account and did not accept its password.
    Refused,
    /// A mail server did not answer, so the same request may work later.
    Unreachable,
    Internal,
}

impl Code {
    pub fn as_str(self) -> &'static str {
        match self {
            Code::Invalid => "invalid",
            Code::NotFound => "not_found",
            Code::Conflict => "conflict",
            Code::Refused => "refused",
            Code::Unreachable => "unreachable",
            Code::Internal => "internal",
        }
    }
}

/// `message` is shown to the person, so it never carries paths or SQL. `detail` goes to the log.
#[derive(Debug)]
pub struct Error {
    pub code: Code,
    pub message: String,
    pub detail: Option<String>,
}

pub type Result<T> = std::result::Result<T, Error>;

impl Error {
    pub fn invalid(message: impl Into<String>) -> Self {
        Self {
            code: Code::Invalid,
            message: message.into(),
            detail: None,
        }
    }

    pub fn not_found(message: impl Into<String>) -> Self {
        Self {
            code: Code::NotFound,
            message: message.into(),
            detail: None,
        }
    }

    pub fn conflict(message: impl Into<String>) -> Self {
        Self {
            code: Code::Conflict,
            message: message.into(),
            detail: None,
        }
    }

    pub fn internal(message: impl Into<String>, detail: impl fmt::Display) -> Self {
        Self {
            code: Code::Internal,
            message: message.into(),
            detail: Some(detail.to_string()),
        }
    }
}

impl From<rusqlite::Error> for Error {
    fn from(cause: rusqlite::Error) -> Self {
        Error::internal("The Chitti database could not be used.", cause)
    }
}
