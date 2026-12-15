// Goals: write down what you're working toward, why, by when, and how you'll know you got there.
import { state, commit, newId, undo } from '../store.js';
import { openModal, toast, popMenu, confirmDialog, swatches } from '../ui.js';
import { readSwatch } from '../colorpicker.js';
import { activeGoals, achievedGoals, goalProgress, goalDateLabel, setStepDone, addStep, setAchieved, fmtNum, reorderGoals, reorderSteps } from '../goals.js';
import { imagesHtml, imageFieldHtml, bindImageFields, readImages, imagesBusy } from '../images.js';
import { makeSortable } from '../sortable.js';
import { addTask } from '../todo.js';
import { shortDate } from '../todo.js';
import { esc, icon, dateKey, parseKey, addMonths, colorVar, inkOn, $, $$ } from '../util.js';

export const goalsView = { tab: 'active' };
let root = null;
const todayKey = () => dateKey(new Date());
const findGoal = (id) => state.data.goals.find((g) => g.id === id);

// ---------------------------------------------------------------- cards
function stepsHtml(g) {
  const todayK = todayKey();
  const onToday = new Set(state.data.tasks.filter((t) => t.goalId === g.id && !t.done && t.date <= todayK).map((t) => t.stepId));
  return `
    <ul class="step-list">${g.steps.map((s) => `
      <li class="step ${s.done ? 'done' : ''}" data-step="${s.id}">
        ${g.status === 'achieved' ? '' : `<span class="grip step-grip" data-step-grip title="Drag to reorder" aria-hidden="true">${icon('grip', 14)}</span>`}
        <button class="todo-check sm" data-step-check aria-label="${s.done ? 'Mark not done' : 'Mark done'}" title="${s.done ? 'Mark not done' : 'Mark done'}">${icon('check', 12)}</button>
        <span class="step-title">${esc(s.title)}</span>
        ${!s.done && onToday.has(s.id) ? '<span class="step-tag">On today’s to-do</span>' : ''}
        ${s.done || onToday.has(s.id) ? '' : `<button class="icon-btn sm step-act" data-step-today title="Add to today’s to-do" aria-label="Add to today’s to-do">${icon('todo', 15)}</button>`}
        <button class="icon-btn sm step-act" data-step-del title="Remove step" aria-label="Remove step">${icon('close', 14)}</button>
      </li>`).join('')}
    </ul>
    ${g.status === 'achieved' ? '' : `<form class="step-add" data-step-add="${g.id}">
      <span class="todo-add-icon">${icon('plus', 15)}</span>
      <input type="text" maxlength="120" data-keep="step-add-${g.id}" placeholder="Add a step…" aria-label="New step">
    </form>`}`;
}

function numberHtml(g) {
  if (g.status === 'achieved') return '';
  return `<div class="goal-num-row">
    <button class="btn sm" data-num="-1" aria-label="Minus one">−</button>
    <button class="goal-num" data-num-set title="Set the current value">${esc(fmtNum(g.current))}</button>
    <button class="btn sm" data-num="1" aria-label="Plus one">+</button>
    ${g.unit ? `<span class="muted">${esc(g.unit)}</span>` : ''}
  </div>`;
}

function goalCard(g) {
  const p = goalProgress(g);
  const dl = goalDateLabel(g);
  const achieved = g.status === 'achieved';
  const pct = Math.round(p.pct * 100);
  return `<article class="card goal-card ${achieved ? 'achieved' : ''}" data-goal="${g.id}" style="--gc:${colorVar(g.color)}; --gc-ink:${inkOn(g.color)}">
    <div class="goal-head">
      ${achieved ? '' : `<button class="grip goal-grip" data-goal-grip title="Drag to move" aria-label="Drag to move “${esc(g.title)}”">${icon('grip', 16)}</button>`}
      <h3 class="goal-title">${esc(g.title)}</h3>
      <button class="icon-btn sm" data-goal-menu aria-label="Goal options" title="Goal options">${icon('more', 16)}</button>
    </div>
    ${g.why ? `<p class="goal-why">${esc(g.why)}</p>` : ''}
    ${imagesHtml(g.images, { cls: 'goal-imgs' })}
    <div class="goal-meta">
      ${achieved ? `<span class="goal-badge">${icon('check', 13)}Achieved ${esc(shortDate(dateKey(new Date(g.achievedAt))))}</span>` : ''}
      ${!achieved && g.due ? `<span class="${dl.late ? 'late' : ''}">By ${esc(shortDate(g.due))} · ${esc(dl.text)}</span>` : ''}
      ${!achieved && !g.due ? '<span>No target date</span>' : ''}
    </div>
    ${g.measure === 'none' ? '' : `
      <div class="goal-progress">
        <div class="goal-bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pct}"><div style="width:${pct}%"></div></div>
        <div class="goal-prog-label"><span>${esc(p.label)}</span><b>${pct}%</b></div>
      </div>`}
    ${g.measure === 'steps' ? stepsHtml(g) : ''}
    ${g.measure === 'number' ? numberHtml(g) : ''}
    ${!achieved && (p.complete || g.measure === 'none') ? `
      <div class="goal-finish ${p.complete ? 'ready' : ''}">
        ${p.complete ? `<span>${icon('check', 15)}You hit your target.</span>` : '<span>Done with this one?</span>'}
        <button class="btn sm ${p.complete ? 'primary' : ''}" data-achieve>Mark achieved</button>
      </div>` : ''}
  </article>`;
}

function emptyHtml(tab) {
  if (tab === 'achieved') {
    return `<div class="card empty-state goals-empty"><div class="empty-icon">${icon('goal', 24)}</div><p class="muted">Goals you achieve are kept here.</p></div>`;
  }
  return `<div class="card empty-state goals-empty">
    <div class="empty-icon">${icon('goal', 24)}</div>
    <h3>What are you working toward?</h3>
    <p class="muted">Clear goals are specific, have a date, and can be measured. Break them into small steps you can put on your to-do list.</p>
    <button class="btn primary" data-new-goal>${icon('plus', 16)}New goal</button>
  </div>`;
}

// ---------------------------------------------------------------- page
export function render(container) {
  root = container;
  const tab = goalsView.tab;
  const act = activeGoals();
  const ach = achievedGoals().sort((a, b) => b.achievedAt - a.achievedAt);
  // Active goals stay in the order you arrange them.
  const list = tab === 'achieved' ? ach : act;
  container.innerHTML = `
    <div class="page goals-page">
      <header class="toolbar">
        <div class="tb-left"><div><h1>Goals</h1><p class="sub">What you’re working toward, why it matters, and how you’ll know you got there.</p></div></div>
        <div class="tb-right">
          <div class="seg" role="tablist">
            <button data-tab="active" class="${tab === 'active' ? 'on' : ''}">Active${act.length ? ` · ${act.length}` : ''}</button>
            <button data-tab="achieved" class="${tab === 'achieved' ? 'on' : ''}">Achieved${ach.length ? ` · ${ach.length}` : ''}</button>
          </div>
          <button class="btn primary" data-new-goal>${icon('plus', 16)}New goal</button>
        </div>
      </header>
      ${list.length ? `<div class="goal-grid">${list.map(goalCard).join('')}</div>` : emptyHtml(tab)}
    </div>`;

  if (tab === 'active') {
    makeSortable($('.goal-grid', container), {
      item: '.goal-card', handle: '[data-goal-grip]', idOf: (el) => el.dataset.goal,
      onDrop: (ids) => commit((d) => reorderGoals(d, ids)),
    });
    $$('.goal-card .step-list', container).forEach((ul) => makeSortable(ul, {
      item: '.step', handle: '[data-step-grip]', idOf: (el) => el.dataset.step,
      onDrop: (ids) => commit((d) => reorderSteps(d, ul.closest('[data-goal]').dataset.goal, ids)),
    }));
  }

  $$('[data-step-add]', container).forEach((f) => f.addEventListener('submit', () => {
    const input = $('input', f);
    const title = input.value.trim();
    if (!title) return;
    input.value = '';
    const id = f.dataset.stepAdd;
    commit((d) => addStep(d, id, title));
    document.querySelector(`[data-step-add="${id}"] input`)?.focus();
  }));

  $('.page', container).addEventListener('click', (e) => {
    if (e.target.closest('[data-new-goal]')) return openGoalEditor();
    const tb = e.target.closest('[data-tab]');
    if (tb) { goalsView.tab = tb.dataset.tab; return render(root); }
    const card = e.target.closest('[data-goal]');
    if (!card) return;
    const id = card.dataset.goal;
    const g = findGoal(id);
    if (!g) return;
    const step = e.target.closest('[data-step]');
    if (step) {
      const sid = step.dataset.step;
      const s = g.steps.find((x) => x.id === sid);
      if (e.target.closest('[data-step-check]')) return commit((d) => setStepDone(d, id, sid, !s.done));
      if (e.target.closest('[data-step-today]')) {
        commit((d) => { addTask(d, s.title, todayKey()); Object.assign(d.tasks[d.tasks.length - 1], { goalId: id, stepId: sid }); });
        return toast('Added to today’s to-do');
      }
      if (e.target.closest('[data-step-del]')) {
        commit((d) => { const gg = d.goals.find((x) => x.id === id); gg.steps = gg.steps.filter((x) => x.id !== sid); }, { undo: true });
        return toast('Step removed', { action: { label: 'Undo', fn: undo } });
      }
      return;
    }
    const nb = e.target.closest('[data-num]');
    if (nb) return commit((d) => { const gg = d.goals.find((x) => x.id === id); gg.current = Math.round((gg.current + +nb.dataset.num) * 100) / 100; });
    if (e.target.closest('[data-num-set]')) return setNumber(g);
    if (e.target.closest('[data-achieve]')) return achieve(g);
    const mb = e.target.closest('[data-goal-menu]');
    if (mb) {
      const order = activeGoals().map((x) => x.id);
      const at = order.indexOf(id);
      const moveTo = (to) => { order.splice(at, 1); order.splice(to, 0, id); commit((d) => reorderGoals(d, order)); };
      const moves = g.status === 'achieved' || order.length < 2 ? [] : [
        ...(at > 0 ? [{ label: 'Move to top', icon: 'up', fn: () => moveTo(0) }, { label: 'Move up', icon: 'up', fn: () => moveTo(at - 1) }] : []),
        ...(at < order.length - 1 ? [{ label: 'Move down', icon: 'down', fn: () => moveTo(at + 1) }, { label: 'Move to bottom', icon: 'down', fn: () => moveTo(order.length - 1) }] : []),
        'sep',
      ];
      popMenu(mb, [
        ...moves,
        { label: 'Edit goal', icon: 'edit', fn: () => openGoalEditor(id) },
        g.status === 'achieved'
          ? { label: 'Move back to active', icon: 'restart', fn: () => commit((d) => setAchieved(d, id, false)) }
          : { label: 'Mark achieved', icon: 'check', fn: () => achieve(g) },
        'sep',
        { label: 'Delete goal', icon: 'trash', danger: true, fn: () => deleteGoal(id) },
      ]);
    }
  });
}

function achieve(g) {
  commit((d) => setAchieved(d, g.id, true), { undo: true });
  toast(`Goal achieved: ${g.title} 🎉`, { action: { label: 'Undo', fn: undo } });
}

async function deleteGoal(id) {
  const g = findGoal(id);
  if (!(await confirmDialog(`Delete “${g.title}”?`, 'The goal and its steps will be removed. To-dos you made from its steps stay on your list.'))) return;
  commit((d) => {
    d.goals = d.goals.filter((x) => x.id !== id);
    for (const t of d.tasks) if (t.goalId === id) { delete t.goalId; delete t.stepId; }
  }, { undo: true });
  toast('Goal deleted', { action: { label: 'Undo', fn: undo } });
}

function setNumber(g) {
  openModal({
    title: `Update “${g.title}”`,
    width: 380,
    body: `<form class="form">
      <label class="field"><span>Current value${g.unit ? ` (${esc(g.unit)})` : ''}</span><input type="number" name="current" step="any" value="${g.current}" autofocus></label>
      <div class="hint">Started at ${esc(fmtNum(g.start))} · target ${esc(fmtNum(g.target))}${g.unit ? ` ${esc(g.unit)}` : ''}</div>
      <div class="form-error" data-err></div></form>`,
    actions: [
      { label: 'Cancel', kind: 'ghost' },
      { label: 'Save', kind: 'primary', onClick: (close, api) => {
        const v = parseFloat($('[name=current]', api.el).value);
        if (!Number.isFinite(v)) { $('[data-err]', api.el).textContent = 'Enter a number.'; return true; }
        commit((d) => { d.goals.find((x) => x.id === g.id).current = v; });
        close();
        return true;
      } },
    ],
  });
}

// ---------------------------------------------------------------- editor
const DATE_CHIPS = [['1m', '1 month'], ['3m', '3 months'], ['6m', '6 months'], ['eoy', 'End of year'], ['1y', '1 year'], ['none', 'No date']];
function chipDate(c) {
  const t = parseKey(todayKey());
  if (c === 'none') return '';
  if (c === 'eoy') return dateKey(new Date(t.getFullYear(), 11, 31));
  if (c === '1y') return dateKey(addMonths(t, 12));
  return dateKey(addMonths(t, parseInt(c, 10)));
}

export function openGoalEditor(id = null) {
  const g = id ? findGoal(id) : null;
  const used = new Set(state.data.goals.map((x) => x.color));
  const v = {
    measure: g?.measure ?? 'steps',
    color: g?.color ?? ([0, 1, 2, 3, 4, 5, 6, 7].find((i) => !used.has(i)) ?? 0),
  };
  const body = `<form class="form goal-form">
    <label class="field"><span>Goal</span><input type="text" name="title" maxlength="100" placeholder="e.g. Run a 10K race" value="${esc(g?.title || '')}" autofocus></label>
    <label class="field"><span>Why it matters <em class="opt">optional</em></span><textarea name="why" rows="2" maxlength="400" placeholder="What will be different when you get there?">${esc(g?.why || '')}</textarea></label>
    <div class="field">
      <span>Target date <em class="opt">optional</em></span>
      <input type="date" name="due" value="${g?.due || ''}">
      <div class="quick-chips">${DATE_CHIPS.map(([c, l]) => `<button type="button" class="chip-btn" data-date-chip="${c}">${l}</button>`).join('')}</div>
    </div>
    <div class="field">
      <span>How will you measure it?</span>
      <div class="seg" data-measure-seg>
        <button type="button" data-measure="steps">Steps</button>
        <button type="button" data-measure="number">A number</button>
        <button type="button" data-measure="none">Done or not</button>
      </div>
    </div>
    <div data-measure-panel="steps">
      ${g ? '<p class="hint">Add, check off and remove steps right on the goal card.</p>' : `<label class="field"><span>Steps <em class="opt">one per line</em></span><textarea name="steps" rows="4" placeholder="Run 3 times a week&#10;Run 5K without stopping&#10;Sign up for a race"></textarea></label>`}
    </div>
    <div data-measure-panel="number">
      <div class="field-row three">
        <label class="field"><span>Start</span><input type="number" name="start" step="any" value="${g?.start ?? 0}"></label>
        <label class="field"><span>Target</span><input type="number" name="target" step="any" value="${g?.target ?? ''}" placeholder="e.g. 24"></label>
        <label class="field"><span>Unit</span><input type="text" name="unit" maxlength="20" value="${esc(g?.unit || '')}" placeholder="e.g. books"></label>
      </div>
      ${g ? `<label class="field"><span>Current</span><input type="number" name="current" step="any" value="${g.current}"></label>` : ''}
    </div>
    <div data-measure-panel="none"><p class="hint">You’ll mark it achieved when it’s done.</p></div>
    ${imageFieldHtml('images', g?.images || [])}
    <div class="field"><span>Color</span>${swatches('color', v.color)}</div>
    <div class="clarity" data-clarity></div>
    <div class="form-error" data-err></div>
  </form>`;

  const m = openModal({
    title: g ? 'Edit goal' : 'New goal',
    width: 500,
    body,
    actions: [
      ...(g ? [{ label: 'Delete', kind: 'danger-ghost', icon: 'trash', left: true, onClick: (close) => { close(); deleteGoal(g.id); return true; } }] : []),
      { label: 'Cancel', kind: 'ghost' },
      { label: g ? 'Save' : 'Create goal', kind: 'primary', onClick: (close, api) => (save(api.el, close) ? undefined : true) },
    ],
    onMount(el) {
      bindImageFields(el);
      const sync = () => {
        $$('[data-measure]', el).forEach((b) => b.classList.toggle('on', b.dataset.measure === v.measure));
        $$('[data-measure-panel]', el).forEach((p) => { p.hidden = p.dataset.measurePanel !== v.measure; });
        const due = $('[name=due]', el).value;
        $$('[data-date-chip]', el).forEach((b) => b.classList.toggle('on', b.dataset.dateChip === 'none' ? !due : chipDate(b.dataset.dateChip) === due));
        // A gentle nudge toward a clear goal: specific, dated, measurable.
        const clarity = $('[data-clarity]', el);
        const title = $('[name=title]', el).value.trim();
        const measurable = v.measure === 'number' ? $('[name=target]', el).value !== ''
          : v.measure === 'steps' ? (g ? (g.steps || []).length > 0 : $('[name=steps]', el).value.trim() !== '') : false;
        const checks = [['Specific', title.length >= 4], ['Has a date', !!due], ['Measurable', measurable]];
        clarity.innerHTML = `<span class="clarity-label">Clear goal</span>${checks.map(([l, ok]) => `<span class="clarity-pill ${ok ? 'ok' : ''}">${ok ? icon('check', 12) : ''}${l}</span>`).join('')}`;
      };
      $$('[data-measure]', el).forEach((b) => b.addEventListener('click', () => { v.measure = b.dataset.measure; sync(); }));
      $$('[data-date-chip]', el).forEach((b) => b.addEventListener('click', () => { $('[name=due]', el).value = chipDate(b.dataset.dateChip); sync(); }));
      el.addEventListener('input', sync);
      el.addEventListener('change', sync);
      sync();
    },
  });

  function save(el, close) {
    const err = $('[data-err]', el);
    if (imagesBusy(el)) { err.textContent = 'One moment, the picture is still being added.'; return false; }
    const images = readImages(el, 'images');
    const color = readSwatch(el, 'color', v.color);
    const title = $('[name=title]', el).value.trim();
    if (!title) { err.textContent = 'Give your goal a name.'; return false; }
    const fields = {
      title,
      why: $('[name=why]', el).value.trim(),
      due: $('[name=due]', el).value || null,
      measure: v.measure,
      color,
      images,
    };
    if (v.measure === 'number') {
      const start = parseFloat($('[name=start]', el).value || '0');
      const target = parseFloat($('[name=target]', el).value);
      if (!Number.isFinite(target)) { err.textContent = 'Enter the number you’re aiming for.'; return false; }
      if (!Number.isFinite(start)) { err.textContent = 'Enter a starting number.'; return false; }
      if (target === start) { err.textContent = 'The target should be different from the start.'; return false; }
      const curIn = $('[name=current]', el);
      const current = curIn ? parseFloat(curIn.value) : start;
      Object.assign(fields, { start, target, unit: $('[name=unit]', el).value.trim(), current: Number.isFinite(current) ? current : start });
    }
    if (g) {
      commit((d) => Object.assign(d.goals.find((x) => x.id === g.id), fields));
    } else {
      const steps = v.measure === 'steps' ? $('[name=steps]', el).value.split('\n').map((s) => s.trim()).filter(Boolean).map((t) => ({ id: newId(), title: t.slice(0, 120), done: false, doneAt: null })) : [];
      commit((d) => d.goals.unshift({ id: newId(), start: 0, target: null, current: 0, unit: '', ...fields, steps, status: 'active', achievedAt: null, createdAt: Date.now() }));
      goalsView.tab = 'active';
      toast(`Goal added: ${title}`);
    }
    close();
    return true;
  }
  return m;
}

export function unmount() { root = null; }
