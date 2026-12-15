//! The pages. Each one renders into the main view element; listeners it adds live until its next render.

pub mod calendar;
pub mod cards;
pub mod cardsearch;
pub mod geo;
pub mod goals;
pub mod quotes;
pub mod routine;
pub mod settings;
pub mod timers;
pub mod today;
pub mod todo;
pub mod trackers;
pub mod streak;
pub mod trackstats;
pub mod write;
pub mod guide;

use crate::dom::Scope;
use std::cell::RefCell;

thread_local! {
    static SCOPE: RefCell<Scope> = RefCell::new(Scope::new());
}

/// Listeners for the page being drawn now: the previous render's are removed.
pub fn fresh_scope() -> Scope {
    SCOPE.with(|s| {
        let old = std::mem::replace(&mut *s.borrow_mut(), Scope::new());
        old.clear();
        s.borrow().clone()
    })
}
/// Listeners added to the current page render.
pub fn scope() -> Scope {
    SCOPE.with(|s| s.borrow().clone())
}

/// Go to a page (`#name`).
pub fn go(hash: &str) {
    let _ = crate::dom::win().location().set_hash(hash);
}
