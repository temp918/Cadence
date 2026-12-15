// Goal logic: progress by steps, by a number (start → target), or simply done / not done.
import { state, newId } from './store.js';
import { dateKey, parseKey, clamp, DAY } from './util.js';

export const activeGoals = () => state.data.goals.filter((g) => g.status !== 'achieved');
export const achievedGoals = () => state.data.goals.filter((g) => g.status === 'achieved');

export function fmtNum(n) {
  return Number(n).toLocaleString(undefined, { maximumFractionDigits: 2 });
}

/** { pct 0..1, label, complete } */
export function goalProgress(g) {
  if (g.measure === 'steps') {
    const total = g.steps.length;
    const done = g.steps.filter((s) => s.done).length;
    return { pct: total ? done / total : 0, label: total ? `${done} of ${total} steps` : 'No steps yet', complete: total > 0 && done === total };
  }
  if (g.measure === 'number') {
    const span = g.target - g.start;
    const pct = span === 0 ? (g.current === g.target ? 1 : 0) : clamp((g.current - g.start) / span, 0, 1);
    return { pct, label: `${fmtNum(g.current)} of ${fmtNum(g.target)}${g.unit ? ` ${g.unit}` : ''}`, complete: pct >= 1 };
  }
  return { pct: g.status === 'achieved' ? 1 : 0, label: '', complete: false };
}

/** "84 days left", "Due today", "3 days past target" (null without a date). */
export function goalDateLabel(g, todayK = dateKey(new Date())) {
  if (!g.due) return null;
  const n = Math.round((parseKey(g.due) - parseKey(todayK)) / DAY);
  if (n === 0) return { text: 'Target date is today', late: false };
  if (n === 1) return { text: '1 day left', late: false };
  if (n > 0) return { text: `${n} days left`, late: false };
  return { text: `${-n} ${n === -1 ? 'day' : 'days'} past target`, late: true };
}

// ---------------------------------------------------------------- mutations (use inside commit)
/** Put active goals in the given order (achieved goals keep their place after them). */
export function reorderGoals(d, ids) {
  const byId = new Map(d.goals.map((g) => [g.id, g]));
  const moved = ids.map((id) => byId.get(id)).filter(Boolean);
  const set = new Set(moved);
  d.goals = [...moved, ...d.goals.filter((g) => !set.has(g))];
}
export function reorderSteps(d, goalId, ids) {
  const g = d.goals.find((x) => x.id === goalId);
  if (!g) return;
  const byId = new Map(g.steps.map((s) => [s.id, s]));
  const moved = ids.map((id) => byId.get(id)).filter(Boolean);
  const set = new Set(moved);
  g.steps = [...moved, ...g.steps.filter((s) => !set.has(s))];
}
export function setStepDone(d, goalId, stepId, on) {
  const g = d.goals.find((x) => x.id === goalId);
  const s = g && g.steps.find((x) => x.id === stepId);
  if (!s) return;
  s.done = on;
  s.doneAt = on ? Date.now() : null;
  // A to-do made from this step follows along.
  for (const t of d.tasks) {
    if (t.goalId === goalId && t.stepId === stepId && t.done !== on) {
      t.done = on;
      t.doneAt = on ? Date.now() : null;
    }
  }
}
export function addStep(d, goalId, title) {
  const g = d.goals.find((x) => x.id === goalId);
  if (g) g.steps.push({ id: newId(), title, done: false, doneAt: null });
}
export function setAchieved(d, goalId, on) {
  const g = d.goals.find((x) => x.id === goalId);
  if (!g) return;
  g.status = on ? 'achieved' : 'active';
  g.achievedAt = on ? Date.now() : null;
}
