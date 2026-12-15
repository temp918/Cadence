//! Goals: write down what you're working toward, why, by when, and how you'll know you got there.

use crate::colorpicker::{read_swatch, swatches};
use crate::dom::{self, field, field_val, qa, qi};
use crate::goals::{active_goals, achieved_goals, add_step, fmt_num, goal_date_label, goal_progress, reorder_goals, reorder_steps, set_achieved, set_step_done};
use crate::images::{bind_image_fields, image_field, images_busy, images_html, read_images};
use crate::js::{self, num, Dt};
use crate::jv::{find, js_str, n, s, truthy, JMut, J};
use crate::sortable::make_sortable;
use crate::store::{self, new_id, UNDO};
use crate::todo::{add_task, short_date};
use crate::ui::{self, confirm_delete, item, open_modal, pop_menu, toast, toast_undo, Action, MenuItem, Modal, ModalOpts};
use crate::util::{add_months, color_var, date_key, esc, icon, ink_on, parse_key};
use serde_json::{json, Value};
use std::cell::RefCell;
use std::rc::Rc;
use web_sys::Element;

thread_local! {
    pub static TAB: RefCell<String> = RefCell::new("active".into());
    static ROOT: RefCell<Option<Element>> = const { RefCell::new(None) };
}

fn today_key() -> String {
    date_key(&Dt::now())
}
fn find_goal(id: &str) -> Option<Value> {
    find(store::data().arr("goals"), id).cloned()
}
fn tab() -> String {
    TAB.with(|t| t.borrow().clone())
}

// ---------------------------------------------------------------- cards
fn steps_html(g: &Value) -> String {
    let today = today_key();
    let d = store::data();
    let on_today: std::collections::HashSet<String> =
        d.arr("tasks").iter().filter(|t| t.s("goalId") == g.s("id") && !t.b("done") && t.s("date") <= today.as_str()).map(|t| js_str(t.g("stepId"))).collect();
    let achieved = g.s("status") == "achieved";
    format!(
        "\n    <ul class=\"step-list\">{}\n    </ul>\n    {}",
        g.arr("steps")
            .iter()
            .map(|st| {
                let done = st.b("done");
                let on = on_today.contains(st.s("id"));
                let label = if done { "Mark not done" } else { "Mark done" };
                format!(
                    "\n      <li class=\"step {}\" data-step=\"{}\">\n        {}\n        <button class=\"todo-check sm\" data-step-check aria-label=\"{label}\" title=\"{label}\">{}</button>\n        <span class=\"step-title\">{}</span>\n        {}\n        {}\n        <button class=\"icon-btn sm step-act\" data-step-del title=\"Remove step\" aria-label=\"Remove step\">{}</button>\n      </li>",
                    if done { "done" } else { "" },
                    st.s("id"),
                    if achieved { String::new() } else { format!(r#"<span class="grip step-grip" data-step-grip title="Drag to reorder" aria-hidden="true">{}</span>"#, icon("grip", 14)) },
                    icon("check", 12),
                    esc(&js_str(st.g("title"))),
                    if !done && on { r#"<span class="step-tag">On today’s to-do</span>"# } else { "" },
                    if done || on { String::new() } else { format!(r#"<button class="icon-btn sm step-act" data-step-today title="Add to today’s to-do" aria-label="Add to today’s to-do">{}</button>"#, icon("todo", 15)) },
                    icon("close", 14)
                )
            })
            .collect::<String>(),
        if achieved {
            String::new()
        } else {
            format!(
                "<form class=\"step-add\" data-step-add=\"{id}\">\n      <span class=\"todo-add-icon\">{}</span>\n      <input type=\"text\" maxlength=\"120\" data-keep=\"step-add-{id}\" placeholder=\"Add a step…\" aria-label=\"New step\">\n    </form>",
                icon("plus", 15),
                id = g.s("id")
            )
        }
    )
}

fn number_html(g: &Value) -> String {
    if g.s("status") == "achieved" {
        return String::new();
    }
    format!(
        "<div class=\"goal-num-row\">\n    <button class=\"btn sm\" data-num=\"-1\" aria-label=\"Minus one\">−</button>\n    <button class=\"goal-num\" data-num-set title=\"Set the current value\">{}</button>\n    <button class=\"btn sm\" data-num=\"1\" aria-label=\"Plus one\">+</button>\n    {}\n  </div>",
        esc(&fmt_num(g.g("current"))),
        if truthy(g.g("unit")) { format!(r#"<span class="muted">{}</span>"#, esc(&js_str(g.g("unit")))) } else { String::new() }
    )
}

fn goal_card(g: &Value) -> String {
    let p = goal_progress(g);
    let dl = goal_date_label(g, &today_key());
    let achieved = g.s("status") == "achieved";
    let pct = num(js::round(p.pct * 100.0));
    let title = esc(&js_str(g.g("title")));
    let due = truthy(g.g("due"));
    let measure = g.s("measure");
    format!(
        "<article class=\"card goal-card {}\" data-goal=\"{}\" style=\"--gc:{}; --gc-ink:{}\">\n    <div class=\"goal-head\">\n      {}\n      <h3 class=\"goal-title\">{title}</h3>\n      <button class=\"icon-btn sm\" data-goal-menu aria-label=\"Goal options\" title=\"Goal options\">{}</button>\n    </div>\n    {}\n    {}\n    <div class=\"goal-meta\">\n      {}\n      {}\n      {}\n    </div>\n    {}\n    {}\n    {}\n    {}\n  </article>",
        if achieved { "achieved" } else { "" },
        g.s("id"),
        color_var(g.g("color")),
        ink_on(g.g("color")),
        if achieved { String::new() } else { format!(r#"<button class="grip goal-grip" data-goal-grip title="Drag to move" aria-label="Drag to move “{title}”">{}</button>"#, icon("grip", 16)) },
        icon("more", 16),
        if truthy(g.g("why")) { format!(r#"<p class="goal-why">{}</p>"#, esc(&js_str(g.g("why")))) } else { String::new() },
        images_html(g.g("images"), "goal-imgs", true, false),
        if achieved { format!(r#"<span class="goal-badge">{}Achieved {}</span>"#, icon("check", 13), esc(&short_date(&date_key(&Dt::from_ms(g.f("achievedAt")))))) } else { String::new() },
        if !achieved && due {
            let (text, late) = dl.unwrap_or_default();
            format!(r#"<span class="{}">By {} · {}</span>"#, if late { "late" } else { "" }, esc(&short_date(g.s("due"))), esc(&text))
        } else {
            String::new()
        },
        if !achieved && !due { "<span>No target date</span>" } else { "" },
        if measure == "none" {
            String::new()
        } else {
            format!(
                "\n      <div class=\"goal-progress\">\n        <div class=\"goal-bar\" role=\"progressbar\" aria-valuemin=\"0\" aria-valuemax=\"100\" aria-valuenow=\"{pct}\"><div style=\"width:{pct}%\"></div></div>\n        <div class=\"goal-prog-label\"><span>{}</span><b>{pct}%</b></div>\n      </div>",
                esc(&p.label)
            )
        },
        if measure == "steps" { steps_html(g) } else { String::new() },
        if measure == "number" { number_html(g) } else { String::new() },
        if !achieved && (p.complete || measure == "none") {
            format!(
                "\n      <div class=\"goal-finish {}\">\n        {}\n        <button class=\"btn sm {}\" data-achieve>Mark achieved</button>\n      </div>",
                if p.complete { "ready" } else { "" },
                if p.complete { format!("<span>{}You hit your target.</span>", icon("check", 15)) } else { "<span>Done with this one?</span>".into() },
                if p.complete { "primary" } else { "" }
            )
        } else {
            String::new()
        }
    )
}

fn empty_html(tab: &str) -> String {
    if tab == "achieved" {
        return format!(r#"<div class="card empty-state goals-empty"><div class="empty-icon">{}</div><p class="muted">Goals you achieve are kept here.</p></div>"#, icon("goal", 24));
    }
    format!(
        "<div class=\"card empty-state goals-empty\">\n    <div class=\"empty-icon\">{}</div>\n    <h3>What are you working toward?</h3>\n    <p class=\"muted\">Clear goals are specific, have a date, and can be measured. Break them into small steps you can put on your to-do list.</p>\n    <button class=\"btn primary\" data-new-goal>{}New goal</button>\n  </div>",
        icon("goal", 24),
        icon("plus", 16)
    )
}

fn rerender() {
    if let Some(r) = ROOT.with(|r| r.borrow().clone()) {
        render(&r);
    }
}

// ---------------------------------------------------------------- page
pub fn render(container: &Element) {
    let sc = super::fresh_scope();
    ROOT.with(|r| *r.borrow_mut() = Some(container.clone()));
    let tab = tab();
    let act = active_goals();
    let mut ach = achieved_goals();
    ach.sort_by(|a, b| (b.f("achievedAt") - a.f("achievedAt")).partial_cmp(&0.0).unwrap_or(std::cmp::Ordering::Equal));
    // Active goals stay in the order you arrange them.
    let list = if tab == "achieved" { &ach } else { &act };
    container.set_inner_html(&format!(
        "\n    <div class=\"page goals-page\">\n      <header class=\"toolbar\">\n        <div class=\"tb-left\"><div><h1>Goals</h1><p class=\"sub\">What you’re working toward, why it matters, and how you’ll know you got there.</p></div></div>\n        <div class=\"tb-right\">\n          <div class=\"seg\" role=\"tablist\">\n            <button data-tab=\"active\" class=\"{}\">Active{}</button>\n            <button data-tab=\"achieved\" class=\"{}\">Achieved{}</button>\n          </div>\n          <button class=\"btn primary\" data-new-goal>{}New goal</button>\n        </div>\n      </header>\n      {}\n    </div>",
        if tab == "active" { "on" } else { "" },
        if act.is_empty() { String::new() } else { format!(" · {}", act.len()) },
        if tab == "achieved" { "on" } else { "" },
        if ach.is_empty() { String::new() } else { format!(" · {}", ach.len()) },
        icon("plus", 16),
        if list.is_empty() { empty_html(&tab) } else { format!(r#"<div class="goal-grid">{}</div>"#, list.iter().map(goal_card).collect::<String>()) }
    ));

    if tab == "active" {
        make_sortable(&sc, qi(container, ".goal-grid"), ".goal-card", "[data-goal-grip]", Rc::new(|el| dom::data_s(el, "goal")), Rc::new(|ids| store::commit(move |d| reorder_goals(d, &ids))));
        for ul in qa(container, ".goal-card .step-list") {
            let gid = dom::el_closest(&ul, "[data-goal]").map(|g| dom::data_s(&g, "goal")).unwrap_or_default();
            make_sortable(
                &sc,
                Some(ul),
                ".step",
                "[data-step-grip]",
                Rc::new(|el| dom::data_s(el, "step")),
                Rc::new(move |ids| {
                    let gid = gid.clone();
                    store::commit(move |d| reorder_steps(d, &gid, &ids))
                }),
            );
        }
    }

    for f in qa(container, "[data-step-add]") {
        let f2 = f.clone();
        sc.on(&f, "submit", move |_| {
            let Some(input) = qi(&f2, "input") else { return };
            let title = dom::val(&input).trim().to_string();
            if title.is_empty() {
                return;
            }
            dom::set_val(&input, "");
            let id = dom::data_s(&f2, "step-add");
            let i2 = id.clone();
            store::commit(move |d| add_step(d, &i2, &title));
            if let Some(i) = dom::q(&format!("[data-step-add=\"{id}\"] input")) {
                dom::focus(&i);
            }
        });
    }

    if let Some(page) = qi(container, ".page") {
        sc.on(&page, "click", |e| {
            if dom::closest(&e, "[data-new-goal]").is_some() {
                open_goal_editor(None);
                return;
            }
            if let Some(tb) = dom::closest(&e, "[data-tab]") {
                TAB.with(|t| *t.borrow_mut() = dom::data_s(&tb, "tab"));
                rerender();
                return;
            }
            let Some(card) = dom::closest(&e, "[data-goal]") else { return };
            let id = dom::data_s(&card, "goal");
            let Some(g) = find_goal(&id) else { return };
            if let Some(step) = dom::closest(&e, "[data-step]") {
                let sid = dom::data_s(&step, "step");
                let Some(st) = find(g.arr("steps"), &sid).cloned() else { return };
                if dom::closest(&e, "[data-step-check]").is_some() {
                    let on = !st.b("done");
                    store::commit(move |d| set_step_done(d, &id, &sid, on));
                    return;
                }
                if dom::closest(&e, "[data-step-today]").is_some() {
                    let title = js_str(st.g("title"));
                    store::commit(move |d| {
                        add_task(d, &title, &today_key(), Value::Null);
                        if let Some(t) = d.arr_mut("tasks").last_mut() {
                            t.set("goalId", s(&id));
                            t.set("stepId", s(&sid));
                        }
                    });
                    toast("Added to today’s to-do");
                    return;
                }
                if dom::closest(&e, "[data-step-del]").is_some() {
                    store::commit_with(UNDO, move |d| {
                        if let Some(gg) = d.find_mut("goals", &id) {
                            gg.arr_mut("steps").retain(|x| x.s("id") != sid);
                        }
                    });
                    toast_undo("Step removed");
                }
                return;
            }
            if let Some(nb) = dom::closest(&e, "[data-num]") {
                let delta = js::plus(&dom::data_s(&nb, "num"));
                store::commit(move |d| {
                    if let Some(gg) = d.find_mut("goals", &id) {
                        let cur = gg.f("current");
                        gg.set("current", n(js::round((cur + delta) * 100.0) / 100.0));
                    }
                });
                return;
            }
            if dom::closest(&e, "[data-num-set]").is_some() {
                set_number(&g);
                return;
            }
            if dom::closest(&e, "[data-achieve]").is_some() {
                achieve(&g);
                return;
            }
            if let Some(mb) = dom::closest(&e, "[data-goal-menu]") {
                let order: Vec<String> = active_goals().iter().map(|x| x.s("id").to_string()).collect();
                let at = order.iter().position(|x| *x == id);
                let move_to = {
                    let (order, id) = (order.clone(), id.clone());
                    Rc::new(move |to: usize| {
                        let mut o = order.clone();
                        if let Some(at) = o.iter().position(|x| *x == id) {
                            o.remove(at);
                        }
                        o.insert(to.min(o.len()), id.clone());
                        store::commit(move |d| reorder_goals(d, &o));
                    })
                };
                let mut items = vec![];
                if g.s("status") != "achieved" && order.len() >= 2 {
                    // indexOf can be -1 (not active): JS treats at > 0 false, at < len-1 true.
                    let at_i = at.map(|a| a as i64).unwrap_or(-1);
                    if at_i > 0 {
                        let (m1, m2) = (move_to.clone(), move_to.clone());
                        items.push(item("Move to top", "up", move || m1(0)));
                        items.push(item("Move up", "up", move || m2((at_i - 1) as usize)));
                    }
                    if at_i < order.len() as i64 - 1 {
                        let (m1, m2) = (move_to.clone(), move_to.clone());
                        let last = order.len() - 1;
                        items.push(item("Move down", "down", move || m1((at_i + 1) as usize)));
                        items.push(item("Move to bottom", "down", move || m2(last)));
                    }
                    items.push(MenuItem::Sep);
                }
                let i1 = id.clone();
                items.push(item("Edit goal", "edit", move || {
                    open_goal_editor(Some(i1.clone()));
                }));
                if g.s("status") == "achieved" {
                    let i2 = id.clone();
                    items.push(item("Move back to active", "restart", move || {
                        let i2 = i2.clone();
                        store::commit(move |d| set_achieved(d, &i2, false));
                    }));
                } else {
                    let g2 = g.clone();
                    items.push(item("Mark achieved", "check", move || achieve(&g2)));
                }
                items.push(MenuItem::Sep);
                let i3 = id.clone();
                items.push(ui::danger("Delete goal", "trash", move || delete_goal(i3.clone())));
                pop_menu(&mb, items);
            }
        });
    }
}

fn achieve(g: &Value) {
    let id = g.s("id").to_string();
    store::commit_with(UNDO, move |d| set_achieved(d, &id, true));
    toast_undo(&format!("Goal achieved: {} 🎉", js_str(g.g("title"))));
}

fn delete_goal(id: String) {
    wasm_bindgen_futures::spawn_local(async move {
        let Some(g) = find_goal(&id) else { return };
        if !confirm_delete(&format!("Delete “{}”?", js_str(g.g("title"))), "The goal and its steps will be removed. To-dos you made from its steps stay on your list.").await {
            return;
        }
        store::commit_with(UNDO, move |d| {
            d.arr_mut("goals").retain(|x| x.s("id") != id);
            for t in d.arr_mut("tasks") {
                if t.s("goalId") == id {
                    t.del("goalId");
                    t.del("stepId");
                }
            }
        });
        toast_undo("Goal deleted");
    });
}

fn set_number(g: &Value) {
    let unit = if truthy(g.g("unit")) { Some(esc(&js_str(g.g("unit")))) } else { None };
    let body = format!(
        "<form class=\"form\">\n      <label class=\"field\"><span>Current value{}</span><input type=\"number\" name=\"current\" step=\"any\" value=\"{}\" autofocus></label>\n      <div class=\"hint\">Started at {} · target {}{}</div>\n      <div class=\"form-error\" data-err></div></form>",
        unit.as_ref().map(|u| format!(" ({u})")).unwrap_or_default(),
        js_str(g.g("current")),
        esc(&fmt_num(g.g("start"))),
        esc(&fmt_num(g.g("target"))),
        unit.as_ref().map(|u| format!(" {u}")).unwrap_or_default()
    );
    let id = g.s("id").to_string();
    open_modal(
        ModalOpts {
            title: format!("Update “{}”", js_str(g.g("title"))),
            width: 380,
            body,
            actions: vec![
                Action::new("Cancel", "ghost"),
                Action::new("Save", "primary").click(move |m| {
                    let el = m.el();
                    let v = js::parse_float(&field_val(&el, "current"));
                    if !v.is_finite() {
                        if let Some(e) = qi(&el, "[data-err]") {
                            dom::text(&e, "Enter a number.");
                        }
                        return true;
                    }
                    let id = id.clone();
                    store::commit(move |d| {
                        if let Some(x) = d.find_mut("goals", &id) {
                            x.set("current", n(v));
                        }
                    });
                    m.close_null();
                    true
                }),
            ],
            ..Default::default()
        },
        |_, _| {},
    );
}

// ---------------------------------------------------------------- editor
const DATE_CHIPS: [(&str, &str); 6] = [("1m", "1 month"), ("3m", "3 months"), ("6m", "6 months"), ("eoy", "End of year"), ("1y", "1 year"), ("none", "No date")];
fn chip_date(c: &str) -> String {
    let t = parse_key(&today_key());
    match c {
        "none" => String::new(),
        "eoy" => date_key(&Dt::ymd(t.y(), 11.0, 31.0)),
        "1y" => date_key(&add_months(&t, 12.0)),
        _ => date_key(&add_months(&t, js::parse_int(c))),
    }
}

pub fn open_goal_editor(id: Option<String>) -> Modal {
    let g = id.as_deref().and_then(find_goal);
    let gv = g.clone().unwrap_or(Value::Null);
    let d = store::data();
    let used: Vec<&Value> = d.arr("goals").iter().map(|x| x.g("color")).collect();
    let measure = Rc::new(RefCell::new(if gv.g("measure").is_null() { "steps".to_string() } else { js_str(gv.g("measure")) }));
    let color = if gv.g("color").is_null() {
        (0..8).find(|i| !used.iter().any(|u| u.as_f64() == Some(*i as f64))).map(|i| json!(i)).unwrap_or(json!(0))
    } else {
        gv.g("color").clone()
    };
    let opt = |k: &str| if truthy(gv.g(k)) { js_str(gv.g(k)) } else { String::new() };
    let or = |k: &str, dflt: &str| if gv.g(k).is_null() { dflt.to_string() } else { js_str(gv.g(k)) };
    let body = format!(
        "<form class=\"form goal-form\">\n    <label class=\"field\"><span>Goal</span><input type=\"text\" name=\"title\" maxlength=\"100\" placeholder=\"e.g. Run a 10K race\" value=\"{}\" autofocus></label>\n    <label class=\"field\"><span>Why it matters <em class=\"opt\">optional</em></span><textarea name=\"why\" rows=\"2\" maxlength=\"400\" placeholder=\"What will be different when you get there?\">{}</textarea></label>\n    <div class=\"field\">\n      <span>Target date <em class=\"opt\">optional</em></span>\n      <input type=\"date\" name=\"due\" value=\"{}\">\n      <div class=\"quick-chips\">{}</div>\n    </div>\n    <div class=\"field\">\n      <span>How will you measure it?</span>\n      <div class=\"seg\" data-measure-seg>\n        <button type=\"button\" data-measure=\"steps\">Steps</button>\n        <button type=\"button\" data-measure=\"number\">A number</button>\n        <button type=\"button\" data-measure=\"none\">Done or not</button>\n      </div>\n    </div>\n    <div data-measure-panel=\"steps\">\n      {}\n    </div>\n    <div data-measure-panel=\"number\">\n      <div class=\"field-row three\">\n        <label class=\"field\"><span>Start</span><input type=\"number\" name=\"start\" step=\"any\" value=\"{}\"></label>\n        <label class=\"field\"><span>Target</span><input type=\"number\" name=\"target\" step=\"any\" value=\"{}\" placeholder=\"e.g. 24\"></label>\n        <label class=\"field\"><span>Unit</span><input type=\"text\" name=\"unit\" maxlength=\"20\" value=\"{}\" placeholder=\"e.g. books\"></label>\n      </div>\n      {}\n    </div>\n    <div data-measure-panel=\"none\"><p class=\"hint\">You’ll mark it achieved when it’s done.</p></div>\n    {}\n    <div class=\"field\"><span>Color</span>{}</div>\n    <div class=\"clarity\" data-clarity></div>\n    <div class=\"form-error\" data-err></div>\n  </form>",
        esc(&opt("title")),
        esc(&opt("why")),
        opt("due"),
        DATE_CHIPS.iter().map(|(c, l)| format!(r#"<button type="button" class="chip-btn" data-date-chip="{c}">{l}</button>"#)).collect::<String>(),
        if g.is_some() {
            r#"<p class="hint">Add, check off and remove steps right on the goal card.</p>"#.to_string()
        } else {
            r#"<label class="field"><span>Steps <em class="opt">one per line</em></span><textarea name="steps" rows="4" placeholder="Run 3 times a week&#10;Run 5K without stopping&#10;Sign up for a race"></textarea></label>"#.to_string()
        },
        or("start", "0"),
        or("target", ""),
        esc(&opt("unit")),
        if g.is_some() { format!(r#"<label class="field"><span>Current</span><input type="number" name="current" step="any" value="{}"></label>"#, js_str(gv.g("current"))) } else { String::new() },
        image_field("images", if truthy(gv.g("images")) { gv.g("images") } else { &Value::Null }),
        swatches("color", &color)
    );

    let mut actions = vec![];
    if let Some(g) = &g {
        let gid = g.s("id").to_string();
        actions.push(Action::new("Delete", "danger-ghost").icon("trash").left().click(move |m| {
            m.close_null();
            delete_goal(gid.clone());
            true
        }));
    }
    actions.push(Action::new("Cancel", "ghost"));
    {
        let (g, measure, color) = (g.clone(), measure.clone(), color.clone());
        actions.push(Action::new(if g.is_some() { "Save" } else { "Create goal" }, "primary").click(move |m| !save_goal(m, g.as_ref(), &measure.borrow(), &color)));
    }
    let (g2, m2) = (g.clone(), measure.clone());
    open_modal(ModalOpts { title: if g.is_some() { "Edit goal" } else { "New goal" }.into(), width: 500, body, actions, ..Default::default() }, move |el, m| {
        bind_image_fields(&m.0.scope, el);
        let sync = {
            let (el, measure, g) = (el.clone(), m2.clone(), g2.clone());
            Rc::new(move || {
                let mv = measure.borrow().clone();
                for b in qa(&el, "[data-measure]") {
                    dom::toggle(&b, "on", dom::data_s(&b, "measure") == mv);
                }
                for p in qa(&el, "[data-measure-panel]") {
                    dom::set_hidden(&p, dom::data_s(&p, "measure-panel") != mv);
                }
                let due = field_val(&el, "due");
                for b in qa(&el, "[data-date-chip]") {
                    let c = dom::data_s(&b, "date-chip");
                    dom::toggle(&b, "on", if c == "none" { due.is_empty() } else { chip_date(&c) == due });
                }
                // A gentle nudge toward a clear goal: specific, dated, measurable.
                let title = field_val(&el, "title").trim().to_string();
                let measurable = match mv.as_str() {
                    "number" => !field_val(&el, "target").is_empty(),
                    "steps" => match &g {
                        Some(g) => !g.arr("steps").is_empty(),
                        None => !field_val(&el, "steps").trim().is_empty(),
                    },
                    _ => false,
                };
                let checks = [("Specific", title.encode_utf16().count() >= 4), ("Has a date", !due.is_empty()), ("Measurable", measurable)];
                if let Some(c) = qi(&el, "[data-clarity]") {
                    c.set_inner_html(&format!(
                        r#"<span class="clarity-label">Clear goal</span>{}"#,
                        checks.iter().map(|(l, ok)| format!(r#"<span class="clarity-pill {}">{}{l}</span>"#, if *ok { "ok" } else { "" }, if *ok { icon("check", 12) } else { String::new() })).collect::<String>()
                    ));
                }
            })
        };
        for b in qa(el, "[data-measure]") {
            let (sync, measure, b2) = (sync.clone(), m2.clone(), b.clone());
            m.on(&b, "click", move |_| {
                *measure.borrow_mut() = dom::data_s(&b2, "measure");
                sync();
            });
        }
        for b in qa(el, "[data-date-chip]") {
            let (sync, el2, b2) = (sync.clone(), el.clone(), b.clone());
            m.on(&b, "click", move |_| {
                if let Some(f) = field(&el2, "due") {
                    dom::set_val(&f, &chip_date(&dom::data_s(&b2, "date-chip")));
                }
                sync();
            });
        }
        let s1 = sync.clone();
        m.on(el, "input", move |_| s1());
        let s2 = sync.clone();
        m.on(el, "change", move |_| s2());
        sync();
    })
}

fn save_goal(m: &Modal, g: Option<&Value>, measure: &str, color0: &Value) -> bool {
    let el = m.el();
    let err = |msg: &str| {
        if let Some(e) = qi(&el, "[data-err]") {
            dom::text(&e, msg);
        }
        false
    };
    if images_busy(&el) {
        return err("One moment, the picture is still being added.");
    }
    let images = read_images(&el, "images");
    let color = read_swatch(&el, "color", color0.clone());
    let title = field_val(&el, "title").trim().to_string();
    if title.is_empty() {
        return err("Give your goal a name.");
    }
    let due = field_val(&el, "due");
    let mut fields = crate::obj! {
        "title" => title.clone(),
        "why" => field_val(&el, "why").trim().to_string(),
        "due" => if due.is_empty() { Value::Null } else { s(due) },
        "measure" => measure,
        "color" => color,
        "images" => images,
    };
    if measure == "number" {
        let sv = field_val(&el, "start");
        let start = js::parse_float(if sv.is_empty() { "0" } else { &sv });
        let target = js::parse_float(&field_val(&el, "target"));
        if !target.is_finite() {
            return err("Enter the number you’re aiming for.");
        }
        if !start.is_finite() {
            return err("Enter a starting number.");
        }
        if target == start {
            return err("The target should be different from the start.");
        }
        let current = match field(&el, "current") {
            Some(c) => js::parse_float(&dom::val(&c)),
            None => start,
        };
        fields.set("start", n(start));
        fields.set("target", n(target));
        fields.set("unit", s(field_val(&el, "unit").trim()));
        fields.set("current", n(if current.is_finite() { current } else { start }));
    }
    match g {
        Some(g) => {
            let gid = g.s("id").to_string();
            store::commit(move |d| {
                if let Some(x) = d.find_mut("goals", &gid) {
                    for (k, v) in fields.as_object().unwrap() {
                        x.set(k, v.clone());
                    }
                }
            });
        }
        None => {
            let steps: Vec<Value> = if measure == "steps" {
                field_val(&el, "steps")
                    .split('\n')
                    .map(|x| x.trim())
                    .filter(|x| !x.is_empty())
                    .map(|t| crate::obj! { "id" => new_id(), "title" => js::slice16(t, 120), "done" => false, "doneAt" => Value::Null })
                    .collect()
            } else {
                vec![]
            };
            let mut item = crate::obj! { "id" => new_id(), "start" => 0, "target" => Value::Null, "current" => 0, "unit" => "" };
            for (k, v) in fields.as_object().unwrap() {
                item.set(k, v.clone());
            }
            item.set("steps", Value::Array(steps));
            item.set("status", s("active"));
            item.set("achievedAt", Value::Null);
            item.set("createdAt", n(js::now()));
            store::commit(move |d| d.arr_mut("goals").insert(0, item));
            TAB.with(|t| *t.borrow_mut() = "active".into());
            toast(&format!("Goal added: {title}"));
        }
    }
    m.close_null();
    true
}

pub fn unmount() {
    ROOT.with(|r| *r.borrow_mut() = None);
}
