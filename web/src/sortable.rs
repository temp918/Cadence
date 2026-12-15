//! Drag-to-reorder for lists and grids. The dragged element itself moves through the
//! list as you drag (no floating copy), then on_drop gets the new order of ids.

use crate::dom::{self, Interval, Scope};
use std::cell::RefCell;
use std::rc::Rc;
use wasm_bindgen::JsCast;
use web_sys::Element;

/// list_el: the container whose direct children are the items; item: selector for the items;
/// handle: selector for the drag handle inside an item; id_of: item element -> id;
/// on_drop: (ids in new order), only called when the order changed.
pub fn make_sortable(scope: &Scope, list_el: Option<Element>, item: &str, handle: &str, id_of: Rc<dyn Fn(&Element) -> String>, on_drop: Rc<dyn Fn(Vec<String>)>) {
    let Some(list_el) = list_el else { return };
    let item = item.to_string();
    let handle = handle.to_string();
    let le = list_el.clone();
    let items = {
        let (le, item) = (list_el.clone(), item.clone());
        Rc::new(move || dom::qa(&le, &format!(":scope > {item}")))
    };
    scope.on(&list_el, "pointerdown", move |e| {
        let Some(pe) = e.dyn_ref::<web_sys::PointerEvent>() else { return };
        let Some(h) = dom::closest(&e, &handle) else { return };
        if pe.button() != 0 || !le.contains(Some(&h)) {
            return;
        }
        let Some(el) = dom::el_closest(&h, &item) else { return };
        if el.parent_element().as_ref() != Some(&le) {
            return;
        }
        e.prevent_default();
        let _ = h.set_pointer_capture(pe.pointer_id());
        let before: Vec<String> = items().iter().map(|x| id_of(x)).collect();
        let scroller = dom::el_closest(&le, ".view").or_else(|| dom::doc().scrolling_element()).unwrap();
        struct St {
            started: bool,
            skip: Option<Element>,
            last_y: f64,
            timer: Option<Interval>,
            ls: Vec<dom::Listener>,
        }
        let st = Rc::new(RefCell::new(St { started: false, skip: None, last_y: pe.client_y() as f64, timer: None, ls: vec![] }));
        let (x0, y0) = (pe.client_x() as f64, pe.client_y() as f64);
        let hit = {
            let (items, el) = (items.clone(), el.clone());
            move |x: f64, y: f64| {
                items().into_iter().find(|c| {
                    if *c == el {
                        return false;
                    }
                    let b = dom::rect(c);
                    x >= b.left() && x <= b.right() && y >= b.top() && y <= b.bottom()
                })
            }
        };
        let reorder_at = {
            let (items, el, le, st) = (items.clone(), el.clone(), le.clone(), st.clone());
            Rc::new(move |x: f64, y: f64| {
                let Some(over) = hit(x, y) else {
                    st.borrow_mut().skip = None;
                    return;
                };
                if st.borrow().skip.as_ref() == Some(&over) {
                    return;
                }
                let list = items();
                let from = list.iter().position(|c| *c == el).unwrap_or(0);
                let to = list.iter().position(|c| *c == over).unwrap_or(0);
                let refn = if from < to { over.next_sibling() } else { Some(over.clone().into()) };
                let _ = le.insert_before(&el, refn.as_ref());
                st.borrow_mut().skip = Some(over);
            })
        };
        let mv = {
            let (st, el, le, scroller, reorder_at) = (st.clone(), el.clone(), le.clone(), scroller.clone(), reorder_at.clone());
            move |ev: web_sys::Event| {
                let Some(m) = ev.dyn_ref::<web_sys::MouseEvent>() else { return };
                let (cx, cy) = (m.client_x() as f64, m.client_y() as f64);
                if !st.borrow().started {
                    if (cx - x0).hypot(cy - y0) < 4.0 {
                        return;
                    }
                    st.borrow_mut().started = true;
                    dom::add_class(&el, "sorting-item");
                    dom::add_class(&le, "sorting");
                    dom::add_class(&dom::body(), "is-sorting");
                }
                st.borrow_mut().last_y = cy;
                reorder_at(cx, cy);
                // Scroll the page when dragging near its top or bottom edge.
                st.borrow_mut().timer = None;
                let r = dom::rect(&scroller);
                let edge = 48.0;
                let dir = if cy < r.top() + edge {
                    -1.0
                } else if cy > r.bottom() - edge {
                    1.0
                } else {
                    0.0
                };
                if dir != 0.0 {
                    let (sc, st2, ra) = (scroller.clone(), st.clone(), reorder_at.clone());
                    let t = dom::interval(16.0, move || {
                        dom::set_scroll_top(&sc, dom::scroll_top(&sc) + dir * 14.0);
                        let ly = st2.borrow().last_y;
                        ra(cx, ly);
                    });
                    st.borrow_mut().timer = Some(t);
                }
            }
        };
        let end = {
            let (st, el, le, items, id_of, on_drop, before) = (st.clone(), el.clone(), le.clone(), items.clone(), id_of.clone(), on_drop.clone(), before.clone());
            move |_ev: web_sys::Event| {
                let (started, ls) = {
                    let mut s = st.borrow_mut();
                    s.timer = None;
                    (s.started, std::mem::take(&mut s.ls))
                };
                dom::later(0.0, move || drop(ls));
                dom::remove_class(&el, "sorting-item");
                dom::remove_class(&le, "sorting");
                dom::remove_class(&dom::body(), "is-sorting");
                if !started || !el.is_connected() {
                    return;
                }
                let ids: Vec<String> = items().iter().map(|x| id_of(x)).collect();
                if ids != before {
                    on_drop(ids);
                }
            }
        };
        let end = Rc::new(end);
        let w = dom::win();
        let (e1, e2) = (end.clone(), end.clone());
        let ls = vec![
            dom::listen(&w, "pointermove", false, mv),
            dom::listen(&w, "pointerup", false, move |e| e1(e)),
            dom::listen(&w, "pointercancel", false, move |e| e2(e)),
        ];
        st.borrow_mut().ls = ls;
    });
}
