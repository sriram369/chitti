//! Lets the threads answer requests and say that something changed, one whole line at a time.

use std::io::Write;
use std::sync::{Arc, Mutex, PoisonError};

use serde_json::{Value, json};

use crate::error::Result;
use crate::protocol;

#[derive(Clone)]
pub struct Output(Arc<Mutex<Box<dyn Write + Send>>>);

impl Output {
    pub fn new(output: impl Write + Send + 'static) -> Self {
        Self(Arc::new(Mutex::new(Box::new(output))))
    }

    pub fn send(&self, value: &Value) {
        let mut output = self.0.lock().unwrap_or_else(PoisonError::into_inner);
        // When the server is gone, stdin ends too, and that stops the program.
        let _ = protocol::send(&mut *output, value);
    }

    /// Whoever shows email reads it again.
    pub fn changed(&self) {
        self.send(&json!({ "event": { "kind": "changed" } }));
    }

    /// Something the person should hear about right now.
    pub fn notice(&self, message: &str) {
        self.send(&json!({ "event": { "kind": "notice", "message": message } }));
    }

    pub fn reply(&self, id: String, method: String) -> Reply {
        Reply {
            output: self.clone(),
            id,
            method,
        }
    }
}

/// Answers one request, from whichever thread gets there.
pub struct Reply {
    output: Output,
    id: String,
    method: String,
}

impl Reply {
    pub fn answer(self, outcome: Result<Value>) {
        self.output
            .send(&protocol::answer(&self.id, &self.method, outcome));
    }
}
