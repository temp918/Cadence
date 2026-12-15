// End-to-end test: drives the real app (the Rust build) through every feature with Playwright over CDP.
// Uses a throwaway data folder, so real data is never touched; windows open on the second monitor without focus.
const { launch: start, removeDir } = require('./harness');
const path = require('path');
const fs = require('fs');
const os = require('os');

const ROOT = path.join(__dirname, '..');
const SHOTS = path.join(__dirname, 'shots');
fs.mkdirSync(SHOTS, { recursive: true });
const userData = fs.mkdtempSync(path.join(os.tmpdir(), 'cadence-e2e-'));
const HH = 48;

let passed = 0;
function ok(cond, msg) {
  if (!cond) throw new Error(`FAIL: ${msg}`);
  passed++;
  console.log(`  ✓ ${msg}`);
}
const errors = [];

// The JS build let tests import its modules; the Rust build exposes the same things on window.__cadenceTest.
// __mod(name) gives them the old module shapes, so the checks below read as they did.
const SHIM = () => {
  window.__mod = (name) => {
    const T = window.__cadenceTest;
    const pad = (n) => String(n).padStart(2, '0');
    const dateKey = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
    const parseKey = (k) => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d); };
    switch (name) {
      case 'store': return { get state() { return { data: T.data() }; }, commit: (fn, o) => T.commit(fn, !!(o && o.undo)), poke: (fn) => T.poke(fn), saveNow: () => T.saveNow() };
      case 'alarms': return { startTimer: (sec, label) => T.startTimer(sec, label || '') };
      case 'stopwatch': return { finishStopwatch: (id) => T.finishStopwatch(id) };
      case 'sounds': return { SOUNDS: T.sounds(), playSound: (k, v) => T.playSound(k, v) };
      case 'flashcards': return { gradeTyped: (a, b) => T.gradeTyped(a, b) };
      case 'quotes': return { quoteOfTheDay: () => T.quoteOfTheDay() };
      case 'images': return { referencedImageIds: () => T.referencedImageIds() };
      case 'util': return { parseKey, dateKey, inkOn: (c) => T.inkOn(c) };
      case 'views/calendar': return { cal: { set anchor(d) { T.cal('', dateKey(d)); }, set view(v) { T.cal(v); } } };
      case 'views/cards': return { fc: { get session() { const x = T.fcSession(); return x && { ...x, answered: x.answered || null, queue: { length: x.queueLength } }; }, get test() { return T.fcTest(); } } };
      default: throw new Error(`no test module ${name}`);
    }
  };
};

async function launch(opts = {}) {
  const app = await start({ userData, ...opts });
  const win = app.win;
  app.errors.push = (...m) => errors.push(...m); // one list for every launch
  await win.evaluate(SHIM);
  if (opts.raw) return { app, win };
  // Treat the main window as "in the background" so the corner pop-up logic is exercised deterministically.
  await app.hook('setMainFocused', false);
  // Tests must never make noise or steal focus: alarms still fire, just silently.
  await win.evaluate(async () => {
    const s = __mod('store');
    // The daily quote could ring mid-test; the quote reminder is tested on its own.
    s.commit((d) => { d.settings.sound = 'none'; d.settings.bringToFront = false; d.settings.quoteRemind = false; });
  });
  return { app, win };
}
const data = (win) => win.evaluate(async () => __mod('store').state.data);
const go = async (win, hash) => { await win.evaluate((h) => { location.hash = h; }, hash); await win.waitForTimeout(150); };
const shot = (win, name) => win.screenshot({ path: path.join(SHOTS, `${name}.png`) });
const modal = (win) => win.locator('.modal').last();
async function primary(win) { await modal(win).locator('.btn.primary').click(); await win.waitForTimeout(150); }
async function choose(win, label) { await win.locator('.choice', { hasText: label }).click(); await win.waitForTimeout(150); }
const evs = (win, sel, text) => win.locator(`${sel} .ev:not(.ev-ghost)`, { hasText: text });
const pad = (n) => String(n).padStart(2, '0');
const key = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

/** Viewport point for a given column and minute in the visible time grid. */
async function gridPoint(win, col, minute) {
  const box = await win.locator(`.tg-col[data-col="${col}"]`).boundingBox();
  return { x: box.x + box.width / 2, y: box.y + (minute / 60) * HH };
}
async function scrollGridTo(win, hour) {
  await win.evaluate((y) => { document.querySelector('[data-scroll]').scrollTop = y; }, hour * HH);
  await win.waitForTimeout(80);
}
async function drag(win, from, to) {
  await win.mouse.move(from.x, from.y);
  await win.mouse.down();
  for (let i = 1; i <= 6; i++) await win.mouse.move(from.x + ((to.x - from.x) * i) / 6, from.y + ((to.y - from.y) * i) / 6);
  await win.mouse.up();
  await win.waitForTimeout(200);
}

(async () => {
  let { app, win } = await launch();
  await app.hook('setSize', [1400, 900]);
  await win.setViewportSize({ width: 1400, height: 900 }).catch(() => {});
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const sunday = new Date(today); sunday.setDate(today.getDate() - today.getDay());
  const dayOfWeek = (i) => { const d = new Date(sunday); d.setDate(sunday.getDate() + i); return d; };

  console.log('Weekly routine');
  await go(win, '#routine');
  await win.click('[data-add]');
  await modal(win).locator('[name=title]').fill('Sleep');
  ok(await modal(win).locator('[data-r="daily"].on').count() === 1, '"Every day" is preselected for a new routine block');
  await modal(win).locator('[name=start]').fill('20:00');
  await modal(win).locator('[name=end]').fill('06:00');
  ok((await modal(win).locator('[data-len]').textContent()).includes('ends the next day'), 'overnight block is labelled as ending the next day');
  await modal(win).locator('[name=alarmEnd]').check();
  await primary(win);
  let d = await data(win);
  ok(d.routines.length === 1 && d.routines[0].days.join() === '0,1,2,3,4,5,6' && d.routines[0].start === 1200 && d.routines[0].end === 360, 'Sleep saved as every day 8:00 PM–6:00 AM');
  ok(await evs(win, '.routine-grid', 'Sleep').count() === 14, 'routine grid shows 14 Sleep pieces (evening + morning on each of 7 days)');
  await shot(win, '01-routine');

  console.log('Calendar: weekday routine via New button');
  await go(win, '#calendar');
  await win.click('[data-new]');
  await modal(win).locator('[name=title]').fill('Work');
  await modal(win).locator('[data-r="custom"]').click();
  await modal(win).locator('[data-q="wk"]').click();
  await modal(win).locator('[name=start]').fill('09:00');
  await modal(win).locator('[name=end]').fill('17:00');
  await primary(win);
  d = await data(win);
  const work = d.routines.find((r) => r.title === 'Work');
  ok(work && work.days.join() === '1,2,3,4,5', 'Work saved for weekdays');
  ok(d.routines[0].color === 0 && work.color === 1, 'new blocks get different default colors (Sleep blue, Work orange)');
  ok(await evs(win, '.tg', 'Work').count() === 5, 'week view shows Work Monday–Friday');
  ok(await evs(win, '.tg', 'Sleep').count() === 14, 'week view shows Sleep on every day, including the overnight spill from Saturday');
  await shot(win, '02-week');

  console.log('Calendar: month & year');
  await win.click('[data-view="month"]');
  ok(await win.locator('.mc').count() === 42, 'month grid has 6 weeks');
  ok(await win.locator('.chip', { hasText: 'Sleep' }).count() === 42, 'Sleep appears on all 42 days of the month grid');
  ok(await win.locator('.chip', { hasText: 'Work' }).count() === 30, 'Work appears on the 30 weekdays of the month grid');
  await shot(win, '03-month');
  await win.click('[data-view="year"]');
  ok(await win.locator('.ym').count() === 12, 'year view shows 12 months');
  ok(await win.locator('.yd.today').count() === 1, 'year view highlights today');
  await shot(win, '04-year');
  await win.click('[data-view="week"]');

  console.log('Editing one day vs. following days');
  await scrollGridTo(win, 8);
  await evs(win, '.tg-col[data-col="3"]', 'Work').click();
  await modal(win).locator('[name=start]').fill('10:00');
  await primary(win);
  ok(await win.locator('.choice').count() === 3, 'scope prompt offers this day / following / all');
  await choose(win, 'This day only');
  d = await data(win);
  const wedKey = key(dayOfWeek(3));
  ok(d.exceptions[work.id]?.[wedKey]?.start === 600 && Object.keys(d.exceptions[work.id][wedKey]).length === 1, 'Wednesday override stores only the changed start time');
  ok((await evs(win, '.tg-col[data-col="3"]', 'Work').textContent()).includes('10:00'), 'Wednesday shows 10:00 AM start');
  ok((await evs(win, '.tg-col[data-col="2"]', 'Work').textContent()).includes('9:00'), 'Tuesday still starts at 9:00 AM');

  await evs(win, '.tg-col[data-col="4"]', 'Work').click();
  await modal(win).locator('[name=title]').fill('Deep work');
  await primary(win);
  await choose(win, 'This and following days');
  d = await data(win);
  const old = d.routines.find((r) => r.id === work.id);
  const split = d.routines.find((r) => r.title === 'Deep work');
  ok(old.until === key(dayOfWeek(3)) && split && split.since === key(dayOfWeek(4)), 'series split at Thursday (old ends Wednesday, new starts Thursday)');
  ok(await evs(win, '.tg-col[data-col="5"]', 'Deep work').count() === 1 && await evs(win, '.tg-col[data-col="2"]', 'Work').count() === 1, 'Friday shows Deep work, Tuesday still shows Work');
  ok(d.exceptions[work.id]?.[wedKey]?.start === 600, 'Wednesday override kept on the earlier series');

  console.log('Delete one day + undo');
  await scrollGridTo(win, 19);
  await evs(win, '.tg-col[data-col="2"]', 'Sleep').last().click();
  await modal(win).locator('.btn.danger-ghost').click();
  await choose(win, 'This day only');
  ok(await evs(win, '.tg', 'Sleep').count() === 12, 'Tuesday night Sleep removed (and its Wednesday morning spill)');
  await win.click('.toast-btn');
  await win.waitForTimeout(150);
  ok(await evs(win, '.tg', 'Sleep').count() === 14, 'Undo brings it back');

  console.log('Drag to create, move, resize');
  await scrollGridTo(win, 12);
  await drag(win, await gridPoint(win, 6, 14 * 60 + 5), await gridPoint(win, 6, 15 * 60 + 30));
  ok(await modal(win).count() === 1, 'dragging on the grid opens the editor');
  ok(await modal(win).locator('[name=start]').inputValue() === '14:00' && await modal(win).locator('[name=end]').inputValue() === '15:30', 'editor is prefilled with the dragged range 2:00–3:30 PM');
  ok(await modal(win).locator('[data-r="once"].on').count() === 1, 'new block from the calendar defaults to Once');
  await modal(win).locator('[name=title]').fill('Dentist');
  await primary(win);
  d = await data(win);
  const dentist = d.events.find((e) => e.title === 'Dentist');
  ok(dentist && dentist.date === key(dayOfWeek(6)) && dentist.start === 840 && dentist.end === 930, 'one-time event saved on Saturday 2:00–3:30 PM');

  const dEv = evs(win, '.tg-col[data-col="6"]', 'Dentist');
  let b = await dEv.boundingBox();
  await drag(win, { x: b.x + b.width / 2, y: b.y + 10 }, { x: b.x + b.width / 2, y: b.y + 10 + 2 * HH });
  d = await data(win);
  ok(d.events[0].start === 960 && d.events[0].end === 1050, 'dragging the event down 2 hours moves it to 4:00–5:30 PM');
  b = await evs(win, '.tg-col[data-col="6"]', 'Dentist').boundingBox();
  await drag(win, { x: b.x + b.width / 2, y: b.y + b.height - 2 }, { x: b.x + b.width / 2, y: b.y + b.height - 2 + HH / 2 });
  d = await data(win);
  ok(d.events[0].end === 1080, 'dragging the bottom edge resizes it to end at 6:00 PM');
  b = await evs(win, '.tg-col[data-col="6"]', 'Dentist').boundingBox();
  await drag(win, { x: b.x + b.width / 2, y: b.y + 10 }, { x: b.x + b.width / 2 - (b.width + 4), y: b.y + 10 });
  d = await data(win);
  ok(d.events[0].date === key(dayOfWeek(5)) && d.events[0].start === 960, 'dragging sideways moves a one-time event to Friday, same time');

  await scrollGridTo(win, 8);
  b = await evs(win, '.tg-col[data-col="1"]', 'Work').boundingBox();
  await drag(win, { x: b.x + b.width / 2, y: b.y + 20 }, { x: b.x + b.width / 2, y: b.y + 20 + HH });
  ok(await win.locator('.choice').count() === 3, 'moving a repeating block asks which days to change');
  await choose(win, 'This day only');
  d = await data(win);
  const monKey = key(dayOfWeek(1));
  ok(d.exceptions[work.id]?.[monKey]?.start === 600 && d.exceptions[work.id][monKey].end === 1080, 'Monday Work moved to 10:00 AM–6:00 PM only');
  await shot(win, '05-week-edited');

  console.log('Trackers');
  await go(win, '#trackers');
  await win.click('[data-new]');
  await modal(win).locator('[name=name]').fill('Went to the bathroom');
  await primary(win);
  const bath = win.locator('.tcard', { hasText: 'Went to the bathroom' });
  await bath.locator('[data-log]').click();
  await bath.locator('[data-log]').click();
  d = await data(win);
  ok(d.entries.length === 2 && d.entries.every((e) => Math.abs(e.t - Date.now()) < 10000), 'two presses log two timestamps');
  ok((await bath.textContent()).includes('2 today'), 'card shows 2 today');

  await win.click('[data-new]');
  await modal(win).locator('[name=name]').fill('Commute');
  await modal(win).locator('[data-type="stopwatch"]').click();
  await modal(win).locator('[data-add-phase]').click();
  await modal(win).locator('[data-phase="0"]').fill('Walk');
  await modal(win).locator('[data-phase="1"]').fill('Train');
  await primary(win);
  d = await data(win);
  const commute = d.trackers.find((t) => t.name === 'Commute');
  ok(commute.type === 'stopwatch' && commute.phases.join() === 'Walk,Train', 'two-interval stopwatch created (Walk → Train)');
  const cc = win.locator('.tcard', { hasText: 'Commute' });
  await cc.locator('[data-sw="start"]').click();
  await win.waitForTimeout(1200);
  ok((await cc.locator('.sw-phase').textContent()).includes('Walk'), 'stopwatch is timing Walk');
  await cc.locator('[data-sw="next"]').click();
  await win.waitForTimeout(1200);
  ok((await cc.locator('.sw-phase').textContent()).includes('Train'), 'stopwatch moved on to Train');
  await cc.locator('[data-sw="stop"]').click();
  d = await data(win);
  const sess = d.entries.find((e) => e.trackerId === commute.id);
  ok(sess && sess.marks.length === 3 && sess.marks[1] - sess.marks[0] >= 1000 && sess.marks[2] - sess.marks[1] >= 1000, 'session saved with both interval durations');
  await shot(win, '06-trackers');

  await cc.locator('[data-open]').click();
  await win.waitForTimeout(200);
  ok(await win.locator('[data-c1] svg.chart').count() === 1 && await win.locator('[data-c2] svg.chart').count() === 1, 'stopwatch detail draws its per-session and time-of-day charts');
  ok(await win.locator('[data-cx="dow"] svg.chart').count() === 1 && await win.locator('.hm-grid i').count() >= 365 && await win.locator('table.stats').count() === 1, 'plus the day-of-week chart, a year of days and the statistics table');
  ok((await win.locator('.legend').textContent()).includes('Walk') && (await win.locator('.legend').textContent()).includes('Train'), 'chart legend shows both intervals');
  await shot(win, '07-stopwatch-detail');
  await win.click('[data-back]');
  await bath.locator('[data-open]').click();
  await win.click('[data-add-entry]');
  const y = new Date(today); y.setDate(today.getDate() - 1);
  await modal(win).locator('[data-mark="0"]').fill(`${key(y)}T10:15:00`);
  await primary(win);
  d = await data(win);
  const bathT = d.trackers.find((t) => t.name === 'Went to the bathroom');
  ok(d.entries.filter((e) => e.trackerId === bathT.id).length === 3, 'manual entry added for yesterday');
  ok(await win.locator('svg.chart .bar path').count() >= 2, 'per-day chart has bars for yesterday and today');
  ok(await win.locator('svg.chart circle.dot').count() === 3, 'time-of-day chart has 3 dots');
  await win.locator('[data-c1] svg.chart .bar').last().hover();
  await win.waitForTimeout(200);
  ok(await win.locator('[data-c1] .chart-tip').evaluate((e) => getComputedStyle(e).opacity === '1'), 'hovering a bar shows a tooltip');
  await shot(win, '08-tap-detail');

  console.log('Timers');
  await go(win, '#timers');
  await win.fill('[data-label]', 'Tea');
  await win.click('[data-preset="60"]');
  d = await data(win);
  ok(d.timers.length === 1 && d.timers[0].label === 'Tea' && d.timers[0].state === 'running' && d.timers[0].duration === 60000, 'preset starts a labelled 1-minute timer');
  ok(await win.locator('.pill-live', { hasText: 'Tea' }).count() === 1, 'running timer is pinned in the title bar');
  ok(await win.locator('[data-label]').inputValue() === '', 'label field clears after starting');
  const title1 = await win.evaluate(() => document.title);
  const forceEnd = () => win.evaluate(async () => { __mod('store').poke((d) => { for (const t of d.timers) if (t.state === 'running') t.endAt = Date.now() - 5; }); });
  await forceEnd();
  await win.waitForSelector('#alarm-root.open', { timeout: 3000 });
  ok((await win.locator('.ring-title').textContent()).includes('Tea'), 'timer rings with its label');
  await win.waitForTimeout(400);
  await shot(win, '09-ringing');
  await win.click('[data-ta="add1"]');
  d = await data(win);
  ok(d.timers[0].state === 'running' && d.timers[0].endAt - Date.now() > 55000, '+1 min snoozes the timer');
  ok(!(await win.locator('#alarm-root').evaluate((e) => e.classList.contains('open'))), 'ring overlay closes');
  await forceEnd();
  await win.waitForSelector('#alarm-root.open', { timeout: 3000 });
  await win.click('[data-ta="dismiss"]');
  d = await data(win);
  ok(d.timers.length === 0, 'Dismiss removes the finished timer');

  await win.fill('[data-m]', '2');
  await win.fill('[data-s]', '5');
  await win.click('[data-custom] .btn.primary');
  d = await data(win);
  ok(d.timers.length === 1 && d.timers[0].duration === 125000, 'custom 2 min 5 sec timer started');
  await win.click('[data-t="pause"]');
  d = await data(win);
  ok(d.timers[0].state === 'paused' && d.timers[0].remaining > 120000, 'pause keeps the remaining time');
  await win.click('[data-t="resume"]');
  d = await data(win);
  ok(d.timers[0].state === 'running', 'resume continues');
  await win.click('[data-t="cancel"]');
  d = await data(win);
  ok(d.timers.length === 0, 'cancel removes the timer');
  void title1;

  await win.click('[data-edit-presets]');
  await win.fill('[data-preset-input]', '1:30');
  await win.press('[data-preset-input]', 'Enter');
  d = await data(win);
  ok(d.presets.includes(5400), 'new preset “1:30” saved as 1 hr 30 min');
  await win.click('[data-preset="5400"]');
  d = await data(win);
  ok(!d.presets.includes(5400) && d.timers.length === 0, 'clicking a preset in edit mode removes it (and starts nothing)');
  await win.click('[data-edit-presets]');

  console.log('Schedule alarm at block end');
  await win.evaluate(async () => {
    const s = __mod('store');
    const n = new Date();
    const m = n.getHours() * 60 + n.getMinutes();
    s.commit((dd) => dd.routines.push({ id: 'stretch', title: 'Stretch', start: m, end: (m + 1) % 1440, days: [0, 1, 2, 3, 4, 5, 6], color: 2, alarmEnd: true, alarmStart: false, since: null, until: null, notes: '' }));
  });
  await go(win, '#timers');
  ok(await win.locator('.countdown', { hasText: 'Stretch' }).count() === 1, 'Timers page shows a live countdown for the current block');
  ok(await win.locator('.alarm-list li', { hasText: 'Stretch ends' }).count() === 1, 'today’s alarm list includes “Stretch ends”');
  await win.evaluate(() => { const real = Date.now; window.__realNow = real; Date.now = () => real() + 3 * 60 * 1000; });
  await win.waitForSelector('#alarm-root.open', { timeout: 3000 });
  ok((await win.locator('.ring-title').textContent()).includes('Stretch ends'), 'block alarm rings when the block ends');
  await win.click('[data-aa="dismiss"]');
  await win.evaluate(() => { Date.now = window.__realNow; });
  await win.evaluate(async () => { const s = __mod('store'); s.commit((dd) => { dd.routines = dd.routines.filter((r) => r.id !== 'stretch'); }); });

  console.log('Today page');
  await go(win, '#today');
  ok(await win.locator('.agenda-item').count() >= 2, 'today’s agenda lists the scheduled blocks');
  ok(await win.locator('.tgrid.compact .tcard').count() === 2, 'tracker buttons are on the Today page');
  await win.locator('.tgrid.compact .tcard', { hasText: 'bathroom' }).locator('[data-log]').click();
  d = await data(win);
  ok(d.entries.filter((e) => e.trackerId === bathT.id).length === 4, 'logging from Today works');
  await win.click('[data-quick="300"]');
  ok(await win.locator('.today-side .timer-card').count() === 1, 'quick preset starts a timer shown on Today');
  await shot(win, '10-today');

  console.log('Undo safety');
  await win.locator('.tgrid.compact .tcard', { hasText: 'bathroom' }).locator('[data-log]').click();
  await win.click('.agenda .btn[data-add]');
  await modal(win).locator('[name=title]').fill('Call mom');
  await primary(win);
  const entriesBefore = (await data(win)).entries.length;
  await win.locator('.hero-date').click();
  await win.keyboard.press('Control+z');
  await win.waitForTimeout(150);
  d = await data(win);
  ok(d.events.some((e) => e.title === 'Call mom') && d.entries.length === entriesBefore, 'Ctrl+Z after a newer change does not roll that change back');
  await win.evaluate(async () => { const s = __mod('store'); s.commit((dd) => { dd.events = dd.events.filter((e) => e.title !== 'Call mom'); dd.entries.pop(); }); });
  await win.locator('.tgrid.compact .tcard', { hasText: 'bathroom' }).locator('[data-log]').click();
  await win.locator('.hero-date').click();
  await win.keyboard.press('Control+z');
  await win.waitForTimeout(150);
  d = await data(win);
  ok(d.entries.length === entriesBefore - 1, 'Ctrl+Z undoes the most recent log press');

  console.log('To-do list');
  const todayK = key(today);
  const keyOffset = (n) => { const x = new Date(today); x.setDate(x.getDate() + n); return key(x); };
  await go(win, '#todo');
  const addTodo = async (text) => {
    await win.fill('.todo-page [data-todo-add] input', text);
    await win.press('.todo-page [data-todo-add] input', 'Enter');
    await win.waitForTimeout(120);
  };
  await addTodo('Buy milk');
  await addTodo('Call bank');
  d = await data(win);
  ok(d.tasks.length === 2 && d.tasks.every((t) => t.date === todayK && !t.done), 'Enter adds to-dos for today');
  ok(await win.locator('.todo-page [data-todo-add] input').evaluate((e) => e === document.activeElement), 'the add box keeps focus for the next item');
  await win.locator('.todo-item', { hasText: 'Call bank' }).locator('[data-check]').click();
  d = await data(win);
  ok(d.tasks.find((t) => t.title === 'Call bank').done, 'checking an item completes it');
  ok(await win.locator('.todo-item.done', { hasText: 'Call bank' }).count() === 1, 'completed item moves to the Completed section');
  await win.evaluate(async (k) => {
    const s = __mod('store');
    s.commit((dd) => dd.tasks.push({ id: 'old1', title: 'Renew passport', date: k, done: false, doneAt: null, createdAt: Date.now() }));
  }, keyOffset(-2));
  ok((await win.locator('.todo-item.open', { hasText: 'Renew passport' }).textContent()).includes('Carried over'), 'an unfinished item from 2 days ago rolls over to today');
  await win.click('.todo-page [data-day="-1"]');
  await win.click('.todo-page [data-day="-1"]');
  ok(await win.locator('.todo-item.carried', { hasText: 'Renew passport' }).count() === 1, 'its original day shows it as moved to the next day');
  await win.click('.todo-page [data-day="today"]');
  await win.click('.todo-page [data-day="1"]');
  await addTodo('Pack gym bag');
  d = await data(win);
  ok(d.tasks.find((t) => t.title === 'Pack gym bag').date === keyOffset(1), 'items can be added to a future day');
  await win.click('.todo-page [data-day="today"]');
  ok(await win.locator('.todo-item', { hasText: 'Pack gym bag' }).count() === 0, 'a future item stays off today’s list');
  await shot(win, '15-todo');

  console.log('Reminders');
  await win.click('[data-new-rem]');
  await modal(win).locator('[name=title]').fill('Replace toothbrush head');
  ok(await modal(win).locator('[name=every]').inputValue() === '90' && await modal(win).locator('[data-quick="90|days"].on').count() === 1, 'reminder defaults to every 90 days');
  ok((await modal(win).locator('[data-preview]').textContent()).includes('in 90 days'), 'preview shows the next date, 90 days out');
  await primary(win);
  d = await data(win);
  let tb = d.reminders.find((r) => r.title === 'Replace toothbrush head');
  ok(tb && tb.every === 90 && tb.unit === 'days' && tb.repeat && tb.from === todayK, 'reminder saved: every 90 days, counting from today');
  ok((await win.locator('.rem', { hasText: 'toothbrush' }).textContent()).includes('Due in 90 days'), 'reminders list shows “Due in 90 days”');
  await win.locator('.rem', { hasText: 'toothbrush' }).locator('[data-rem-edit]').click();
  await modal(win).locator('[name=from]').fill(keyOffset(-95));
  await primary(win);
  ok(await win.locator('.todo-item.open.reminder', { hasText: 'toothbrush' }).count() === 1, 'an overdue reminder appears on today’s to-do list');
  ok((await win.locator('.todo-item.reminder', { hasText: 'toothbrush' }).textContent()).includes('5 days overdue'), 'it says how overdue it is');
  await win.waitForTimeout(600);
  ok(!(await win.locator('#alarm-root').evaluate((e) => e.classList.contains('open'))), 'saving an already-due reminder doesn’t pop an alarm');
  await win.locator('.todo-item.reminder', { hasText: 'toothbrush' }).locator('[data-check]').click();
  d = await data(win);
  tb = d.reminders.find((r) => r.id === tb.id);
  ok(tb.from === todayK && tb.history.length === 1 && tb.history[0].prevFrom === keyOffset(-95), 'marking it done restarts the 90 days from today');
  ok((await win.locator('.rem', { hasText: 'toothbrush' }).textContent()).includes('Due in 90 days'), 'next one is due in 90 days');
  await win.locator('.todo-item.done.reminder', { hasText: 'toothbrush' }).locator('[data-check]').click();
  d = await data(win);
  ok(d.reminders.find((r) => r.id === tb.id).from === keyOffset(-95), 'unchecking puts the reminder back');
  await win.locator('.todo-item.reminder', { hasText: 'toothbrush' }).locator('[data-check]').click();

  await win.evaluate(async () => {
    const s = __mod('store');
    const u = __mod('util');
    const n = new Date();
    const from = u.dateKey(new Date(n.getFullYear(), n.getMonth(), n.getDate() - 7));
    s.commit((dd) => dd.reminders.push({ id: 'water', title: 'Water the plants', every: 1, unit: 'weeks', repeat: true, from, time: Math.max(0, n.getHours() * 60 + n.getMinutes() - 1), notified: null, archived: false, history: [] }));
  });
  await win.waitForSelector('#alarm-root.open', { timeout: 3000 });
  ok((await win.locator('.ring-title').textContent()).includes('Water the plants') && await win.locator('[data-aa="rdone"]').count() === 1, 'a reminder notifies on its due day with a Mark done button');
  await shot(win, '16-reminder-ring');
  await win.click('[data-aa="rdone"]');
  d = await data(win);
  ok(d.reminders.find((r) => r.id === 'water').from === todayK, 'Mark done from the notification restarts the interval');
  await win.waitForTimeout(600);
  ok(!(await win.locator('#alarm-root').evaluate((e) => e.classList.contains('open'))), 'a reminder announces once and stays quiet after');
  const waterDue = keyOffset(7);
  await win.evaluate(async (k) => { const c = __mod('views/calendar'); const u = __mod('util'); c.cal.anchor = u.parseKey(k); c.cal.view = 'month'; }, waterDue);
  await go(win, '#calendar');
  ok(await win.locator(`.mc[data-date="${waterDue}"] .chip.reminder`, { hasText: 'Water the plants' }).count() === 1, 'the next due date shows on the month calendar');
  await win.evaluate(async () => { const c = __mod('views/calendar'); c.cal.anchor = new Date(new Date().setHours(0, 0, 0, 0)); });

  await go(win, '#today');
  ok(await win.locator('.today-page .todo-item.open', { hasText: 'Buy milk' }).count() === 1, 'Today page shows the to-do list');
  await win.fill('.today-page [data-todo-add] input', 'Take vitamins');
  await win.press('.today-page [data-todo-add] input', 'Enter');
  d = await data(win);
  ok(d.tasks.some((t) => t.title === 'Take vitamins' && t.date === todayK), 'to-dos can be added from the Today page');
  await shot(win, '17-today-todo');

  console.log('Goals');
  await go(win, '#today');
  ok(await win.locator('.quote-today').count() === 1 && (await win.locator('.quote-today').textContent()).includes('Leonardo da Vinci')
    && (await win.locator('.quote-today h2').textContent()).trim() === 'Your quote', 'Today starts with the default quote as “Your quote”');
  ok(await win.locator('.quote-today img.cimg').evaluate((i) => i.complete && i.naturalWidth === 928), 'the default quote’s picture loads');
  await go(win, '#goals');
  ok(await win.locator('.quote-card, [data-new-quote]').count() === 0, 'quotes aren’t on Goals');
  await win.locator('.toolbar [data-new-goal]').click();
  await modal(win).locator('[name=title]').fill('Run a 10K race');
  await modal(win).locator('[name=why]').fill('Feel strong and have more energy');
  await modal(win).locator('[data-date-chip="3m"]').click();
  await modal(win).locator('[name=steps]').fill('Run 3 times a week\nRun 5K without stopping\nSign up for a race');
  ok(await modal(win).locator('.clarity-pill.ok').count() === 3, 'the “clear goal” checklist lights up: specific, dated, measurable');
  await primary(win);
  d = await data(win);
  let g10k = d.goals.find((g) => g.title === 'Run a 10K race');
  const threeMonths = (() => { const x = new Date(today); x.setMonth(x.getMonth() + 3); return key(x); })();
  ok(g10k && g10k.steps.length === 3 && g10k.due === threeMonths && g10k.why.startsWith('Feel strong'), 'goal saved with its why, a date 3 months out, and 3 steps');
  const card10k = win.locator('.goal-card', { hasText: 'Run a 10K race' });
  ok((await card10k.textContent()).includes('0 of 3 steps') && (await card10k.textContent()).includes('days left'), 'card shows progress and days left');
  await card10k.locator('.step', { hasText: 'Run 3 times a week' }).locator('[data-step-check]').click();
  ok((await card10k.locator('.goal-prog-label').textContent()).includes('33%'), 'checking a step moves the progress bar to 33%');
  await card10k.locator('.step', { hasText: 'Run 5K' }).hover();
  await card10k.locator('.step', { hasText: 'Run 5K' }).locator('[data-step-today]').click();
  d = await data(win);
  const stepTask = d.tasks.find((t) => t.title === 'Run 5K without stopping');
  ok(stepTask && stepTask.goalId === g10k.id && stepTask.date === todayK, 'a step can go on today’s to-do list');
  await card10k.locator('[data-step-add] input').fill('Buy running shoes');
  await card10k.locator('[data-step-add] input').press('Enter');
  d = await data(win);
  ok(d.goals.find((g) => g.id === g10k.id).steps.length === 4, 'steps can be added right on the card');
  await go(win, '#todo');
  ok((await win.locator('.todo-item', { hasText: 'Run 5K' }).textContent()).includes('Goal: Run a 10K race'), 'the to-do shows which goal it is for');
  await win.locator('.todo-item', { hasText: 'Run 5K' }).locator('[data-check]').click();
  d = await data(win);
  ok(d.goals.find((g) => g.id === g10k.id).steps.find((s) => s.title.startsWith('Run 5K')).done, 'checking the to-do checks off the goal step');

  await go(win, '#goals');
  await win.locator('.toolbar [data-new-goal]').click();
  await modal(win).locator('[name=title]').fill('Read 24 books');
  await modal(win).locator('[data-measure="number"]').click();
  await modal(win).locator('[name=target]').fill('24');
  await modal(win).locator('[name=unit]').fill('books');
  await modal(win).locator('[data-date-chip="eoy"]').click();
  await primary(win);
  const cardBooks = win.locator('.goal-card', { hasText: 'Read 24 books' });
  for (let i = 0; i < 3; i++) await cardBooks.locator('[data-num="1"]').click();
  ok((await cardBooks.locator('.goal-prog-label span').textContent()) === '3 of 24 books' && (await cardBooks.locator('.goal-prog-label b').textContent()) === '13%','a number goal counts up: 3 of 24 books, 13%');
  await shot(win, '18-goals');
  await cardBooks.locator('[data-num-set]').click();
  await modal(win).locator('[name=current]').fill('24');
  await primary(win);
  ok(await cardBooks.locator('.goal-finish.ready').count() === 1, 'reaching the target offers to mark the goal achieved');
  await cardBooks.locator('[data-achieve]').click();
  d = await data(win);
  ok(d.goals.find((g) => g.title === 'Read 24 books').status === 'achieved', 'goal marked achieved');
  ok(await win.locator('.goal-card', { hasText: 'Read 24 books' }).count() === 0, 'achieved goals leave the active list');
  await win.click('[data-tab="achieved"]');
  ok((await win.locator('.goal-card.achieved', { hasText: 'Read 24 books' }).textContent()).includes('Achieved'), 'and are kept under Achieved');
  await win.click('[data-tab="active"]');
  await win.evaluate(async (k) => { const c = __mod('views/calendar'); const u = __mod('util'); c.cal.anchor = u.parseKey(k); c.cal.view = 'month'; }, threeMonths);
  await go(win, '#calendar');
  ok(await win.locator(`.mc[data-date="${threeMonths}"] .goal-chip`, { hasText: 'Run a 10K race' }).count() === 1, 'the goal’s target date shows on the month calendar');
  await win.evaluate(async () => { const c = __mod('views/calendar'); c.cal.anchor = new Date(new Date().setHours(0, 0, 0, 0)); });

  console.log('Study: making a deck');
  await go(win, '#cards');
  ok((await win.locator('.nav-item[data-view="cards"]').textContent()).trim() === 'Study' && (await win.locator('.fc-page h1').textContent()) === 'Study', 'the sidebar and page are called Study');
  ok(await win.locator('.fc-empty').count() === 1 && (await win.locator('.fc-empty h3').textContent()) === 'Make your first deck' && (await win.locator('.toolbar [data-new-set]').textContent()).includes('New deck'), 'Study starts with an empty state that explains decks');
  // A set started and abandoned with nothing in it disappears.
  await win.locator('.toolbar [data-new-set]').click();
  await go(win, '#today');
  await go(win, '#cards');
  ok((await data(win)).decks.length === 0, 'an empty new deck is discarded when you leave it');
  await win.locator('.toolbar [data-new-set]').click();
  ok(await win.waitForFunction(() => document.activeElement?.matches('[data-set-title]'), null, { timeout: 2000 }).then(() => true, () => false), 'New deck opens the editor with the title ready to type');
  await win.fill('[data-set-title]', 'Spanish basics');
  await win.fill('[data-set-desc]', 'Week 1 vocabulary');
  const pairs = [['hola', 'hello'], ['gracias', 'thank you'], ['perro', 'dog']];
  for (let i = 0; i < 3; i++) {
    const row = win.locator('.fc-edit-row').nth(i);
    await row.locator('[data-term]').fill(pairs[i][0]);
    await row.locator('[data-def]').fill(pairs[i][1]);
  }
  await win.locator('.fc-edit-row').nth(2).locator('[data-def]').press('Tab');
  ok(await win.locator('.fc-edit-row').count() === 4 && await win.locator('.fc-edit-row').nth(3).locator('[data-term]').evaluate((e) => e === document.activeElement), 'Tab in the last definition adds a new card and moves to it');
  await win.keyboard.type('gato');
  await win.keyboard.press('Tab');
  await win.keyboard.type('cat');
  await win.click('[data-import]');
  await modal(win).locator('[name=text]').fill('agua - water\nlibro: book\n\nnot a card');
  ok((await modal(win).locator('[data-count]').textContent()) === '2 cards found', 'pasting a list previews how many cards it found');
  await primary(win);
  let sp = (await data(win)).decks[0];
  ok(sp.title === 'Spanish basics' && sp.cards.length === 6 && sp.cards[3].term === 'gato' && sp.cards[5].def === 'book', 'the deck saves as you type, including imported cards');
  await win.click('[data-done]');
  ok(await win.locator('.fc-set-page h1').textContent() === 'Spanish basics' && await win.locator('.fc-row').count() === 6, 'Done opens the deck with its 6 cards');
  ok((await win.locator('.fc-stage').first().textContent()).includes('6') && (await win.locator('.fc-stage').first().textContent()).includes('Not studied'), 'all 6 start as Not studied');
  await shot(win, '26-cards-set');

  console.log('Study: Learn');
  const sesQ = () => win.evaluate(async () => { const m = __mod('views/cards'); const s = m.fc.session; return s && s.q && !s.answered ? JSON.parse(JSON.stringify(s.q)) : null; });
  const answerQ = async (correct = true, typed = null) => {
    const q = await sesQ();
    if (!q) return null;
    if (q.type === 'choice') {
      const idx = correct ? q.options.findIndex((o) => o.key === q.answerKey) : q.options.findIndex((o) => o.key !== q.answerKey);
      await win.keyboard.press(String(idx + 1));
    } else {
      await win.fill('[data-answer]', typed ?? (correct ? q.answer : 'zzz'));
      await win.press('[data-answer]', 'Enter');
    }
    await win.waitForTimeout(80);
    return q;
  };
  const next = async () => { await win.keyboard.press('Enter'); await win.waitForTimeout(60); };
  await win.click('[data-learn]');
  let q1 = await sesQ();
  ok(q1 && q1.type === 'choice' && q1.options.length === 4 && q1.options.some((o) => o.text === q1.answer && o.key === q1.answerKey) && q1.prompt === 'hola', 'Learn starts with multiple choice: a term and 4 definitions, in your card order');
  await shot(win, '27-learn-choice');
  await answerQ(true);
  ok(await win.locator('.learn-opt.right').count() === 1 && await win.locator('.learn-fb.right').count() === 1, 'a right answer turns green');
  await win.waitForTimeout(1300);
  ok((await sesQ())?.cardId !== q1.cardId, 'and moves on by itself');
  sp = (await data(win)).decks[0];
  ok(sp.cards.find((c) => c.id === q1.cardId).stage === 1, 'the card moves up to Still learning');
  const q2 = await answerQ(false);
  ok(await win.locator('.learn-opt.wrong').count() === 1 && await win.locator('.learn-opt.right').count() === 1 && (await win.locator('.learn-fb.wrong').textContent()).includes('come back later'), 'a wrong answer shows the right one and says it will come back');
  ok(await win.evaluate(async () => __mod('views/cards').fc.session.queue.length) === 7, 'the missed card is added to the end of the round');
  await next();
  let guard = 0;
  while (!(await win.locator('.learn-done').count()) && guard++ < 20) { await answerQ(true); await next(); }
  ok((await win.locator('.learn-done h2').textContent()) === 'Round 1 done' && (await win.locator('.learn-done > p').textContent()).includes('6 of 7'), 'the round ends with a summary (6 of 7 right)');
  sp = (await data(win)).decks[0];
  ok(sp.cards.find((c) => c.id === q2.cardId).stage === 2 && sp.cards.find((c) => c.id === q2.cardId).wrong === 1, 'the missed card dropped to Still learning, then the right retry moved it up one stage');
  // Keep studying until everything is mastered; the "almost done" stage asks you to type.
  let sawWritten = false, sawTypo = false, rounds = 1;
  while (!(await win.locator('.learn-done h2', { hasText: 'mastered' }).count()) && rounds < 12) {
    await win.click('[data-continue]');
    rounds++;
    guard = 0;
    while (!(await win.locator('.learn-done').count()) && guard++ < 20) {
      const q = await sesQ();
      if (q && q.type === 'written') {
        sawWritten = true;
        if (!sawTypo && q.answer === 'thank you') {
          await answerQ(true, 'Thnak you');
          sawTypo = (await win.locator('.learn-fb.right').textContent()).includes('Watch the spelling');
          await shot(win, '28-learn-typo');
          await next();
          continue;
        }
      }
      await answerQ(true);
      await next();
    }
  }
  sp = (await data(win)).decks[0];
  const tomorrowK = keyOffset(1);
  ok(sawWritten, 'cards that are almost done must be typed from memory');
  ok(sawTypo, 'a small typo still counts, with a “watch the spelling” note');
  ok(sp.cards.every((c) => c.stage === 3 && c.due === tomorrowK), `after ${rounds} rounds every card is Mastered and scheduled for review tomorrow`);
  ok(await win.locator('.learn-done h2').textContent() === 'You mastered this deck!', 'mastering the deck gets a celebration');
  await win.click('.learn-done [data-exit]');
  ok((await win.locator('.fc-progress .card-head').textContent()).includes('next review tomorrow'), 'the deck says when the next review is');

  console.log('Study: spaced review');
  await win.evaluate(async (k) => { const s = __mod('store'); s.commit((dd) => { dd.decks[0].cards[0].due = k; dd.decks[0].cards[1].due = k; }); }, todayK);
  ok(!(await win.locator('.nav-item[data-view="cards"] .nav-badge').count()), 'no number on Study in the sidebar (the user asked for it gone)');
  ok((await win.locator('[data-learn]').textContent()).includes('Review 2 due'), 'the deck offers to review the 2 due cards');
  await win.click('[data-learn]');
  let rq = await sesQ();
  ok(rq.review && rq.type === 'written' && await win.locator('.learn-tag.review').count() === 1, 'reviews are typed from memory and labeled Spaced review');
  await answerQ(true);
  sp = (await data(win)).decks[0];
  let rc = sp.cards.find((c) => c.id === rq.cardId);
  ok(rc.stage === 3 && rc.level === 1 && rc.due === keyOffset(3), 'a correct review waits longer: next one in 3 days');
  await next();
  rq = await sesQ();
  await answerQ(false, 'no idea');
  await shot(win, '28-learn-written-wrong');
  ok(await win.locator('[data-override]').count() === 1 && await win.locator('.lw-given').count() === 1, 'a wrong typed answer shows yours next to the right one, with “I was right”');
  await win.click('[data-override]');
  sp = (await data(win)).decks[0];
  rc = sp.cards.find((c) => c.id === rq.cardId);
  ok(rc.stage === 3 && rc.due === keyOffset(3), '“I was right” counts it as correct');
  ok(await win.locator('.learn-done').count() === 1, 'the review round is done');
  await win.evaluate(async (k) => { const s = __mod('store'); s.commit((dd) => { dd.decks[0].cards[2].due = k; }); }, todayK);
  await win.click('.learn-done [data-exit]');
  await win.click('[data-learn]');
  rq = await sesQ();
  await answerQ(false);
  await next();
  sp = (await data(win)).decks[0];
  rc = sp.cards.find((c) => c.id === rq.cardId);
  ok(rc.stage === 1 && rc.due === null, 'missing a review sends the card back to Still learning');
  await win.keyboard.press('Escape');
  ok(await win.locator('.fc-set-page').count() === 1, 'Esc leaves the study session');

  console.log('Study: flip cards');
  await win.click('[data-flip]');
  ok((await win.locator('.flip-face.front').textContent()).includes('hola'), 'Flashcards shows the term first');
  await win.keyboard.press('Space');
  ok(await win.locator('.flip-card.flipped').count() === 1, 'Space flips the card');
  await shot(win, '29-flip');
  await win.keyboard.press('ArrowRight');
  ok((await win.locator('.flip-count').textContent()) === '2 / 6' && !(await win.locator('.flip-card.flipped').count()) && (await win.locator('.flip-face.front').textContent()).includes('gracias'), '→ goes to the next card, front side up');
  await win.keyboard.press('Escape');
  await win.click('[data-set-menu]');
  await win.locator('.menu-item', { hasText: 'Answer with the term' }).click();
  await win.click('[data-learn]');
  q1 = await sesQ();
  ok(q1 && pairs.concat([['gato', 'cat'], ['agua', 'water'], ['libro', 'book']]).some(([t, def]) => q1.prompt === def && q1.answer === t), 'you can switch a deck to show the definition and answer with the term');
  await win.keyboard.press('Escape');
  ok(await win.evaluate(async () => {
    const f = __mod('flashcards');
    return f.gradeTyped('Thank you!', 'thank you') === 'exact' && f.gradeTyped('mitocondria', 'mitochondria') === 'typo' && f.gradeTyped('thnak you', 'thank you') === 'typo'
      && f.gradeTyped('dog', 'cat') === 'wrong' && f.gradeTyped('ser', 'ser / estar') === 'exact' && f.gradeTyped('cafe', 'café') === 'exact' && f.gradeTyped('', 'x') === 'wrong';
  }), 'typed answers ignore case, punctuation and accents, accept “a / b” alternatives, and forgive small typos');

  console.log('Study: Test');
  await win.click('[data-set-menu]');
  await win.locator('.menu-item', { hasText: 'Answer with the definition' }).click();
  const allPairs = pairs.concat([['gato', 'cat'], ['agua', 'water'], ['libro', 'book']]);
  const progressBefore = JSON.stringify((await data(win)).decks[0].cards);
  ok(await win.locator('.study-mode').count() === 3 && (await win.locator('[data-flip]').textContent()).includes('Flashcards') && (await win.locator('[data-learn]').textContent()).includes('spaced repetition')
    && (await win.locator('[data-test]').textContent()).includes('Multiple choice on all 6 cards'), 'a deck offers three ways to study: Flashcards, Learn (spaced repetition) and Test');
  await shot(win, '29a-study-modes');
  const tst = () => win.evaluate(async () => __mod('views/cards').fc.test);
  const pickT = async (right) => {
    const t = await tst();
    const i = t.q.options.findIndex((o) => (right ? o.key === t.q.answerKey : o.key !== t.q.answerKey));
    await win.keyboard.press(String(i + 1));
    await win.waitForTimeout(80);
    return t;
  };
  await win.click('[data-test]');
  const t0 = await tst();
  ok(t0 && t0.total === 6 && t0.q.type === 'choice' && t0.q.options.length === 4 && t0.q.options.filter((o) => o.key === t0.q.answerKey).length === 1 && new Set(t0.q.options.map((o) => o.key)).size === 4,
    'Test asks every card as multiple choice: 4 different answers, exactly one right');
  ok(allPairs.some(([t, df]) => t0.q.prompt === t && t0.q.answer === df) && t0.q.options.every((o) => allPairs.some(([, df]) => df === o.text)), 'the wrong answers come from the deck’s other cards');
  ok(await win.locator('.test-opt').count() === 4 && (await win.locator('.test-progress small').textContent()) === 'Question 1 of 6' && (await win.locator('.test-score').textContent()).includes('0'), 'answers show as 4 colored tiles, with “Question 1 of 6” and the score');
  await shot(win, '29b-test-question');
  await win.locator('.test-opt').nth(t0.q.options.findIndex((o) => o.key === t0.q.answerKey)).click();
  ok(await win.locator('.test-opt.right.picked').count() === 1 && await win.locator('.learn-fb.right').count() === 1 && (await tst()).right === 1 && (await win.locator('.test-score b').textContent()) === '1', 'clicking the right answer turns it green and scores a point');
  await win.waitForTimeout(1300);
  ok((await tst()).idx === 1 && (await win.locator('.test-progress small').textContent()) === 'Question 2 of 6', 'and moves on by itself');
  const t1 = await pickT(false);
  ok(await win.locator('.test-opt.wrong.picked').count() === 1 && await win.locator('.test-opt.right').count() === 1 && await win.locator('.test-opt.dim').count() === 2 && (await win.locator('.learn-fb.wrong').textContent()).includes(t1.q.answer), 'a wrong answer (key 1–4) turns red and shows the right one');
  await shot(win, '29c-test-wrong');
  await win.waitForTimeout(1300);
  ok((await tst()).idx === 1, 'after a wrong answer it waits for you');
  await win.keyboard.press('Enter');
  ok((await tst()).idx === 2 && (await win.locator('.test-opt[disabled]').count()) === 0, 'Enter goes on to the next question');
  for (let k = 0; k < 4; k++) { await pickT(true); await win.keyboard.press('Enter'); await win.waitForTimeout(60); }
  let tt = await tst();
  ok(tt.done && tt.right === 5 && tt.answered === 6 && new Set(tt.results.map((r) => r.cardId)).size === 6, 'every card is asked exactly once');
  ok((await win.locator('.test-ring b').textContent()) === '83%' && (await win.locator('.test-results > p').textContent()).includes('5 of 6 correct') && (await win.locator('.test-progress small').textContent()) === 'Finished', 'the results show the score: 83%, 5 of 6');
  ok(await win.locator('.tm-row').count() === 1 && (await win.locator('.tm-row').textContent()).includes(t1.q.answer) && (await win.locator('.tm-row .tm-prompt').textContent()) === t1.q.prompt
    && (await win.locator('.tm-row .tm-given').textContent()).includes(tt.results[1].given), 'the missed card is listed with the right answer and what you picked');
  await shot(win, '29d-test-results');
  const afterTest = (await data(win)).decks[0];
  ok(JSON.stringify(afterTest.cards) === progressBefore, 'a Test never changes Learn progress');
  ok(afterTest.lastTest && afterTest.lastTest.right === 5 && afterTest.lastTest.total === 6, 'the score is saved on the deck');
  ok(await win.locator('[data-retake-missed]').evaluate((e) => e === document.activeElement), 'Retake missed is ready (Enter)');
  await win.keyboard.press('Enter');
  tt = await tst();
  ok(tt.missedOnly && tt.total === 1 && tt.q.cardId === t1.q.cardId && tt.done === false, 'Retake missed asks only the missed card');
  await pickT(true);
  await win.waitForTimeout(1300);
  tt = await tst();
  ok(tt.done && (await win.locator('.test-ring b').textContent()) === '100%' && (await win.locator('.test-results h2').textContent()) === 'Perfect score!' && await win.locator('[data-retake-missed]').count() === 0, 'getting it right this time is a perfect score');
  ok((await data(win)).decks[0].lastTest.right === 5, 'retaking only the missed cards keeps the full test’s score');
  await win.click('[data-retake]');
  tt = await tst();
  ok(tt.total === 6 && !tt.missedOnly && tt.answered === 0, 'Retake test starts over with every card');
  await pickT(true);
  await go(win, '#today');
  await win.waitForTimeout(1300);
  await go(win, '#cards');
  tt = await tst();
  ok(await win.locator('.test-card').count() === 1 && tt.answered === 1, 'a Test in progress is kept when you switch pages');
  await win.keyboard.press('Escape');
  ok(await win.locator('.fc-set-page').count() === 1 && (await tst()) === null, 'Esc ends the test');
  ok((await win.locator('[data-test]').textContent()).includes('last score 83%'), 'the deck shows the last test score');
  ok(JSON.stringify((await data(win)).decks[0].cards) === progressBefore, 'Learn progress is still untouched');
  await win.evaluate(async () => { const s = __mod('store'); s.commit((dd) => { dd.decks.push({ id: 'tiny', title: 'Tiny', description: '', color: 2, answerWithTerm: false, createdAt: Date.now(), cards: [{ id: 'tc1', term: 'one', def: 'uno', stage: 0, level: -1, due: null, seen: 0, right: 0, wrong: 0, last: null }] }); }); });
  await win.click('[data-back]');
  await win.click('[data-open-set="tiny"]');
  ok(await win.locator('[data-test]').isDisabled() && (await win.locator('[data-test]').textContent()).includes('Needs 2'), 'a deck with one card can’t be tested yet, and says why');
  await win.evaluate(async () => { const s = __mod('store'); s.commit((dd) => { dd.decks.find((x) => x.id === 'tiny').cards.push({ id: 'tc2', term: 'two', def: 'dos', stage: 0, level: -1, due: null, seen: 0, right: 0, wrong: 0, last: null }); }); });
  await win.click('[data-test]');
  tt = await tst();
  ok(tt && tt.total === 2 && tt.q.options.length === 2, 'with two cards the Test has 2 choices per question');
  await win.keyboard.press('Escape');
  await win.evaluate(async () => { const s = __mod('store'); s.commit((dd) => { dd.decks = dd.decks.filter((x) => x.id !== 'tiny'); }); });

  console.log('Study: scratchpad');
  await go(win, '#cards');
  await win.locator('[data-open-set]').first().click();
  const memo = 'ser = permanent, estar = temporary (DOCTOR / PLACE)';
  ok(await win.locator('.fc-notes textarea[data-notes]').count() === 1 && (await win.locator('[data-notes]').inputValue()) === '', 'each deck has a scratchpad, empty to start');
  await win.fill('[data-notes]', memo);
  await win.waitForTimeout(100);
  ok((await data(win)).decks[0].notes === memo, 'the scratchpad saves as you type');
  await go(win, '#today');
  await go(win, '#cards');
  ok((await win.locator('[data-notes]').inputValue()) === memo, 'and is still there when you come back');
  await shot(win, '29e-scratchpad');

  console.log('Study: Learn styles and marking answers right');
  await win.evaluate(async () => { const s = __mod('store'); s.commit((dd) => { for (const c of dd.decks[0].cards) Object.assign(c, { stage: 1, level: -1, due: null, right: 0, wrong: 0 }); }); });
  ok((await win.locator('[data-learn] .sm-style').textContent()) === 'Mixed · 7 per round', 'the Learn tile shows how Learn goes through the deck');
  await win.click('[data-learn-options]');
  ok(await modal(win).locator('[name=questions]').count() === 4 && await modal(win).locator('[name=questions][value=mixed]').isChecked(), 'Learn options offer 4 question styles, Mixed by default');
  await shot(win, '29f-learn-options');
  await modal(win).locator('[name=questions][value=typed]').check();
  await modal(win).locator('[name=round]').selectOption('5');
  await modal(win).locator('[name=order]').selectOption('random');
  await primary(win);
  const lstyle = (await data(win)).decks[0].learn;
  ok(lstyle && lstyle.questions === 'typed' && lstyle.round === 5 && lstyle.order === 'random' && lstyle.retry === true, 'the chosen style is saved on the deck');
  ok((await win.locator('[data-learn] .sm-style').textContent()) === 'Typing · 5 per round · shuffled', 'and shown on the Learn tile');
  await win.click('[data-learn]');
  const lq = await sesQ();
  ok(lq.type === 'written' && (await win.evaluate(async () => __mod('views/cards').fc.session.queue.length)) === 5, 'Typing: even cards still being learned are typed, 5 per round');
  await answerQ(false, 'no clue');
  await next();
  guard = 0;
  while (!(await win.locator('.learn-done').count()) && guard++ < 20) { await answerQ(true); await next(); }
  const missedCard = async () => (await data(win)).decks[0].cards.find((c) => c.id === lq.cardId);
  let mc = await missedCard();
  ok(mc.stage === 2 && mc.wrong === 1 && mc.right === 1, 'the missed card came back and was answered right: Almost done, 1 wrong');
  ok(await win.locator('.learn-done .tm-row').count() === 1 && (await win.locator('.tm-row .tm-given').textContent()).includes('no clue') && (await win.locator('.tm-row .tm-right').textContent()).includes(lq.answer)
    && (await win.locator('.learn-done > p.muted').textContent()).includes('5 of 6'), 'the round summary lists the miss: what you typed and the answer');
  await win.click('.tm-row [data-mark]');
  mc = await missedCard();
  ok(mc.stage === 3 && mc.wrong === 0 && mc.right === 2 && mc.due === keyOffset(1), 'Mark right re-scores the card as if you’d got it: Mastered, review tomorrow');
  ok(await win.locator('.tm-row.marked .tm-marked').count() === 1 && (await win.locator('.learn-done > p.muted').textContent()).includes('6 of 6'), 'the summary shows it as marked right and counts it');
  await shot(win, '29g-learn-marked-right');
  await win.click('.tm-row [data-unmark]');
  mc = await missedCard();
  ok(mc.stage === 2 && mc.wrong === 1 && mc.due === null && await win.locator('.tm-row [data-mark]:not([data-unmark])').count() === 1, 'Undo puts it back the way it was graded');
  await win.click('.tm-row [data-mark]');
  ok((await missedCard()).stage === 3, 'and it can be marked right again');
  await win.click('[data-continue]');
  await win.click('.learn-top [data-learn-options]');
  await modal(win).locator('[name=questions][value=self]').check();
  await primary(win);
  const sq = await sesQ();
  ok(sq && sq.type === 'self' && await win.locator('[data-reveal]').count() === 1 && (await data(win)).decks[0].learn.questions === 'self' && (await win.locator('.learn-tag').textContent()) === 'Grade yourself', 'changing the style during Learn starts a fresh round in it (here: flip and grade yourself)');
  await win.click('.learn-top [data-notes-open]');
  ok((await modal(win).locator('[name=notes]').inputValue()) === memo, 'the scratchpad opens from inside Learn');
  await modal(win).locator('[name=notes]').press('End');
  await win.keyboard.type(' 1234');
  await win.waitForTimeout(100);
  ok((await data(win)).decks[0].notes === memo + ' 1234' && !(await win.evaluate(async () => __mod('views/cards').fc.session.answered)), 'typing in it saves, and number keys there don’t answer the question');
  await win.keyboard.press('Escape');
  await win.waitForTimeout(250);
  ok(await win.locator('.modal').count() === 0 && await win.locator('.learn-card [data-reveal]').count() === 1 && (await win.evaluate(async () => !!__mod('views/cards').fc.session)), 'Esc closes the scratchpad and leaves you in Learn');
  await win.keyboard.press('Enter');
  await win.click('[data-self="no"]');
  ok(await win.locator('.learn-fb.wrong').count() === 1, '“Not yet” counts as a miss');
  await win.keyboard.press('Escape');
  await win.click('[data-test]');
  ok((await tst()).q.type === 'choice', 'Test stays multiple choice whatever the Learn style');
  await pickT(false);
  await win.keyboard.press('Enter');
  for (let k = 0; k < 5; k++) { await pickT(true); await win.keyboard.press('Enter'); await win.waitForTimeout(60); }
  ok((await win.locator('.test-ring b').textContent()) === '83%' && (await data(win)).decks[0].lastTest.right === 5, 'a test with one miss: 83%');
  await win.click('.test-results [data-tmark]');
  ok((await win.locator('.test-ring b').textContent()) === '100%' && (await data(win)).decks[0].lastTest.right === 6 && await win.locator('[data-retake-missed]').count() === 0 && (await tst()).results.filter((r) => r.correct).length === 6,
    'a missed test question can be marked right too: the score and saved score update');
  await win.click('.test-results [data-unmark]');
  ok((await win.locator('.test-ring b').textContent()) === '83%' && (await data(win)).decks[0].lastTest.right === 5, 'and unmarked again');
  await win.keyboard.press('Escape');
  await go(win, '#cards');
  await win.click('[data-back]').catch(() => {});
  await go(win, '#cards');
  ok((await win.locator('.fc-set[data-open-set]').first().textContent()).includes('Spanish basics'), 'the deck list shows each deck with its progress');
  await shot(win, '30-cards-list');

  console.log('Timer until a clock time');
  await go(win, '#timers');
  const hhmm = (dt) => `${pad(dt.getHours())}:${pad(dt.getMinutes())}`;
  await win.click('[data-cmode="until"]');
  const shown = await win.locator('[data-until-time]').inputValue();
  const nowD = new Date();
  ok([hhmm(nowD), hhmm(new Date(nowD - 60000))].includes(shown), `switching to End time fills in the current time (${shown})`);
  ok(await win.locator('[data-custom]').isHidden() && await win.locator('[data-until-form]').isVisible(), 'the hr / min / sec boxes give way to a time box');
  ok((await win.locator('[data-now-clock]').textContent()).length >= 7, 'a live clock shows the time now');
  await win.click('[data-until-form] button[type=submit]');
  ok((await win.locator('.start-card [data-err]').textContent()).includes('later than now') && !(await data(win)).timers.some((t) => (t.label || '').startsWith('Until')), 'starting at the current minute asks for a later time instead of a 24-hour timer');
  const in30 = new Date(Date.now() + 30 * 60000);
  await win.fill('[data-until-time]', hhmm(in30));
  const hint30 = await win.locator('[data-until-hint]').textContent();
  ok(/Rings at .* in (29m|30m)/.test(hint30), `the hint says when it rings and how long until then (“${hint30}”)`);
  await win.fill('.start-card [data-label]', 'Leave for the gym');
  await win.click('[data-until-form] button[type=submit]');
  d = await data(win);
  const target30 = new Date(in30); target30.setSeconds(0, 0);
  const gym = d.timers.find((t) => t.label === 'Leave for the gym');
  ok(gym && Math.abs(gym.endAt - target30.getTime()) < 1500, 'the timer ends exactly at that clock time');
  ok(await win.locator('[data-until-form]').isVisible(), 'End time mode stays selected after starting');
  ok(await win.locator('[data-until-time]').inputValue() === hhmm(in30) && /Rings at/.test(await win.locator('[data-until-hint]').textContent()), 'the chosen time and its hint stay put after the page refreshes');
  const ago = new Date(Date.now() - 60 * 60000);
  await win.fill('[data-until-time]', hhmm(ago));
  ok((await win.locator('[data-until-hint]').textContent()).includes('tomorrow'), 'a time that already passed today rings tomorrow');
  await win.click('[data-until-form] button[type=submit]');
  d = await data(win);
  const tmr = d.timers.find((t) => t.label && t.label.startsWith('Until '));
  ok(tmr && tmr.endAt - Date.now() > 22 * 3600000, `without a label the timer is named after its time (“${tmr && tmr.label}”)`);
  ok((await win.locator('.timer-card', { hasText: tmr.label }).textContent()).includes('Ends tomorrow'), 'its card says it ends tomorrow');
  await shot(win, '25-timer-until');
  await win.evaluate(async () => {
    const s = __mod('store');
    s.commit((dd) => { dd.timers = dd.timers.filter((t) => t.label !== 'Leave for the gym' && !(t.label || '').startsWith('Until ')); });
  });
  await win.click('[data-cmode="length"]');
  ok(await win.locator('[data-custom]').isVisible() && await win.locator('[data-until-form]').isHidden(), 'switching back shows hr / min / sec again');

  console.log('Moving goals around');
  await go(win, '#goals');
  await win.locator('.toolbar [data-new-goal]').click();
  await modal(win).locator('[name=title]').fill('Learn Spanish');
  await modal(win).locator('[data-measure="none"]').click();
  await primary(win);
  const goalOrder = async () => win.locator('.goal-grid .goal-card .goal-title').allTextContents();
  ok(JSON.stringify(await goalOrder()) === JSON.stringify(['Learn Spanish', 'Run a 10K race']), 'a new goal is added at the top');
  const dragTo = async (from, to) => {
    const a = await from.boundingBox(), b = await to.boundingBox();
    await win.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
    await win.mouse.down();
    await win.mouse.move(a.x + a.width / 2 + 6, a.y + a.height / 2 + 6, { steps: 3 });
    await win.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 12 });
    await win.mouse.up();
    await win.waitForTimeout(200);
  };
  await dragTo(win.locator('.goal-card', { hasText: 'Run a 10K race' }).locator('[data-goal-grip]'), win.locator('.goal-card', { hasText: 'Learn Spanish' }));
  ok(JSON.stringify(await goalOrder()) === JSON.stringify(['Run a 10K race', 'Learn Spanish']), 'dragging a goal by its handle moves it');
  d = await data(win);
  ok(d.goals.filter((g) => g.status !== 'achieved').map((g) => g.title).join() === 'Run a 10K race,Learn Spanish', 'the new order is saved');
  await win.locator('.goal-card', { hasText: 'Run a 10K race' }).locator('[data-goal-menu]').click();
  await win.locator('.menu-item', { hasText: 'Move down' }).click();
  ok(JSON.stringify(await goalOrder()) === JSON.stringify(['Learn Spanish', 'Run a 10K race']), 'the goal menu can move a goal up or down too');
  const card10 = win.locator('.goal-card', { hasText: 'Run a 10K race' });
  await card10.locator('.step', { hasText: 'Buy running shoes' }).hover();
  await dragTo(card10.locator('.step', { hasText: 'Buy running shoes' }).locator('[data-step-grip]'), card10.locator('.step', { hasText: 'Run 3 times a week' }));
  d = await data(win);
  ok(d.goals.find((g) => g.title === 'Run a 10K race').steps[0].title === 'Buy running shoes', 'steps inside a goal can be dragged into a new order');
  await win.locator('.goal-card', { hasText: 'Learn Spanish' }).locator('[data-goal-grip]').click();
  ok(JSON.stringify(await goalOrder()) === JSON.stringify(['Learn Spanish', 'Run a 10K race']), 'just clicking the handle doesn’t move anything');

  console.log('Any color');
  await win.locator('.goal-card', { hasText: 'Learn Spanish' }).locator('[data-goal-menu]').click();
  await win.locator('.menu-item', { hasText: 'Edit goal' }).click();
  await modal(win).locator('[data-swatch-add]').click();
  ok(await win.locator('.cpick').count() === 1, 'the + swatch opens a color picker');
  await win.locator('.cpick .cp-hex').fill('#8a2be2');
  await shot(win, '24-color-picker');
  await win.locator('.cpick [data-cp-done]').click();
  ok(await win.locator('.cpick').count() === 0 && await modal(win).count() === 1, 'Done closes the picker and keeps the dialog open');
  ok(await modal(win).locator('[data-swatches] input:checked').inputValue() === '#8a2be2', 'the picked color becomes the selected swatch');
  await primary(win);
  d = await data(win);
  ok(d.goals.find((g) => g.title === 'Learn Spanish').color === '#8a2be2', 'a goal can have any color');
  ok(await win.locator('.goal-card', { hasText: 'Learn Spanish' }).evaluate((e) => getComputedStyle(e).borderTopColor) === 'rgb(138, 43, 226)', 'the card shows that exact color');
  await win.locator('.toolbar [data-new-goal]').click();
  await modal(win).locator('[name=title]').fill('Drink more water');
  await modal(win).locator('[data-swatch-add]').click();
  ok(await win.locator('.cpick [data-cp-hex="#8a2be2"]').count() === 1, 'colors you used before are offered under “Your colors”');
  const sv = await win.locator('.cpick [data-cp-sv]').boundingBox();
  await win.mouse.click(sv.x + sv.width * 0.8, sv.y + sv.height * 0.2);
  await win.locator('.cpick [data-cp-hue]').fill('200');
  await win.locator('.cpick [data-cp-hue]').dispatchEvent('input');
  const picked = await win.locator('.cpick .cp-hex').inputValue();
  ok(/^#[0-9a-f]{6}$/.test(picked) && picked !== '#8a2be2', `the shade square and hue bar pick a color (${picked})`);
  await win.keyboard.press('Escape');
  ok(await win.locator('.cpick').count() === 0 && await modal(win).count() === 1, 'Esc closes just the picker');
  await primary(win);
  d = await data(win);
  ok(d.goals.find((g) => g.title === 'Drink more water').color === picked, 'and that color is saved');
  await win.locator('.goal-card', { hasText: 'Drink more water' }).locator('[data-goal-menu]').click();
  await win.locator('.menu-item', { hasText: 'Edit goal' }).click();
  await modal(win).locator('[data-swatch-add]').click();
  await win.locator('.cpick [data-cp-pal="5"]').click();
  ok(await modal(win).locator('[data-swatches] input:checked').inputValue() === '5', 'the picker also offers the standard palette');
  await primary(win);
  ok((await data(win)).goals.find((g) => g.title === 'Drink more water').color === 5, 'switching back to a palette color works');

  await win.evaluate(async () => {
    const s = __mod('store');
    s.commit((dd) => { dd.routines.find((r) => r.title === 'Work').color = '#c71585'; });
  });
  await go(win, '#calendar');
  await win.click('[data-view="week"]');
  ok(await win.locator('.ev', { hasText: 'Work' }).first().evaluate((e) => getComputedStyle(e).borderLeftColor) === 'rgb(199, 21, 133)', 'calendar blocks show custom colors');
  await win.locator('.ev', { hasText: 'Work' }).first().click();
  await win.waitForTimeout(150);
  ok(await modal(win).locator('[data-swatches] input:checked').inputValue() === '#c71585', 'the block editor shows the block’s custom color selected');
  await modal(win).locator('[data-x]').click();
  await win.waitForTimeout(150);

  await go(win, '#trackers');
  await win.locator('.tcard', { hasText: 'Commute' }).locator('[data-menu]').click();
  await win.locator('.menu-item', { hasText: 'Edit tracker' }).click();
  await modal(win).locator('[data-phase-color="1"]').click();
  await win.locator('.cpick .cp-hex').fill('#00aa88');
  await win.locator('.cpick [data-cp-done]').click();
  await primary(win);
  d = await data(win);
  ok(d.trackers.find((t) => t.name === 'Commute').phaseColors[1] === '#00aa88', 'each stopwatch interval can have its own color');
  ok(await win.evaluate(async () => { const u = __mod('util'); return u.inkOn('#ffff66') === '#1d1d1f' && u.inkOn('#202060') === '#fff'; }), 'text on very light custom colors switches to dark so it stays readable');

  console.log('Timers and stopwatches that log to a tracker');
  {
    await win.evaluate(async () => { const s = __mod('store'); s.commit((dd) => {
      dd.trackers.push({ id: 'fast', name: 'Fasting', type: 'stopwatch', phases: ['Duration'], phaseColors: [5], color: 5, images: [], running: null, createdAt: Date.now() });
      dd.trackers.push({ id: 'water', name: 'Drank water', type: 'tap', phases: ['Duration'], phaseColors: [0], color: 0, images: [], running: null, createdAt: Date.now() });
      dd.trackers.push({ id: 'twostep', name: 'Two step', type: 'stopwatch', phases: ['A', 'B'], phaseColors: [0, 1], color: 1, images: [], running: null, createdAt: Date.now() });
    }); });
    const entriesOf = async (id) => (await data(win)).entries.filter((e) => e.trackerId === id);
    // Make one timer run out now (other tests' timers keep running).
    const endRunning = (id) => win.evaluate(async (tid) => { __mod('store').poke((d) => { const t = d.timers.find((x) => x.id === tid); if (t.state === 'running') t.endAt = Date.now() - 5; }); }, id);
    // Wait until this timer is the one ringing (the overlay may still be open from before).
    const ringing = async (id) => {
      for (let i = 0; i < 60; i++) {
        if ((await data(win)).timers.find((t) => t.id === id)?.state === 'ringing') return;
        await win.waitForTimeout(50);
      }
      throw new Error(`timer ${id} never rang`);
    };
    await go(win, '#timers');
    await win.click('[data-cmode="length"]');
    const opts = await win.locator('[data-timer-tracker] option').allTextContents();
    ok(opts[0] === 'Don’t log anything' && opts.includes('Fasting (its length)') && opts.includes('Drank water') && !opts.some((o) => o.startsWith('Two step')),
      'a timer can log to a tap tracker or a one-interval stopwatch tracker (not one with several intervals)');

    // A timer that runs out adds the point.
    await win.selectOption('[data-timer-tracker]', 'fast');
    await win.fill('[data-h]', '16');
    await win.click('[data-custom] button[type=submit]');
    d = await data(win);
    let tm = d.timers.find((t) => t.trackerId === 'fast');
    ok(tm && tm.label === 'Fasting' && tm.duration === 16 * 3600000 && !tm.logged, 'a 16-hour timer set to log to “Fasting” takes the tracker’s name');
    ok(await win.locator('[data-timer-tracker]').inputValue() === '', 'the tracker picker clears after starting, so the next timer doesn’t log by accident');
    ok((await win.locator(`[data-timer="${tm.id}"] [data-logs]`).textContent()).includes('Logs to “Fasting” when it ends'), 'the timer card says where it will log');
    ok((await entriesOf('fast')).length === 0, 'nothing is logged while it runs');
    await endRunning(tm.id);
    await ringing(tm.id);
    let fe = await entriesOf('fast');
    tm = (await data(win)).timers.find((t) => t.id === tm.id);
    ok(fe.length === 1 && fe[0].marks.length === 2 && fe[0].marks[1] === tm.endAt && fe[0].marks[1] - fe[0].marks[0] === 16 * 3600000, 'when it runs out, the fast is logged: 16 hours, ending when the timer ended');
    ok((await win.locator(`.ring-card[data-timer="${tm.id}"] .ring-sub`).textContent()).includes('logged to “Fasting”'), 'the ringing card says it was logged');
    await shot(win, '40-timer-logged');
    await win.click(`.ring-card[data-timer="${tm.id}"] [data-ta="add1"]`);
    await endRunning(tm.id);
    await ringing(tm.id);
    ok((await entriesOf('fast')).length === 1, 'snoozing it and letting it ring again doesn’t log twice');
    await win.click(`.ring-card[data-timer="${tm.id}"] [data-ta="restart"]`);
    await endRunning(tm.id);
    await ringing(tm.id);
    ok((await entriesOf('fast')).length === 2, 'Restart is a new run, which logs again when it ends');
    await win.click(`.ring-card[data-timer="${tm.id}"] [data-ta="dismiss"]`);
    ok((await entriesOf('fast')).length === 2, 'dismissing a finished timer keeps its point');

    // Paused or deleted: never logged.
    await win.selectOption('[data-timer-tracker]', 'water');
    await win.fill('[data-m]', '5');
    await win.click('[data-custom] button[type=submit]');
    tm = (await data(win)).timers.find((t) => t.trackerId === 'water');
    await win.click(`[data-timer="${tm.id}"] [data-t="pause"]`);
    await win.evaluate(async (id) => { __mod('store').poke((d) => { d.timers.find((x) => x.id === id).remaining = 1; }); }, tm.id);
    await win.waitForTimeout(1500);
    ok((await entriesOf('water')).length === 0 && (await data(win)).timers.find((t) => t.id === tm.id).state === 'paused', 'a paused timer never logs, even with its time all but gone');
    await win.click(`[data-timer="${tm.id}"] [data-t="cancel"]`);
    await win.selectOption('[data-timer-tracker]', 'water');
    await win.fill('[data-m]', '5');
    await win.click('[data-custom] button[type=submit]');
    tm = (await data(win)).timers.find((t) => t.trackerId === 'water');
    await win.click(`[data-timer="${tm.id}"] [data-t="cancel"]`);
    await win.waitForTimeout(1200);
    ok((await entriesOf('water')).length === 0 && !(await data(win)).timers.some((t) => t.trackerId === 'water'), 'a deleted timer never logs');

    // One that ran out while Cadence was closed logs at the time it ended.
    const endedAt = Date.now() - 3600000;
    await win.evaluate(async (at) => { const s = __mod('store'); s.commit((dd) => { dd.timers.push({ id: 'closedfast', label: 'Fasting', duration: 2 * 3600000, endAt: at, remaining: null, state: 'running', createdAt: at - 7200000, trackerId: 'water', logged: false }); }); }, endedAt);
    await win.waitForSelector('.ring-card[data-timer="closedfast"]', { timeout: 3000 });
    const we = await entriesOf('water');
    ok(we.length === 1 && we[0].t === endedAt, 'a timer that ran out while Cadence was closed is logged at the time it ended');
    await win.click('.ring-card[data-timer="closedfast"] [data-ta="dismiss"]');

    // Stopwatches.
    ok(await win.locator('.sw-start-card [data-sw-tracker]').count() === 1, 'the Stopwatch card has its own tracker picker');
    const entriesBefore = (await data(win)).entries.length;
    await win.fill('[data-sw-label]', 'Reading');
    await win.click('[data-sw-start]');
    let sw = (await data(win)).stopwatches.find((x) => x.label === 'Reading');
    ok(sw && sw.state === 'running' && !sw.trackerId, 'a plain stopwatch starts');
    await win.waitForTimeout(1300);
    ok((await win.locator(`[data-stopwatch="${sw.id}"] [data-clock]`).textContent()) !== '0:00', 'it counts up');
    await win.click(`[data-stopwatch="${sw.id}"] [data-swa="pause"]`);
    const frozen = (await data(win)).stopwatches.find((x) => x.id === sw.id).elapsed;
    await win.waitForTimeout(1100);
    sw = (await data(win)).stopwatches.find((x) => x.id === sw.id);
    ok(sw.state === 'paused' && sw.elapsed === frozen && frozen >= 1000, 'pausing holds its time');
    await win.click(`[data-stopwatch="${sw.id}"] [data-swa="resume"]`);
    await win.click(`[data-stopwatch="${sw.id}"] [data-swa="done"]`);
    sw = (await data(win)).stopwatches.find((x) => x.id === sw.id);
    ok(sw.state === 'done' && (await data(win)).entries.length === entriesBefore, 'Done stops it; with no tracker nothing is logged');
    ok(await win.locator(`[data-stopwatch="${sw.id}"] [data-swa="restart"]`).count() === 1, 'a finished stopwatch can start again');

    await win.selectOption('[data-sw-tracker]', 'fast');
    await win.click('[data-sw-start]');
    let fsw = (await data(win)).stopwatches.find((x) => x.trackerId === 'fast');
    ok(fsw && fsw.label === 'Fasting' && fsw.state === 'running', 'a stopwatch set to log to “Fasting” takes its name');
    ok((await win.locator(`[data-stopwatch="${fsw.id}"] [data-logs]`).textContent()).includes('Logs to “Fasting” when done'), 'its card says where it will log');
    await win.evaluate(async (id) => { const s = __mod('store'); s.commit((dd) => { dd.stopwatches.find((x) => x.id === id).since = Date.now() - 3 * 3600000; }); }, fsw.id); // it has been going 3 hours
    await win.waitForTimeout(300);
    await shot(win, '41-stopwatches');
    const before = (await entriesOf('fast')).length;
    await win.click(`[data-stopwatch="${fsw.id}"] [data-swa="done"]`);
    fe = await entriesOf('fast');
    const last = fe[fe.length - 1];
    ok(fe.length === before + 1 && Math.abs(last.marks[1] - last.marks[0] - 3 * 3600000) < 3000, 'Done logs the 3 hours it counted to “Fasting”');
    ok((await win.locator(`[data-stopwatch="${fsw.id}"] [data-logs]`).textContent()).includes('Logged to “Fasting”'), 'and the card says so');
    await win.click('#toast .toast-btn');
    await win.waitForTimeout(150);
    fsw = (await data(win)).stopwatches.find((x) => x.id === fsw.id);
    ok((await entriesOf('fast')).length === before && fsw.state === 'running' && !fsw.logged, 'Undo takes the point back and the stopwatch carries on');
    await win.click(`[data-stopwatch="${fsw.id}"] [data-swa="done"]`);
    ok((await entriesOf('fast')).length === before + 1, 'Done again logs it');
    await win.evaluate(async (id) => { __mod('stopwatch').finishStopwatch(id); }, fsw.id);
    ok((await entriesOf('fast')).length === before + 1, 'and only once');

    await win.selectOption('[data-sw-tracker]', 'water');
    await win.click('[data-sw-start]');
    const wsw = (await data(win)).stopwatches.find((x) => x.trackerId === 'water');
    await win.click(`[data-stopwatch="${wsw.id}"] [data-swa="pause"]`);
    await win.click(`[data-stopwatch="${wsw.id}"] [data-swa="remove"]`);
    ok((await entriesOf('water')).length === 1 && !(await data(win)).stopwatches.some((x) => x.id === wsw.id), 'a paused stopwatch that’s discarded logs nothing');
    ok((await win.locator('#toast').textContent()).includes('nothing logged'), 'the message says nothing was logged');
    await win.click('#toast .toast-btn');
    await win.waitForTimeout(150);
    ok((await data(win)).stopwatches.find((x) => x.id === wsw.id)?.state === 'paused', 'Undo brings the discarded stopwatch back');

    await go(win, '#today');
    ok(await win.locator('.today-side [data-stopwatch]').count() === 3, 'Today’s Timers card shows the stopwatches');
    await win.click(`.today-side [data-stopwatch="${wsw.id}"] [data-swa="resume"]`);
    ok((await data(win)).stopwatches.find((x) => x.id === wsw.id).state === 'running', 'and they work from there');
    await go(win, '#timers');

    // Clean up what this section added.
    await win.evaluate(async () => { const s = __mod('store'); s.commit((dd) => {
      const ids = new Set(['fast', 'water', 'twostep']);
      dd.trackers = dd.trackers.filter((t) => !ids.has(t.id));
      dd.entries = dd.entries.filter((e) => !ids.has(e.trackerId));
      dd.stopwatches = [];
      dd.timers = dd.timers.filter((t) => !ids.has(t.trackerId));
    }); });
  }

  console.log('Timer pop-up');
  const popupPage = async () => {
    for (let i = 0; i < 40; i++) {
      const p = app.popup();
      if (p) return p;
      await win.waitForTimeout(100);
    }
    return null;
  };
  const popupInfo = () => app.hook('popupInfo');
  await go(win, '#timers');
  await win.evaluate(async () => { __mod('alarms').startTimer(1, 'Tea'); });
  await win.waitForTimeout(1800);
  const pp = await popupPage();
  ok(!!pp, 'a pop-up window opens when the timer is done');
  await pp.waitForSelector('.pp-item');
  let info = await popupInfo();
  ok(info.visible && info.onTop && !info.focusable, 'it stays on top and never takes focus from what you’re doing');
  ok(info.b.x + info.b.width <= info.wa.x + info.wa.width && info.b.y + info.b.height <= info.wa.y + info.wa.height && info.b.x > info.wa.x + info.wa.width / 2 && info.b.y > info.wa.y + info.wa.height / 3, 'it sits in the bottom-right corner, above the taskbar');
  ok((await pp.locator('.pp-title').textContent()) === 'Tea' && await pp.locator('[data-a="dismiss"]').count() === 1 && await pp.locator('[data-a="add1"]').count() === 1, 'it shows the timer name with Dismiss and +1 min');
  await win.waitForTimeout(300);
  const fits = (p = pp) => p.evaluate(() => { const bs = [...document.querySelectorAll('.pp-actions .btn')].map((b) => b.getBoundingClientRect().bottom); return bs.every((y) => y <= innerHeight - 4) && innerHeight - Math.max(...bs) < 30; });
  ok(await fits(), 'the pop-up sizes itself to its content, every button fully visible');
  await pp.screenshot({ path: path.join(SHOTS, '19-popup.png') });
  await pp.click('[data-a="add1"]');
  await win.waitForTimeout(400);
  d = await data(win);
  ok(d.timers.find((t) => t.label === 'Tea').state === 'running', '+1 min in the pop-up snoozes the timer');
  ok(!(await popupInfo()).visible, 'and the pop-up goes away');
  await win.evaluate(async () => { const s = __mod('store'); s.commit((dd) => { dd.timers.find((t) => t.label === 'Tea').endAt = Date.now(); }); });
  await win.waitForTimeout(1200);
  ok((await popupInfo()).visible, 'it pops up again when the snoozed timer finishes');
  await pp.click('[data-a="dismiss"]');
  await win.waitForTimeout(400);
  d = await data(win);
  ok(!d.timers.some((t) => t.label === 'Tea') && !(await popupInfo()).visible, 'Dismiss in the pop-up stops the timer');
  await win.evaluate(async () => { const a = __mod('alarms'); a.startTimer(1, 'Pasta'); a.startTimer(1, 'Laundry'); });
  await win.waitForTimeout(1600);
  await win.waitForTimeout(300);
  ok(await pp.locator('.pp-item').count() === 2 && await fits(), 'two finished timers both fit in the pop-up');
  await pp.screenshot({ path: path.join(SHOTS, '20-popup-two.png') });
  await pp.click('[data-a="all"]');
  await win.waitForTimeout(300);
  await app.hook('setMainFocused', true);
  await win.evaluate(async () => { __mod('alarms').startTimer(1, 'Focused'); });
  await win.waitForTimeout(1600);
  ok(!(await popupInfo()).visible && await win.locator('#alarm-root.open').count() === 1, 'while Cadence is in front, its own alarm card shows instead of the pop-up');
  await app.hook('setMainFocused', false);
  await app.hook('syncPopup');
  ok((await popupInfo()).visible, 'switching away from Cadence brings the pop-up back');
  await pp.click('[data-a="all"]');
  await win.waitForTimeout(400);
  ok(!(await data(win)).timers.some((t) => t.state === 'ringing') && !(await popupInfo()).visible, 'the pop-up’s close button dismisses');
  await win.evaluate(async () => { const s = __mod('store'); s.commit((dd) => { dd.settings.popup = false; }); __mod('alarms').startTimer(1, 'No popup'); });
  await win.waitForTimeout(1600);
  ok(!(await popupInfo()).visible, 'the pop-up can be turned off in Settings');
  await win.click('#alarm-root [data-ta="dismiss"]');
  await win.evaluate(async () => { const s = __mod('store'); s.commit((dd) => { dd.settings.popup = true; }); });

  console.log('Sounds');
  const sounds = await win.evaluate(async () => {
    const { SOUNDS } = __mod('sounds');
    const info = await window.__TAURI_INTERNALS__.invoke('test_hook', { name: 'soundInfo' });
    return SOUNDS.filter((x) => x.file).map((s) => ({ id: s.id, dur: (info.find((i) => i.id === s.id) || { dur: -1 }).dur, every: s.every, credit: s.credit }));
  });
  ok(sounds.length >= 6, `${sounds.length} recorded sounds are bundled`);
  ok(sounds.every((s) => s.dur > 3 && s.dur < 20), `every recording loads and is 3–20 s long (${sounds.map((s) => `${s.id} ${s.dur.toFixed(1)}s`).join(', ')})`);
  ok(sounds.every((s) => s.every > s.dur * 1000), 'repeats wait for each recording to finish');
  ok(sounds.every((s) => s.credit), 'every recording has its author, license and source');
  await go(win, '#settings');
  ok(await win.locator('[data-select="sound"] optgroup[label="Gentle"] option').count() === sounds.length, 'Settings lists the gentle sounds in their own group');
  ok(await win.locator('[data-sound-credits] li').count() === sounds.length, 'Settings credits each recording');
  ok(await win.evaluate(async () => __mod('sounds').playSound('bowl', 0)) === null, 'volume 0 plays nothing');

  console.log('More calendar + tracker paths');
  await go(win, '#calendar');
  await win.locator('.cal-title').click();
  await win.keyboard.press('d');
  ok(await win.locator('.tg-col').count() === 1, 'D key switches to Day view');
  await win.keyboard.press('ArrowRight');
  ok((await win.locator('.cal-title').textContent()).includes(String(new Date(Date.now() + 864e5).getDate())), 'Arrow key moves to the next day');
  await win.keyboard.press('t');
  await win.evaluate(async () => {
    const s = __mod('store');
    const u = __mod('util');
    const k = u.dateKey(new Date());
    s.commit((dd) => { for (let i = 0; i < 6; i++) dd.events.push({ id: 'x' + i, title: 'Extra ' + i, date: k, start: 600 + i * 30, end: 630 + i * 30, color: 3 }); });
  });
  await win.keyboard.press('m');
  const todayCell = win.locator('.mc.today');
  ok(await todayCell.locator('.mc-more').isVisible() && /^\+\d+ more$/.test(await todayCell.locator('.mc-more').textContent()), 'busy day collapses extra items into “+N more”');
  await shot(win, '13-month-busy');
  await todayCell.locator('.mc-more').click();
  ok(await win.locator('.tg-col').count() === 1, '“+N more” opens that day');
  await win.evaluate(async () => { const s = __mod('store'); s.commit((dd) => { dd.events = dd.events.filter((e) => !e.id.startsWith('x')); }); });
  await win.locator('.cal-title').click();
  await win.keyboard.press('y');
  await win.selectOption('[data-heat]', { label: 'Went to the bathroom' });
  ok(await win.locator('.yd.today[class*="heat"]').count() === 1, 'year view shades today by tracker activity');
  await shot(win, '14-year-heat');
  await go(win, '#trackers');
  await win.locator('.tcard', { hasText: 'Commute' }).locator('[data-menu]').click();
  await win.locator('.menu-item', { hasText: 'Edit tracker' }).click();
  ok(await modal(win).locator('[data-type="tap"]').isDisabled(), 'type is locked once a tracker has entries');
  await modal(win).locator('[name=name]').fill('Commute to work');
  await primary(win);
  d = await data(win);
  ok(d.trackers.some((t) => t.name === 'Commute to work' && t.phases.join() === 'Walk,Train'), 'tracker renamed, intervals kept');

  console.log('Pictures: paste into any box');
  // Real Ctrl+V from the Windows clipboard. Whatever was on the clipboard is put back afterwards.
  const { execFileSync } = require('child_process');
  // The clipboard can be briefly held open by another program: retry a few times.
  const ps = (script) => {
    for (let i = 0; ; i++) {
      try { return execFileSync('powershell.exe', ['-NoProfile', '-STA', '-Command', `Add-Type -AssemblyName System.Windows.Forms, System.Drawing; ${script}`], { encoding: 'utf8', windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] }); } catch (e) {
        if (i >= 8) throw e;
        Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 400);
      }
    }
  };
  const clipDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cadence-clip-'));
  // When another program holds the Windows clipboard, paste through a synthetic paste event carrying the same file.
  let clipOk = true;
  const savedClip = (() => { try { return ps(`$c = [System.Windows.Forms.Clipboard]; if ($c::ContainsImage()) { $c::GetImage().Save('${clipDir}\\saved.png'); 'image' } elseif ($c::ContainsText()) { [System.IO.File]::WriteAllText('${clipDir}\\saved.txt', $c::GetText()); 'text' } else { 'none' }`).trim(); } catch { clipOk = false; console.log('  (clipboard busy: pasting with synthetic paste events)'); return 'busy'; } })();
  const restoreClip = () => {
    if (savedClip === 'busy') { fs.rmSync(clipDir, { recursive: true, force: true }); return; }
    if (savedClip === 'image') ps(`[System.Windows.Forms.Clipboard]::SetImage([System.Drawing.Image]::FromFile('${clipDir}\\saved.png'))`);
    else if (savedClip === 'text') ps(`[System.Windows.Forms.Clipboard]::SetText([System.IO.File]::ReadAllText('${clipDir}\\saved.txt'))`);
    else ps('[System.Windows.Forms.Clipboard]::Clear()');
    fs.rmSync(clipDir, { recursive: true, force: true });
  };
  const picture = (color, w, h) => win.evaluate(async ([c, w, h]) => {
    const cv = new OffscreenCanvas(w, h);
    const x = cv.getContext('2d');
    x.fillStyle = c; x.fillRect(0, 0, w, h);
    x.fillStyle = '#fff'; x.font = 'bold 48px sans-serif'; x.fillText(c, 24, 80);
    const buf = new Uint8Array(await (await cv.convertToBlob({ type: 'image/png' })).arrayBuffer());
    let s = '';
    for (const v of buf) s += String.fromCharCode(v);
    return `data:image/png;base64,${btoa(s)}`;
  }, [color, w, h]);
  const pasteInto = async (loc, color, w = 640, h = 400) => {
    const url = await picture(color, w, h);
    const file = path.join(clipDir, 'paste.png');
    fs.writeFileSync(file, Buffer.from(url.split(',')[1], 'base64'));
    await loc.click();
    if (clipOk) {
      ps(`$i = [System.Drawing.Image]::FromFile('${file}'); [System.Windows.Forms.Clipboard]::SetImage($i); $i.Dispose()`);
      await win.keyboard.press('Control+V');
    } else {
      await win.evaluate(async (u) => {
        const bin = atob(u.split(',')[1]);
        const blob = new Blob([Uint8Array.from(bin, (c) => c.charCodeAt(0))], { type: 'image/png' });
        const dt = new DataTransfer();
        dt.items.add(new File([blob], 'image.png', { type: 'image/png' }));
        (document.activeElement || document.body).dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
      }, url);
    }
    await win.waitForTimeout(60);
    await win.waitForFunction(() => !document.querySelector('.img-chip.busy'));
    await win.waitForTimeout(120);
  };
  const loaded = (loc) => loc.evaluate((i) => i.complete && i.naturalWidth > 0);
  const imgFile = (id) => path.join(userData, 'images', id);
  try {
    // Weekly routine block: paste into Notes.
    await go(win, '#routine');
    await win.click('[data-add]');
    await modal(win).locator('[name=title]').fill('Morning pages');
    await modal(win).locator('[name=start]').fill('06:00');
    await modal(win).locator('[name=end]').fill('06:30');
    await pasteInto(modal(win).locator('[name=notes]'), '#3b82f6');
    ok(await modal(win).locator('.img-field .img-chip').count() === 1, 'pasting a picture into a block’s Notes box attaches it to the block');
    ok(await modal(win).locator('[name=notes]').inputValue() === '', 'and puts nothing into the text itself');
    await primary(win);
    d = await data(win);
    const rPic = d.routines.find((r) => r.title === 'Morning pages');
    ok(rPic && rPic.images.length === 1 && /^im-[a-z0-9]+\.png$/.test(rPic.images[0].id) && rPic.images[0].w === 640 && rPic.images[0].h === 400, 'the routine block saves the picture (PNG, full size)');
    ok(fs.existsSync(imgFile(rPic.images[0].id)) && fs.existsSync(imgFile(rPic.images[0].id.replace('.png', '.t.jpg'))), 'the picture and a small thumbnail are saved in the data folder');
    ok(await loaded(win.locator('.rrow', { hasText: 'Morning pages' }).locator('img.cimg')), 'the routine list shows the picture');
    ok(await win.locator('.ev', { hasText: 'Morning pages' }).first().locator('.ic').count() >= 1, 'blocks with pictures are marked on the grid');
    await shot(win, '30-routine-picture');

    // To-do: paste straight into the quick-add box.
    await go(win, '#todo');
    const addBox = win.locator('.todo-page [data-todo-add] input');
    await addBox.fill('Buy this lamp');
    await pasteInto(addBox, '#f59e0b', 500, 500);
    ok(await win.locator('.todo-page .todo-pending .img-chip').count() === 1 && await addBox.inputValue() === 'Buy this lamp', 'pasting into the to-do box keeps the typed text and shows the picture waiting');
    await addBox.press('Enter');
    d = await data(win);
    const lamp = d.tasks.find((t) => t.title === 'Buy this lamp');
    ok(lamp && lamp.images?.length === 1, 'Enter adds the to-do with its picture');
    const lampItem = win.locator('.todo-item', { hasText: 'Buy this lamp' });
    ok(await loaded(lampItem.locator('img.cimg')), 'the picture shows on the list');
    ok(await win.locator('.todo-page .todo-pending .img-chip').count() === 0 && await addBox.inputValue() === '', 'the box is cleared for the next one');
    await lampItem.locator('[data-img-view]').click();
    await win.waitForSelector('.lightbox .lb-img', { timeout: 2000 }).catch(() => {});
    ok(await win.locator('.lightbox .lb-img').count() === 1 && await loaded(win.locator('.lightbox .lb-img')), 'clicking the picture opens it full size');
    await shot(win, '31-picture-viewer');
    await win.keyboard.press('Escape');
    ok(await win.locator('.lightbox').count() === 0, 'Esc closes it');
    ok(!(await data(win)).tasks.find((t) => t.id === lamp.id).done, 'opening the picture didn’t tick the to-do');
    await pasteInto(addBox, '#10b981');
    await addBox.press('Enter');
    d = await data(win);
    ok(d.tasks.some((t) => t.title === '' && t.images?.length === 1), 'a to-do can be just a picture');
    await lampItem.hover();
    await lampItem.locator('[data-item-menu]').click();
    await win.locator('.menu-item', { hasText: /^Edit$/ }).click();
    ok(await modal(win).locator('.img-field .img-chip').count() === 1, 'the edit dialog shows the to-do’s picture');
    await pasteInto(modal(win).locator('[name=title]'), '#ef4444');
    ok(await modal(win).locator('.img-field .img-chip').count() === 2 && await modal(win).locator('[name=title]').inputValue() === 'Buy this lamp', 'pasting into the edit box adds a second picture');
    await modal(win).locator('[data-img-rm="0"]').click();
    await primary(win);
    d = await data(win);
    const lamp2 = d.tasks.find((t) => t.id === lamp.id);
    ok(lamp2.images.length === 1 && lamp2.images[0].id !== lamp.images[0].id, 'removing the old picture and keeping the new one saves');

    // Reminders.
    await win.click('[data-new-rem]');
    await modal(win).locator('[name=title]').fill('Water the plant');
    await pasteInto(modal(win).locator('[name=title]'), '#22c55e');
    await primary(win);
    d = await data(win);
    ok(d.reminders.find((r) => r.title === 'Water the plant')?.images?.length === 1 && await win.locator('.rem', { hasText: 'Water the plant' }).locator('img.cimg').count() === 1, 'reminders take pasted pictures too');

    // Trackers: one picture each.
    await go(win, '#trackers');
    await win.locator('.toolbar [data-new]').click();
    await modal(win).locator('[name=name]').fill('Fed the cat');
    await pasteInto(modal(win).locator('[name=name]'), '#a855f7', 300, 300);
    await pasteInto(modal(win).locator('[name=name]'), '#0ea5e9', 300, 300);
    ok(await modal(win).locator('.img-field .img-chip').count() === 1, 'a tracker keeps one picture; pasting again replaces it');
    await primary(win);
    d = await data(win);
    const catT = d.trackers.find((t) => t.name === 'Fed the cat');
    ok(catT && catT.images.length === 1 && await loaded(win.locator('.tcard', { hasText: 'Fed the cat' }).locator('.tcard-img img')), 'the tracker card shows its picture');

    // Study: picture-only definitions.
    await go(win, '#cards');
    await win.locator('.toolbar [data-new-set]').click();
    await win.fill('[data-set-title]', 'Colors');
    const fcRows = win.locator('.fc-edit-row');
    const colorCards = [['red', '#ef4444'], ['blue', '#3b82f6'], ['green', '#22c55e']];
    for (let i = 0; i < 3; i++) {
      await fcRows.nth(i).locator('[data-term]').fill(colorCards[i][0]);
      await pasteInto(fcRows.nth(i).locator('[data-def]'), colorCards[i][1], 400, 300);
    }
    ok(await win.locator('.fc-edit-row .fc-side-img img.cimg').count() === 3 && await fcRows.nth(0).locator('[data-def]').inputValue() === '', 'pasting into a definition box puts the picture on that side of the card');
    let colors = (await data(win)).decks.find((s) => s.title === 'Colors');
    ok(colors.cards.every((c) => c.defImages?.length === 1 && !c.termImages), 'each card saves its picture as you go');
    await shot(win, '32-cards-picture-edit');
    await win.click('[data-done]');
    ok(await win.locator('.fc-set-page .fc-row').count() === 3 && await win.locator('.fc-row img.cimg').count() === 3, 'picture-only definitions are real cards, shown in the deck');
    await win.click('[data-learn]');
    let qp = await sesQ();
    ok(qp.type === 'choice' && qp.options.length === 3 && qp.options.every((o) => o.images.length === 1 && o.key.startsWith('img:')), 'Learn offers the pictures as the answer choices');
    ok(await win.locator('.learn-opt img.cimg').count() === 3, 'and shows them');
    await shot(win, '33-learn-picture-choice');
    await answerQ(true);
    ok(await win.locator('.learn-opt.right').count() === 1 && await win.locator('.learn-fb.right').count() === 1, 'picking the right picture counts as right');
    await win.click('.learn-top [data-exit]');
    await win.evaluate(async () => { const s = __mod('store'); s.commit((dd) => { for (const c of dd.decks.find((x) => x.title === 'Colors').cards) c.stage = 2; }); });
    await win.click('[data-learn]');
    qp = await sesQ();
    ok(qp.type === 'self' && await win.locator('[data-reveal]').count() === 1, 'a picture can’t be typed, so the typing stage offers “Show the definition” instead');
    await win.click('[data-reveal]');
    ok(await win.locator('.learn-written .learn-imgs img').count() === 1 && await win.locator('[data-self="yes"]').count() === 1, 'revealing shows the picture and asks whether you knew it');
    await shot(win, '34-learn-picture-reveal');
    await win.click('[data-self="yes"]');
    colors = (await data(win)).decks.find((s) => s.title === 'Colors');
    ok(colors.cards.find((c) => c.id === qp.cardId).stage === 3, '“I knew it” counts as right');
    await win.click('.learn-top [data-exit]');
    await win.click('[data-flip]');
    ok(await win.locator('.flip-face.back .flip-imgs img').count() === 1, 'flip cards show the picture side');
    await win.keyboard.press('Escape');
    await win.click('[data-test]');
    const tp = await win.evaluate(async () => __mod('views/cards').fc.test);
    ok(tp.q.options.length === 3 && tp.q.options.every((o) => o.images.length === 1 && o.key.startsWith('img:')) && await win.locator('.test-opt img.cimg').count() === 3, 'Test offers the pictures as answers too');
    await shot(win, '34b-test-picture-choice');
    const ip = tp.q.options.findIndex((o) => o.key === tp.q.answerKey);
    await win.keyboard.press(String(((ip + 1) % 3) + 1));
    ok((await win.locator('.learn-fb.wrong').textContent()).includes('highlighted') && await win.locator('.test-opt.right img.cimg').count() === 1, 'a wrong pick highlights the right picture');
    await win.keyboard.press('Escape');

    // Goals take pictures.
    await go(win, '#goals');
    await win.locator('.toolbar [data-new-goal]').click();
    ok(await modal(win).locator('[data-kind], [name=qtext]').count() === 0, 'the goal editor makes goals only (no Quote kind)');
    await win.keyboard.press('Escape');
    const c10 = win.locator('.goal-card', { hasText: 'Run a 10K race' });
    await c10.locator('[data-goal-menu]').click();
    await win.locator('.menu-item', { hasText: 'Edit goal' }).click();
    await pasteInto(modal(win).locator('[name=why]'), '#f97316');
    await primary(win);
    ok(await loaded(c10.locator('.goal-imgs img')), 'goals take pasted pictures too');
    await shot(win, '35-goals');

    // Quotes: their own list, managed from the settings button on Today's quote card.
    await go(win, '#today');
    ok(await win.locator('.quote-today [data-quote-shuffle]').count() === 0, 'with one quote there’s nothing to shuffle');
    await win.click('.quote-today [data-quote-settings]');
    ok((await modal(win).locator('.modal-head h2').textContent()) === 'Quote settings' && await modal(win).locator('.quote-row').count() === 1, 'the settings button on the quote card opens Quote settings, listing your quotes');
    ok(await loaded(modal(win).locator('.quote-row img.cimg')), 'the list shows each quote’s picture');
    await modal(win).locator('.modal-foot .btn', { hasText: 'Add quote' }).click();
    ok((await modal(win).locator('.modal-head h2').textContent()) === 'New quote', '“Add quote” opens the quote editor');
    await pasteInto(modal(win).locator('[name=qtext]'), '#111827', 800, 250);
    await modal(win).locator('[name=qby]').fill('Test Author');
    await primary(win);
    d = await data(win);
    const myQ = d.quotes.find((q) => q.by === 'Test Author');
    ok(myQ && myQ.images.length === 1 && myQ.text === '' && !d.goals.some((g) => g.kind === 'quote' || g.by), 'a quote can be just a pasted picture; it goes in the quote list, not Goals');
    ok((await modal(win).locator('.modal-head h2').textContent()) === 'Quote settings' && await modal(win).locator('.quote-row').count() === 2, 'back in Quote settings, the list shows the new quote');
    await modal(win).locator('.modal-foot .btn', { hasText: 'Add quote' }).click();
    await modal(win).locator('[name=qtext]').fill('Well done is better than well said.');
    await modal(win).locator('[name=qby]').fill('Benjamin Franklin');
    await primary(win);
    await modal(win).locator('.quote-row', { hasText: 'Benjamin Franklin' }).locator('[data-q-edit]').click();
    ok(await modal(win).locator('[name=qtext]').inputValue() === 'Well done is better than well said.', 'the edit button opens the quote');
    await modal(win).locator('[name=qby]').fill('Ben Franklin');
    await primary(win);
    d = await data(win);
    ok(d.quotes.length === 3 && d.quotes.find((q) => q.text.startsWith('Well done')).by === 'Ben Franklin', 'quotes can be edited from the list');
    await modal(win).locator('.quote-row', { hasText: 'Ben Franklin' }).locator('[data-q-del]').click();
    await modal(win).locator('.btn.danger').click();
    await win.waitForTimeout(150);
    ok((await data(win)).quotes.length === 2 && await modal(win).locator('.quote-row').count() === 2, 'quotes can be deleted from the list');
    await win.click('#toast .toast-btn');
    await win.waitForTimeout(150);
    ok((await data(win)).quotes.length === 3 && await modal(win).locator('.quote-row').count() === 3, 'and Undo brings it back');
    // The daily reminder setting (launch() turned it off for quiet tests).
    ok(!(await modal(win).locator('[name=qremind]').isChecked()) && await modal(win).locator('[name=qtime]').isDisabled(), 'the reminder can be off');
    await modal(win).locator('[name=qremind]').check();
    await modal(win).locator('[name=qtime]').fill('23:59');
    await win.waitForTimeout(100);
    d = await data(win);
    ok(d.settings.quoteRemind === true && d.settings.quoteTime === 23 * 60 + 59, 'the daily reminder and its time are set in Quote settings');
    await shot(win, '36-quote-settings');
    await modal(win).locator('[name=qremind]').uncheck();
    ok((await data(win)).settings.quoteRemind === false, 'and turned off there');
    await primary(win);
    ok(await win.locator('.modal').count() === 0, '“Done” closes Quote settings');

    // A random one each day, kept for the day; the shuffle button picks another.
    ok(await win.locator('.quote-today [data-quote-shuffle]').count() === 1, 'with several quotes, the card has a shuffle button');
    const firstQ = await win.locator('.quote-today').getAttribute('data-quote');
    d = await data(win);
    ok(d.quotePick && d.quotePick.date === todayK && d.quotePick.id === firstQ, 'today’s quote is remembered');
    await go(win, '#todo');
    await go(win, '#today');
    ok(await win.locator('.quote-today').getAttribute('data-quote') === firstQ, 'it stays the same all day');
    await win.click('.quote-today [data-quote-shuffle]');
    await win.waitForTimeout(100);
    const shuffled = await win.locator('.quote-today').getAttribute('data-quote');
    ok(shuffled !== firstQ && (await data(win)).quotePick.id === shuffled, 'shuffle shows a different quote');
    const picks = await win.evaluate(async (y) => {
      const s = __mod('store');
      const { quoteOfTheDay } = __mod('quotes');
      const out = [];
      for (let i = 0; i < 40; i++) { s.poke((d) => { d.quotePick = { date: '2000-01-01', id: y }; }); out.push(quoteOfTheDay().id); }
      return out;
    }, shuffled);
    ok(!picks.includes(shuffled) && new Set(picks).size === 2, 'a new day picks at random among the others, never yesterday’s quote again');
    await go(win, '#todo');
    await go(win, '#today');
    await shot(win, '37-today-quote');
    // With no quotes, the card offers to add one.
    const keepQuotes = (await data(win)).quotes;
    await win.evaluate(async () => { const s = __mod('store'); s.commit((dd) => { dd.quotes = []; }); });
    ok(await win.locator('.quote-today.empty [data-quote-add]').count() === 1 && await win.locator('.quote-today.empty [data-quote-settings]').count() === 1, 'with no quotes, the card offers “Add a quote”');
    await win.evaluate(async (qs) => { const s = __mod('store'); s.commit((dd) => { dd.quotes = qs; }); }, keepQuotes);

    // The daily quote reminder.
    await win.evaluate(async ([id, k]) => {
      const s = __mod('store');
      const now = new Date();
      s.commit((dd) => { dd.quotePick = { date: k, id }; dd.settings.quoteRemind = true; dd.settings.quoteTime = now.getHours() * 60 + now.getMinutes(); dd.quoteNotified = null; });
    }, [myQ.id, todayK]);
    await win.waitForSelector('.ring-card.quote-ring', { timeout: 4000 });
    ok(await loaded(win.locator('.ring-card.quote-ring img.cimg')), 'at its time, today’s quote comes up with its picture');
    let ppQ = null;
    for (let i = 0; i < 30 && !ppQ; i++) {
      for (const w of [app.popup()].filter(Boolean)) if (await w.locator('.pp-img').count()) ppQ = w;
      if (!ppQ) await win.waitForTimeout(100);
    }
    ok(ppQ && (await ppQ.locator('.pp-kind').first().textContent()).includes('Quote') && await ppQ.locator('[data-a="dismiss"]', { hasText: 'Got it' }).count() === 1, 'the corner pop-up shows the quote too, with “Got it”');
    await shot(win, '38-quote-reminder');
    await win.click('.ring-card.quote-ring [data-aa="dismiss"]');
    ok(await win.locator('.ring-card.quote-ring').count() === 0, '“Got it” closes it');
    d = await data(win);
    ok(d.quoteNotified === todayK, 'it’s marked as shown today');
    await win.waitForTimeout(1200);
    ok(await win.locator('.ring-card').count() === 0, 'and doesn’t come up again today');

    // Backups carry the pictures.
    const backupPics = await win.evaluate(async () => {
      const { referencedImageIds } = __mod('images');
      const s = __mod('store');
      const out = {};
      for (const id of referencedImageIds(s.state.data)) out[id] = await window.__TAURI_INTERNALS__.invoke('images_read', { id });
      return out;
    });
    ok(Object.keys(backupPics).length === 10 && Object.values(backupPics).every((b) => b && b.length > 100), `every picture in use goes into a backup (${Object.keys(backupPics).length})`);
    const oneId = rPic.images[0].id;
    fs.rmSync(imgFile(oneId));
    await win.evaluate(([id, b]) => window.__TAURI_INTERNALS__.invoke('images_write', { id, base64: b }), [oneId, backupPics[oneId]]);
    ok(fs.readFileSync(imgFile(oneId)).toString('base64') === backupPics[oneId], 'restoring a backup writes its pictures back');
  } finally {
    restoreClip();
  }

  console.log('Updates');
  {
    // A folder of fake installers (test mode records the install instead of running it).
    const updDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cadence-upd-'));
    const ver = /\[workspace\.package\][^[]*?version\s*=\s*"([^"]+)"/.exec(fs.readFileSync(path.join(ROOT, 'Cargo.toml'), 'utf8'))[1];
    const [ma, mi] = ver.split('.').map(Number);
    const newer = `${ma}.${mi}.900`; // above any patch level the app will reach
    for (const f of [`Cadence Setup ${ver}.exe`, `Cadence Setup ${ma}.${mi}.9.exe`, `Cadence Setup ${newer}.exe`, `Cadence Setup ${ma}.${mi}.900.exe.blockmap`, 'Other Setup 99.0.0.exe', 'notes.txt']) fs.writeFileSync(path.join(updDir, f), 'x');
    await win.evaluate(async (dir) => { const s = __mod('store'); s.commit((d) => { d.settings.updateDir = dir; }); }, updDir);
    await go(win, '#settings');
    await win.waitForSelector('[data-updates] [data-upd-install]', { timeout: 4000 });
    const updText = await win.locator('[data-updates]').textContent();
    ok(updText.includes(`Cadence ${ver}`) && updText.includes(`Version ${newer} is ready to install`), `Settings shows the running version (${ver}) and finds the newest installer (${newer}), comparing numbers, not text`);
    ok(updText.includes(updDir), 'it shows the update folder');
    ok((await win.locator('.settings-page p.center').textContent()).includes(`Cadence ${ver}`), 'the footer shows the version');
    await win.locator('[data-updates]').scrollIntoViewIfNeeded();
    await shot(win, '39-updates');
    await win.click('[data-upd-install]');
    ok((await modal(win).locator('.modal-head h2').textContent()) === `Update to Cadence ${newer}?`, '“Update now” asks first');
    await modal(win).locator('.btn', { hasText: 'Cancel' }).click();
    ok(await app.hook('lastUpdate') === null, 'Cancel installs nothing');
    await win.click('[data-upd-install]');
    await modal(win).locator('.btn.primary').click();
    await win.waitForTimeout(200);
    const run = await app.hook('lastUpdate');
    ok(run && run.file === path.join(updDir, `Cadence Setup ${newer}.exe`) && run.args.join(' ') === '/S --updated --force-run', 'confirming runs the newest installer silently, set to reopen Cadence afterwards');
    // Only older or equal installers: up to date.
    fs.rmSync(path.join(updDir, `Cadence Setup ${newer}.exe`));
    fs.renameSync(path.join(updDir, `Cadence Setup ${ma}.${mi}.9.exe`), path.join(updDir, `Cadence Setup 0.9.9.exe`));
    await go(win, '#today');
    await go(win, '#settings');
    await win.waitForTimeout(200);
    ok((await win.locator('[data-updates]').textContent()).includes('You have the newest version') && await win.locator('[data-upd-install]').count() === 0, 'with nothing newer, it says you have the newest version');
    await win.evaluate(async (dir) => { const s = __mod('store'); s.commit((d) => { d.settings.updateDir = dir; }); }, path.join(updDir, 'missing'));
    await win.click('[data-upd-check]');
    await win.waitForTimeout(200);
    ok((await win.locator('[data-updates]').textContent()).includes('doesn’t exist'), 'a missing update folder is explained');
    await win.evaluate(async () => { const s = __mod('store'); s.commit((d) => { d.settings.updateDir = null; }); });
  }

  console.log('Settings');
  await go(win, '#settings');
  await win.click('[data-setting="hour12"] [data-v="false"]');
  await win.click('[data-setting="theme"] [data-v="dark"]');
  ok(await win.evaluate(() => document.documentElement.dataset.theme) === 'dark', 'dark theme applies');
  await go(win, '#calendar');
  await win.click('[data-view="week"]');
  ok(await win.locator('.tg-hour', { hasText: '13:00' }).count() === 1, '24-hour format applies to the calendar');
  await shot(win, '11-dark-week');
  await go(win, '#today');
  await shot(win, '12-dark-today');
  await go(win, '#goals');
  await shot(win, '21-dark-goals');
  await go(win, '#settings');
  await win.locator('[data-sound-credits]').scrollIntoViewIfNeeded();
  await shot(win, '22-dark-settings');
  await win.evaluate(async () => { __mod('alarms').startTimer(1, 'Dark mode timer'); });
  await win.waitForTimeout(1700);
  const ppDark = app.popup();
  ok(await ppDark.evaluate(() => document.documentElement.dataset.theme) === 'dark', 'the pop-up follows the dark theme');
  await win.waitForTimeout(300);
  ok(await fits(ppDark), 'after showing two alerts, the pop-up shrinks back to fit one');
  await ppDark.screenshot({ path: path.join(SHOTS, '23-dark-popup.png') });
  await ppDark.click('[data-a="dismiss"]');
  await win.waitForTimeout(300);

  console.log('Persistence across restart');
  d = await data(win);
  const counts = (x) => ({ routines: x.routines.length, events: x.events.length, trackers: x.trackers.length, entries: x.entries.length, timers: x.timers.length, tasks: x.tasks.length, reminders: x.reminders.length, goals: x.goals.length, quotes: x.quotes.length, decks: x.decks.length, cards: x.decks.reduce((n, s) => n + s.cards.length, 0) });
  const before = counts(d);
  // Picture files nothing uses (a replaced tracker picture, a removed to-do picture, a stray file) go at the next start.
  const imgDir = path.join(userData, 'images');
  const inUse = new Set(JSON.stringify(d).match(/im-[a-z0-9]+(?=\.(?:jpg|png|gif|webp))/g));
  fs.writeFileSync(path.join(imgDir, 'im-strayfile123.jpg'), 'x');
  const twoHoursAgo = new Date(Date.now() - 2 * 3600 * 1000);
  const orphans = fs.readdirSync(imgDir).filter((f) => !inUse.has(f.split('.')[0]));
  for (const f of orphans) fs.utimesSync(path.join(imgDir, f), twoHoursAgo, twoHoursAgo);
  const keptBefore = fs.readdirSync(imgDir).filter((f) => inUse.has(f.split('.')[0]));
  ok(orphans.length >= 3 && keptBefore.length >= 10, `before restart: ${orphans.length} unused picture files, ${keptBefore.length} in use (pictures + thumbnails)`);
  await app.close({ keep: true });
  ({ app, win } = await launch());
  d = await data(win);
  ok(JSON.stringify(counts(d)) === JSON.stringify(before), `everything persisted (${JSON.stringify(before)})`);
  await win.waitForTimeout(500);
  ok(orphans.every((f) => !fs.existsSync(path.join(imgDir, f))) && keptBefore.every((f) => fs.existsSync(path.join(imgDir, f))), 'unused picture files are cleaned up at startup; pictures in use stay');
  await go(win, '#todo');
  ok(await win.locator('.todo-item', { hasText: 'Buy this lamp' }).locator('img.cimg').evaluate((i) => i.complete && i.naturalWidth > 0), 'pictures still show after a restart');
  await go(win, '#todo');
  ok(await win.locator('.todo-item.open', { hasText: 'Renew passport' }).count() === 1, 'unfinished to-dos are still on the list after a restart');
  ok(d.settings.theme === 'dark' && d.settings.hour12 === false, 'settings persisted');
  ok(d.timers[0].state === 'running' && d.timers[0].endAt > Date.now(), 'running timer survives a restart');
  ok(fs.existsSync(path.join(userData, 'cadence-data.json')), 'data file written to the app data folder');
  ok(d.goals.some((g) => g.title === 'Run a 10K race' && g.steps.length === 4), 'goals and their steps persisted');
  await app.close({ keep: true });

  console.log('Upgrading older data');
  // Data saved by the previous version: no goals, the old chime default, window-to-front on.
  const oldData = JSON.parse(fs.readFileSync(path.join(userData, 'cadence-data.json'), 'utf8'));
  delete oldData.goals;
  delete oldData.seeded;
  delete oldData.quotes;
  delete oldData.quotePick;
  delete oldData.quoteNotified;
  oldData.settings = { theme: 'system', hour12: true, scrollHour: 7, sound: 'chime', volume: 0.95, bringToFront: true, closeToTray: true, launchAtLogin: false };
  fs.writeFileSync(path.join(userData, 'cadence-data.json'), JSON.stringify(oldData));
  ({ app, win } = await launch());
  d = await data(win);
  ok(Array.isArray(d.goals) && d.goals.length === 0 && d.quotes.length === 1 && d.quotes[0].images[0].id === 'quote-default.jpg' && d.tasks.length === oldData.tasks.length, 'older data opens with the default quote and everything else intact');
  await win.evaluate(async () => { const s = __mod('store'); s.commit((dd) => { dd.quotes = []; }); await s.saveNow(); });
  await app.close({ keep: true });
  ({ app, win } = await launch());
  ok((await data(win)).quotes.length === 0, 'a deleted default quote doesn’t come back');
  await app.close({ keep: true });
  // Data from the version where quotes were a kind of goal: they move to the quote list.
  const quoteGoalData = { ...oldData, seeded: { quote: true }, goals: [
    { id: 'gq1', kind: 'quote', title: '', text: 'Stay hungry.', by: 'Steve Jobs', images: [], remind: true, time: 600, notified: null, color: 6, measure: 'none', steps: [], status: 'active', createdAt: 1 },
    { id: 'g1', title: 'Learn Spanish', measure: 'none', steps: [], images: [], status: 'active', createdAt: 2 },
  ] };
  fs.writeFileSync(path.join(userData, 'cadence-data.json'), JSON.stringify(quoteGoalData));
  ({ app, win } = await launch());
  d = await data(win);
  ok(d.goals.length === 1 && d.goals[0].id === 'g1' && d.quotes.length === 1 && d.quotes[0].id === 'gq1' && d.quotes[0].text === 'Stay hungry.' && d.quotes[0].by === 'Steve Jobs',
    'quotes saved as goals move out of Goals into the quote list');
  ok(d.settings.quoteTime === 600, 'their daily reminder time carries over');
  await go(win, '#today');
  ok((await win.locator('.quote-today').textContent()).includes('Stay hungry.'), 'and the moved quote shows on Today');
  await app.close({ keep: true });
  const upgraded = await (async () => {
    // launch() switches sound off for silence, so check the upgrade on a raw load instead.
    fs.writeFileSync(path.join(userData, 'cadence-data.json'), JSON.stringify(oldData));
    const { app: a, win: w } = await launch({ raw: true });
    const s = await w.evaluate(async () => __mod('store').state.data.settings);
    await a.close({ keep: true });
    return s;
  })();
  ok(upgraded.sound === 'bowl' && upgraded.popup === true && upgraded.bringToFront === false && upgraded.volume === 0.95, 'older settings move to the gentle singing bowl and the corner pop-up, keeping the rest');

  ok(errors.length === 0, `no console errors${errors.length ? `: ${errors.join(' | ')}` : ''}`);
  await removeDir(userData);
  console.log(`\nAll ${passed} checks passed.`);
  process.exit(0);
})().catch(async (e) => {
  console.error(e);
  if (errors.length) console.error('Console errors:', errors);
  process.exit(1);
});
