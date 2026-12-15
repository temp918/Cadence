// Trackers that log numbers (weight, calories) and words, and the charts and statistics on a tracker's page.
// Runs the real app (debug build) on a throwaway data folder: `node test/trackers.js`.
const { launch, removeDir, sleep } = require('./harness');
const fs = require('fs');
const os = require('os');
const path = require('path');

const SHOTS = path.join(__dirname, 'shots');
fs.mkdirSync(SHOTS, { recursive: true });
let passed = 0;
function ok(cond, msg) {
  if (!cond) throw new Error(`FAIL: ${msg}`);
  passed++;
  console.log(`  ✓ ${msg}`);
}
const T = (win, name, ...args) => win.evaluate(([n, a]) => window.__cadenceTest[n](...a), [name, args]);
const data = (win) => T(win, 'data');
const go = async (win, hash) => { await win.evaluate((h) => { location.hash = h; }, hash); await sleep(250); };
const modal = (win) => win.locator('.modal').last();
const primary = async (win) => { await modal(win).locator('.btn.primary').click(); await sleep(250); };
const shot = (win, name) => win.screenshot({ path: path.join(SHOTS, `${name}.png`) });
const DAY = 864e5;
const startOfDay = (ms) => { const d = new Date(ms); d.setHours(0, 0, 0, 0); return d.getTime(); };
const dayKey = (ms) => { const d = new Date(ms); return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`; };

async function main() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cadence-trackers-'));
  let app = await launch({ userData: dir });
  let { win } = app;
  const errors = [];
  try {
    await win.evaluate(() => window.__cadenceTest.commit((d) => { d.settings.sound = 'none'; d.settings.bringToFront = false; d.settings.quoteRemind = false; }));
    await go(win, '#trackers');

    console.log('Number trackers: a measurement (weight)');
    await win.click('[data-new]');
    await sleep(150);
    let m = modal(win);
    ok(await m.locator('.type-card').count() === 4, 'four kinds of tracker: tap, stopwatch, number and words');
    ok(await m.locator('[data-number-field]').isHidden(), 'the number settings are hidden for a tap tracker');
    await m.locator('[name=name]').fill('Weight');
    await m.locator('[data-type="number"]').click();
    ok(await m.locator('[data-number-field]').isVisible() && await m.locator('[data-phases-field]').isHidden(), 'picking Number shows its settings');
    await m.locator('[name=unit]').fill('lb');
    await m.locator('[name=agg]').selectOption('avg');
    await m.locator('[name=goal]').fill('abc');
    await m.locator('.btn.primary').click();
    await sleep(150);
    ok(/goal must be a number/.test(await m.locator('[data-err]').textContent()), 'a goal that isn’t a number is refused');
    await m.locator('[name=goal]').fill('170');
    await primary(win);
    let d = await data(win);
    const weight = d.trackers.find((t) => t.name === 'Weight');
    ok(weight && weight.type === 'number' && weight.unit === 'lb' && weight.agg === 'avg' && weight.goal === 170 && weight.goalDir === 'max' && weight.notes === false, 'Weight: a number in lb, averaged each day, goal at most 170');
    const wc = win.locator('.tcard', { hasText: 'Weight' });
    await wc.locator('[name=v]').fill('182.4');
    await wc.locator('[name=v]').press('Enter');
    await sleep(250);
    let we = (await data(win)).entries.filter((e) => e.trackerId === weight.id);
    ok(we.length === 1 && we[0].v === 182.4 && Math.abs(we[0].t - Date.now()) < 10000, 'typing 182.4 and pressing Enter logs it');
    ok(await wc.locator('[name=v]').inputValue() === '', 'and the box empties');
    ok((await wc.textContent()).includes('182.4 lb'), 'the card shows 182.4 lb');
    await wc.locator('[name=v]').fill('heavy');
    await wc.locator('button[type=submit]').click();
    await sleep(150);
    ok((await data(win)).entries.filter((e) => e.trackerId === weight.id).length === 1 && await wc.locator('[name=v].bad').count() === 1, 'something that isn’t a number isn’t logged, and the box says so');
    await wc.locator('[name=v]').fill('181.8');
    await wc.locator('button[type=submit]').click();
    await sleep(250);
    ok((await wc.textContent()).includes('181.8 lb') && (await wc.textContent()).includes('−0.6 lb since the last one'), 'the card shows the latest and the change since the one before (−0.6 lb)');

    console.log('Number trackers: a daily total (calories), with a goal and notes');
    await win.click('[data-new]');
    await sleep(150);
    m = modal(win);
    await m.locator('[name=name]').fill('Calories');
    await m.locator('[data-type="number"]').click();
    await m.locator('[name=unit]').fill('kcal');
    await m.locator('[name=goal]').fill('2,000');
    await m.locator('[name=notes]').check();
    await primary(win);
    d = await data(win);
    const cal = d.trackers.find((t) => t.name === 'Calories');
    ok(cal && cal.agg === 'sum' && cal.goal === 2000 && cal.goalDir === 'max' && cal.notes === true, 'Calories: adds up each day, goal at most 2,000 (typed with a comma), asks for notes');
    const cc = win.locator('.tcard', { hasText: 'Calories' });
    ok(await cc.locator('[name=note]').count() === 1 && await wc.locator('[name=note]').count() === 0, 'only the tracker that asks for notes has a note box');
    await cc.locator('[name=v]').fill('650');
    await cc.locator('[name=note]').fill('Pasta');
    await cc.locator('[name=note]').press('Enter');
    await sleep(250);
    await cc.locator('[name=v]').fill('1,200');
    await cc.locator('[name=v]').press('Enter');
    await sleep(250);
    let ce = (await data(win)).entries.filter((e) => e.trackerId === cal.id);
    ok(ce.length === 2 && ce[0].v === 650 && ce[0].note === 'Pasta' && ce[1].v === 1200 && !('note' in ce[1]), '650 with the note “Pasta”, then 1,200 (commas are fine)');
    const ctext = await cc.textContent();
    ok(ctext.includes('1,850 kcal') && ctext.includes('today') && ctext.includes('150 kcal left'), 'the card adds up today: 1,850 kcal, 150 kcal left');

    console.log('Words trackers (mood)');
    await win.click('[data-new]');
    await sleep(150);
    m = modal(win);
    await m.locator('[name=name]').fill('Mood');
    await m.locator('[data-type="text"]').click();
    ok(await m.locator('[data-number-field]').isHidden(), 'words trackers have no number settings');
    await primary(win);
    d = await data(win);
    const mood = d.trackers.find((t) => t.name === 'Mood');
    ok(mood && mood.type === 'text', 'Mood is a words tracker');
    const mc = win.locator('.tcard', { hasText: 'Mood' });
    for (const w of ['happy', 'tired', 'happy']) {
      await mc.locator('[name=text]').fill(w);
      await mc.locator('[name=text]').press('Enter');
      await sleep(200);
    }
    ok((await data(win)).entries.filter((e) => e.trackerId === mood.id).map((e) => e.text).join() === 'happy,tired,happy', 'typing words logs them');
    ok(await mc.locator('.tchip').first().textContent() === 'happy' && await mc.locator('.tchip').count() === 2, 'the most used words become quick buttons, most used first');
    await mc.locator('[data-word="tired"]').click();
    await sleep(200);
    ok((await data(win)).entries.filter((e) => e.trackerId === mood.id).length === 4, 'a quick button logs its word');
    await mc.locator('[name=text]').fill('Happy');
    await mc.locator('[name=text]').press('Enter');
    await sleep(200);
    ok(await mc.locator('.tchip').count() === 2 && await mc.locator('.tchip').first().textContent() === 'Happy', '“Happy” and “happy” count as one word (shown as last typed)');
    await mc.locator('[name=text]').fill('   ');
    await mc.locator('[name=text]').press('Enter');
    await sleep(150);
    ok((await data(win)).entries.filter((e) => e.trackerId === mood.id).length === 5, 'an empty box logs nothing');
    await shot(win, 'trackers-values');

    console.log('Odd cases');
    // A number tracker with nothing logged, an "at least" goal and a decimal goal.
    await win.click('[data-new]');
    await sleep(150);
    m = modal(win);
    await m.locator('[name=name]').fill('Water');
    await m.locator('[data-type="number"]').click();
    await m.locator('[name=unit]').fill('L');
    await m.locator('[name=goalDir]').selectOption('min');
    await m.locator('[name=goal]').fill('2.75');
    await primary(win);
    d = await data(win);
    const water = d.trackers.find((t) => t.name === 'Water');
    ok(water.goal === 2.75 && water.goalDir === 'min', 'an “at least 2.75 L” goal');
    const wa = win.locator('.tcard', { hasText: 'Water' });
    ok((await wa.textContent()).includes('Nothing logged yet') || (await wa.textContent()).includes('0 L'), 'a new number tracker says nothing is logged yet');
    await wa.locator('[data-open]').click();
    await sleep(400);
    await shot(win, 'tracker-empty');
    ok(await win.locator('.chart-empty').count() >= 1 && (await win.locator('.tstats').textContent()).includes('once something is logged'), 'its page opens with empty charts, and the statistics say they come once something is logged');
    ok(app.errors.length === 0, 'and without errors');
    await win.click('[data-back]');
    await sleep(200);
    for (const bad of ['1,2,3', '1,23,4', '12,3456', '1e3', 'Infinity', '.', '-']) {
      await wa.locator('[name=v]').fill(bad);
      await wa.locator('[name=v]').press('Enter');
      await sleep(120);
    }
    ok((await data(win)).entries.filter((e) => e.trackerId === water.id).length === 0, '“1,2,3”, “1,23,4”, “12,3456”, “1e3”, “Infinity”, “.” and “-” aren’t taken as numbers');
    await wa.locator('[name=v]').fill('0,5');
    await wa.locator('[name=v]').press('Enter');
    await sleep(200);
    await wa.locator('[name=v]').fill('1.25');
    await wa.locator('[name=v]').press('Enter');
    await sleep(200);
    ok((await data(win)).entries.filter((e) => e.trackerId === water.id).map((e) => e.v).join() === '0.5,1.25', '“0,5” (a decimal comma) is 0.5');
    ok((await wa.textContent()).includes('1 L to go'), 'an “at least” goal counts what’s still to go (1 L to go)');
    // Edit the tracker: the goal comes back exactly, and switching to "adds up" keeps the entries.
    await wa.locator('[data-menu]').click();
    await sleep(150);
    await win.locator('.menu .menu-item', { hasText: 'Edit tracker' }).click();
    await sleep(200);
    m = modal(win);
    ok(await m.locator('[name=goal]').inputValue() === '2.75' && await m.locator('[name=goalDir]').inputValue() === 'min' && await m.locator('[name=unit]').inputValue() === 'L', 'editing shows the goal, its kind and the unit as saved');
    await m.locator('[name=goal]').fill('');
    await primary(win);
    d = await data(win);
    ok(d.trackers.find((t) => t.id === water.id).goal === null && d.entries.filter((e) => e.trackerId === water.id).length === 2, 'clearing the goal removes it and keeps the entries');
    // Delete it.
    await wa.locator('[data-menu]').click();
    await sleep(150);
    await win.locator('.menu .menu-item', { hasText: 'Delete tracker' }).click();
    await sleep(200);
    ok((await modal(win).textContent()).includes('This also deletes its 2 logged entries'), 'deleting asks first, saying its 2 entries go too');
    await modal(win).locator('.btn.danger').click();
    await sleep(250);
    d = await data(win);
    ok(!d.trackers.some((t) => t.id === water.id) && !d.entries.some((e) => e.trackerId === water.id), 'deleting a number tracker removes it and its entries');
    // Edit a word from the history.
    await mc.locator('[data-open]').click();
    await sleep(400);
    await win.locator('.hist-item', { hasText: 'tired' }).first().click();
    await sleep(200);
    m = modal(win);
    ok(await m.locator('[data-text]').inputValue() === 'tired', 'a word opens in the entry editor');
    await m.locator('[data-text]').fill('sleepy');
    await primary(win);
    ok((await data(win)).entries.filter((e) => e.trackerId === mood.id && e.text === 'sleepy').length === 1, 'and can be changed');
    await win.click('[data-back]');
    await sleep(200);

    console.log('Timers can’t log to number or words trackers');
    await go(win, '#timers');
    const opts = await win.$$eval('select option', (os) => os.map((o) => o.value));
    ok(![weight.id, cal.id, mood.id].some((id) => opts.includes(id)), 'the “log to a tracker” lists leave them out');

    // ---- History: 45 days of each.
    await win.evaluate(([wid, cid, mid, base]) => {
      const at = (daysAgo, h) => { const d = new Date(); d.setDate(d.getDate() - daysAgo); d.setHours(h, 0, 0, 0); return d.getTime(); };
      const moods = ['happy', 'calm', 'tired', 'happy', 'stressed', 'happy', 'calm'];
      window.__cadenceTest.commit((d) => {
        for (let i = 1; i <= 45; i++) {
          if (i % 5 !== 0) d.entries.push({ id: `w${i}`, trackerId: wid, t: at(i, 7), v: Math.round((182 + i * 0.2) * 10) / 10 });
          d.entries.push({ id: `c${i}a`, trackerId: cid, t: at(i, 12), v: 800 });
          d.entries.push({ id: `c${i}b`, trackerId: cid, t: at(i, 19), v: 1100 + (i % 3) * 200, note: i % 2 ? 'Dinner' : undefined });
          d.entries.push({ id: `m${i}`, trackerId: mid, t: at(i, 9 + (i % 10)), text: moods[i % 7] });
        }
      });
    }, [weight.id, cal.id, mood.id]);
    d = await data(win);
    const from = startOfDay(Date.now()) - 29 * DAY;
    const inRange = (id) => d.entries.filter((e) => e.trackerId === id && e.t >= from);

    console.log('The page of a measurement (weight)');
    await go(win, '#trackers');
    await win.locator('.tcard', { hasText: 'Weight' }).locator('[data-open]').click();
    await sleep(500);
    const tiles = await win.locator('.tiles').textContent();
    ok(tiles.includes('Latest') && tiles.includes('181.8 lb') && tiles.includes('To goal') && tiles.includes('11.8 lb'), 'tiles: latest 181.8 lb, 11.8 lb to the goal');
    ok(/Trend−[\d.]+ lbper week/.test(tiles), `tiles: the trend is downward, in lb per week (${tiles.match(/Trend[^a-z]*/)?.[0]})`);
    ok(await win.locator('[data-c1] circle.pt').count() === inRange(weight.id).length, `every entry in the last 30 days is a point (${inRange(weight.id).length})`);
    ok(await win.locator('[data-c1] .ref').count() === 1 && (await win.locator('[data-c1] .ref-label').textContent()) === 'Goal 170 lb', 'the goal is a line labelled “Goal 170 lb”');
    const wl = await win.locator('[data-c1] .legend').textContent();
    ok(wl.includes('7-day average') && wl.includes('Trend'), 'with the 7-day average and the trend line');
    await win.locator('[data-c1] svg g[data-tip]').last().hover();
    await sleep(200);
    ok((await win.locator('[data-c1] .chart-tip').textContent()).includes('181.8 lb'), 'hovering the last point shows 181.8 lb');
    ok(await win.locator('[data-cx="dow"] svg.chart').count() === 1 && await win.locator('[data-cx="dist"] svg.chart').count() === 1 && await win.locator('[data-cx="hour"] svg.chart').count() === 1 && await win.locator('[data-c2] svg.chart').count() === 1, 'day of the week, distribution, hour and time of day are drawn');
    const cells = await win.locator('.hm-grid i').count();
    ok(cells >= 365 && cells <= 371, `a year of days (${cells} squares)`);
    ok(await win.locator('.hm-grid i:not(.l0)').count() === d.entries.filter((e) => e.trackerId === weight.id && e.t >= startOfDay(Date.now()) - 371 * DAY).map((e) => dayKey(e.t)).filter((k, i, a) => a.indexOf(k) === i).length, 'each day with a weigh-in is filled in');
    const heads = await win.$$eval('table.stats thead th', (ths) => ths.map((t) => t.textContent));
    ok(heads.join('|') === '|Last 30 days|The 30 days before|All time', 'the statistics compare the last 30 days, the 30 before, and all time');
    const rowsW = await win.$$eval('table.stats tbody th', (ths) => ths.map((t) => t.textContent));
    ok(['Average', 'Median', 'Lowest', 'Highest', 'Spread (std. deviation)', 'Change', 'Trend', 'Days at goal (at most 170 lb)'].every((r) => rowsW.includes(r)), 'with average, median, lowest, highest, spread, change, trend and days at goal');
    const allW = d.entries.filter((e) => e.trackerId === weight.id).map((e) => e.v);
    const lowCell = await win.$eval('table.stats tbody tr:nth-child(' + (rowsW.indexOf('Lowest') + 1) + ') td:nth-child(4)', (td) => td.textContent);
    ok(lowCell.startsWith(`${Math.min(...allW)} lb`), `all-time lowest is ${Math.min(...allW)} lb (${lowCell})`);
    await shot(win, 'tracker-weight');
    await win.locator('[data-cx="dow"]').scrollIntoViewIfNeeded();
    await sleep(150);
    await shot(win, 'tracker-weight-2');
    await win.locator('table.stats').scrollIntoViewIfNeeded();
    await sleep(150);
    await shot(win, 'tracker-weight-3');
    await win.click('[data-range="365"]');
    await sleep(400);
    ok(await win.locator('[data-c1] circle.pt').count() === d.entries.filter((e) => e.trackerId === weight.id).length, 'a year shows every entry');
    await win.click('[data-range="30"]');
    await sleep(300);

    console.log('The page of a daily total (calories)');
    await win.click('[data-back]');
    await sleep(200);
    await win.locator('.tcard', { hasText: 'Calories' }).locator('[data-open]').click();
    await sleep(500);
    const ct = await win.locator('.tiles').textContent();
    ok(ct.includes('1,850 kcal') && ct.includes('150 kcal left') && ct.includes('Goal met'), 'tiles: today 1,850 kcal, 150 left, and how many days met the goal');
    const calDays = new Set(inRange(cal.id).map((e) => dayKey(e.t)));
    ok(await win.locator('[data-c1] g.bar').count() === calDays.size, `a bar for each logged day in the range (${calDays.size})`);
    ok(await win.locator('[data-c1] .ref').count() === 1 && (await win.locator('[data-c1] .legend').textContent()).includes('7-day average'), 'with the goal line and the 7-day average');
    const rowsC = await win.$$eval('table.stats tbody th', (ths) => ths.map((t) => t.textContent));
    ok(['Total', 'Average per logged day', 'Median day', 'Lowest day', 'Highest day', 'Average entry', 'Goal met (at most 2,000 kcal)'].every((r) => rowsC.includes(r)), 'statistics: total, average and median day, lowest and highest day, average entry, goal met');
    const totalAll = d.entries.filter((e) => e.trackerId === cal.id).reduce((a, e) => a + e.v, 0);
    const totalCell = await win.$eval(`table.stats tbody tr:nth-child(${rowsC.indexOf('Total') + 1}) td:nth-child(4)`, (td) => td.textContent);
    const want = await win.evaluate((x) => `${x.toLocaleString(undefined, { maximumFractionDigits: 2 })} kcal`, totalAll);
    ok(totalCell === want, `all-time total ${want}`);
    const goalCell = await win.$eval(`table.stats tbody tr:nth-child(${rowsC.indexOf('Goal met (at most 2,000 kcal)') + 1}) td:nth-child(2)`, (td) => td.textContent);
    const byDay = {};
    for (const e of inRange(cal.id)) byDay[dayKey(e.t)] = (byDay[dayKey(e.t)] || 0) + e.v;
    const metDays = Object.values(byDay).filter((v) => v <= 2000).length;
    ok(goalCell === `${metDays} of ${Object.keys(byDay).length} days`, `goal met on ${metDays} of ${Object.keys(byDay).length} days`);
    ok((await win.locator('.hist-day').first().textContent()).includes('total 1,850 kcal') && (await win.locator('.hist').textContent()).includes('Pasta'), 'the history shows each day’s total and the notes');
    await shot(win, 'tracker-calories');
    await win.locator('[data-cx="dow"]').scrollIntoViewIfNeeded();
    await sleep(150);
    await shot(win, 'tracker-calories-2');
    await win.locator('table.stats').scrollIntoViewIfNeeded();
    await sleep(150);
    await shot(win, 'tracker-calories-3');
    // Edit an entry from the history.
    await win.locator('.hist-item', { hasText: 'Pasta' }).click();
    await sleep(200);
    m = modal(win);
    ok(await m.locator('[data-val]').inputValue() === '650' && await m.locator('[data-note]').inputValue() === 'Pasta', 'an entry opens with its number and note');
    await m.locator('[data-val]').fill('seven');
    await m.locator('.btn.primary').click();
    await sleep(150);
    ok(/Type a number/.test(await m.locator('[data-err]').textContent()), 'a value that isn’t a number is refused');
    await m.locator('[data-val]').fill('700');
    await m.locator('[data-note]').fill('');
    await primary(win);
    const edited = (await data(win)).entries.find((e) => e.id === ce[0].id);
    ok(edited.v === 700 && !('note' in edited), 'saving changes the number and clears the note');
    // Add one by hand.
    await win.click('[data-add-entry]');
    await sleep(200);
    m = modal(win);
    await m.locator('[data-val]').fill('300');
    await m.locator('[data-note]').fill('Snack');
    await primary(win);
    ok((await data(win)).entries.some((e) => e.trackerId === cal.id && e.v === 300 && e.note === 'Snack'), 'Add entry takes a number and a note');

    console.log('The page of a words tracker (mood)');
    await win.click('[data-back]');
    await sleep(200);
    await win.locator('.tcard', { hasText: 'Mood' }).locator('[data-open]').click();
    await sleep(500);
    d = await data(win);
    const counts = {};
    for (const e of inRange(mood.id)) counts[e.text.toLowerCase()] = (counts[e.text.toLowerCase()] || 0) + 1;
    const ranked = Object.entries(counts).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
    const firstRow = (await win.locator('.hbar-k').first().textContent()).toLowerCase();
    ok(firstRow === ranked[0][0] && await win.locator('.hbar').count() === ranked.length, `Most used: ${ranked.map((r) => `${r[0]} ${r[1]}`).join(', ')}`);
    ok((await win.locator('[data-c1] .legend').textContent()).toLowerCase().includes(ranked[0][0]), 'words per day has a colour for each of the top words');
    const mt = await win.locator('.tiles').textContent();
    ok(mt.includes('Different words') && mt.includes(String(ranked.length)), `tiles: ${ranked.length} different words`);
    const rowsM = await win.$$eval('table.stats tbody th', (ths) => ths.map((t) => t.textContent));
    ok(['Different words', 'Most common', 'Busiest weekday', 'Busiest hour'].every((r) => rowsM.includes(r)), 'statistics: different words, most common, busiest weekday and hour');
    await shot(win, 'tracker-mood');
    await win.locator('[data-cx="dow"]').scrollIntoViewIfNeeded();
    await sleep(150);
    await shot(win, 'tracker-mood-2');
    await win.locator('table.stats').scrollIntoViewIfNeeded();
    await sleep(150);
    await shot(win, 'tracker-mood-3');

    console.log('Today and the calendar');
    await go(win, '#today');
    const tc = win.locator('.tgrid.compact .tcard', { hasText: 'Calories' });
    await tc.locator('[name=v]').fill('100');
    await tc.locator('[name=v]').press('Enter');
    await sleep(250);
    d = await data(win);
    const todayCal = d.entries.filter((e) => e.trackerId === cal.id && e.t >= startOfDay(Date.now())).reduce((a, e) => a + e.v, 0);
    const todayTxt = await win.evaluate((x) => `${x.toLocaleString(undefined, { maximumFractionDigits: 2 })} kcal`, todayCal);
    ok(todayCal === 700 + 1200 + 300 + 100 && (await tc.textContent()).includes(todayTxt), `logging from Today works (${todayTxt} today)`);
    await go(win, '#calendar');
    await win.click('[data-view="year"]');
    await sleep(300);
    await win.selectOption('[data-heat]', cal.id);
    await sleep(300);
    ok(((await win.locator('.yd.today').getAttribute('title')) || '').includes(`Calories: ${todayTxt}`), 'the year view can shade by the daily calories');

    console.log('Still there after a restart');
    await T(win, 'saveNow');
    errors.push(...app.errors);
    await app.close();
    app = await launch({ userData: dir });
    win = app.win;
    d = await data(win);
    const w2 = d.trackers.find((t) => t.id === weight.id);
    ok(w2.type === 'number' && w2.unit === 'lb' && w2.agg === 'avg' && w2.goal === 170 && d.trackers.find((t) => t.id === cal.id).notes === true, 'the trackers keep their settings');
    ok(d.entries.some((e) => e.trackerId === mood.id && e.text === 'Happy') && d.entries.some((e) => e.trackerId === cal.id && e.note === 'Snack'), 'and the numbers, notes and words');
    errors.push(...app.errors);
    ok(errors.length === 0, `no errors (${errors.join(' | ')})`);
  } finally {
    await app.close();
    await removeDir(dir);
  }
}

// ------------------------------------------------------------------ streaks
async function streaks() {
  console.log('Streaks: the flame button, the streak window and its rule');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cadence-streaks-'));
  let app = await launch({ userData: dir });
  let { win } = app;
  const errors = [];
  const at = (daysAgo, h, m = 0) => { const d = new Date(); d.setDate(d.getDate() - daysAgo); d.setHours(h, m, 0, 0); return d.getTime(); };
  // Expected streaks worked out here the same way: intervals counted from Sunday Jan 2 2000.
  const EPOCH = new Date(2000, 0, 2).getTime();
  const dayIdx = (ms) => { const d = new Date(ms); d.setHours(0, 0, 0, 0); return Math.round((d.getTime() - EPOCH) / DAY); };
  const weekIdx = (ms) => { const d = new Date(ms); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - d.getDay()); return Math.floor(Math.round((d.getTime() - EPOCH) / DAY) / 7); };
  const expectRun = (times, idxOf, need = 1) => {
    const c = {};
    for (const t of times) c[idxOf(t)] = (c[idxOf(t)] || 0) + 1;
    const now = idxOf(Date.now());
    let i = (c[now] || 0) >= need ? now : now - 1, n = 0;
    while ((c[i] || 0) >= need) { n++; i--; }
    return n;
  };
  // The streak is on a tracker's page (its Streak tile), not on the cards.
  const page = async (name) => {
    await go(win, '#trackers');
    if (await win.$('.tdetail [data-back]')) { await win.click('.tdetail [data-back]'); await sleep(200); }
    await win.locator('.tcard', { hasText: name }).locator('[data-open]').click();
    await win.waitForSelector('.tile-streak');
    return win.locator('.tile-streak');
  };
  const tileV = () => win.locator('.tile-streak .tile-v').textContent();
  const stk = () => win.locator('.modal-backdrop .stk');
  try {
    await win.evaluate(() => window.__cadenceTest.commit((d) => { d.settings.sound = 'none'; d.settings.bringToFront = false; }));
    // Brushed teeth: twice a day for 6 days, once 7 days ago, twice 8–10 days ago; once so far today.
    const teeth = [];
    for (let i = 1; i <= 10; i++) { teeth.push(at(i, 8)); if (i !== 7) teeth.push(at(i, 21)); }
    teeth.push(at(0, 0, 5));
    const gym = [[0, 40], [1, 45], [2, 35], [3, 10], [4, 50]];
    const cal = [[0, 1500], [1, 1900], [2, 1800], [3, 1950], [4, 2600], [5, 1700]];
    await win.evaluate(([teeth, gym, cal]) => {
      const at = (daysAgo, h, m = 0) => { const d = new Date(); d.setDate(d.getDate() - daysAgo); d.setHours(h, m, 0, 0); return d.getTime(); };
      window.__cadenceTest.commit((d) => {
        d.trackers.push({ id: 'teeth', name: 'Brushed teeth', type: 'tap', color: 0, createdAt: Date.now() });
        d.trackers.push({ id: 'gym', name: 'Gym', type: 'stopwatch', phases: ['Workout'], color: 1, createdAt: Date.now() });
        d.trackers.push({ id: 'cal', name: 'Calories', type: 'number', unit: 'kcal', agg: 'sum', goal: 2000, goalDir: 'max', color: 2, createdAt: Date.now() });
        teeth.forEach((t, i) => d.entries.push({ id: `t${i}`, trackerId: 'teeth', t }));
        gym.forEach(([ago, min], i) => { const s = at(ago, 0, 10); d.entries.push({ id: `g${i}`, trackerId: 'gym', t: s, marks: [s, s + min * 60000] }); });
        cal.forEach(([ago, v], i) => d.entries.push({ id: `c${i}`, trackerId: 'cal', t: at(ago, 0, 20), v }));
      });
    }, [teeth, gym, cal]);
    await go(win, '#trackers');

    const daily1 = expectRun(teeth, dayIdx);
    ok(await win.locator('.tcard').count() === 3 && await win.locator('[data-streak]').count() === 0, 'the cards stay simple: no streak on them');
    let tile = await page('Brushed teeth');
    ok(await tileV() === `${daily1} days` && /\blit\b/.test(await tile.getAttribute('class')), `on the tracker’s page the Streak tile shows it: by default a day with anything logged, ${daily1} days, lit`);
    await shot(win, 'streak-tile');
    await tile.click();
    await win.waitForSelector('.modal-backdrop .stk');
    ok(await stk().locator('[data-stk-cur]').textContent() === String(daily1) && (await stk().textContent()).includes('Done today'), `the streak window shows ${daily1} days in a row, done today`);
    ok(await stk().locator('.stk-strip i').count() === 35 && await stk().locator('.stk-strip i.now').count() === 1 && await stk().locator('.stk-strip i.done').count() === daily1, 'with the last 35 days, today marked, the done days filled');
    await shot(win, 'streak-window');

    // At least twice a day: today (once so far) isn't done, and 7 days ago (once) broke the run.
    await stk().locator('[name=need]').fill('2');
    await sleep(300);
    const daily2 = expectRun(teeth, dayIdx, 2);
    ok(daily2 === 6 && await stk().locator('[data-stk-cur]').textContent() === '6', 'at least twice a day: 6 days in a row (once 7 days ago broke it)');
    let txt = await stk().textContent();
    ok(txt.includes('Not done today yet (1 of 2 times)') && txt.includes('make the streak 7 days'), 'it says today isn’t done yet: 1 of 2 times, do it to make it 7');
    ok(await stk().locator('[data-stk-longest]').textContent() === '6 days' && (await stk().locator('.stk-best li').count()) === 2, 'longest 6 days; the best streaks list both runs');
    ok((await stk().locator('.stk-best li').first().textContent()).includes('going'), 'the one still going is marked');
    let d = await data(win);
    ok(JSON.stringify(d.trackers.find((t) => t.id === 'teeth').streak) === JSON.stringify({ every: 1, unit: 'day', by: 'times', need: 2 }), 'the rule is saved on the tracker');
    await shot(win, 'streak-window-2');
    await modal(win).locator('.btn.primary').click();
    await sleep(250);
    ok(await tileV() === '6 days' && (await win.locator('.tile-streak .tile-s').textContent()).startsWith('longest 6 days'), 'the tile follows: 6 days, longest 6');
    await win.locator('.tdetail-card [data-log]').click();
    await sleep(300);
    ok(await tileV() === '7 days', 'brushing again today makes it 7');

    // Weeks, and every few days.
    await win.locator('.tile-streak').click();
    await win.waitForSelector('.modal-backdrop .stk');
    await stk().locator('[name=need]').fill('1');
    await stk().locator('[name=unit]').selectOption('week');
    await sleep(300);
    const weeks = expectRun([...teeth, Date.now()], weekIdx);
    ok(await stk().locator('[data-stk-cur]').textContent() === String(weeks) && (await stk().textContent()).includes(`${weeks === 1 ? 'week' : 'weeks'} in a row`) && await stk().locator('.stk-strip i').count() === 26, `once a week: ${weeks} ${weeks === 1 ? 'week' : 'weeks'} in a row, over the last 26 weeks`);
    await stk().locator('[name=every]').fill('3');
    await stk().locator('[name=unit]').selectOption('day');
    await sleep(300);
    ok((await stk().locator('[name=unit] option[value=day]').textContent()) === 'days' && (await stk().textContent()).includes('every 3 days'), 'every 3 days: the words follow (“days”, “every 3 days”)');
    d = await data(win);
    ok(d.trackers.find((t) => t.id === 'teeth').streak.every === 3, 'and it’s saved');
    await modal(win).locator('.btn.primary').click();
    await sleep(200);

    // A stopwatch by minutes.
    await (await page('Gym')).click();
    await win.waitForSelector('.modal-backdrop .stk');
    ok(await stk().locator('[name=by] option[value=minutes]').count() === 1, 'a stopwatch can count by minutes');
    await stk().locator('[name=by]').selectOption('minutes');
    await stk().locator('[name=need]').fill('30');
    await sleep(300);
    txt = await stk().textContent();
    ok(await stk().locator('[data-stk-cur]').textContent() === '3' && txt.includes('Done today (40 of 30 min)'), 'at least 30 minutes a day: 3 days (10 minutes 3 days ago broke it), done today with 40');
    await modal(win).locator('.btn.primary').click();
    await sleep(200);

    // A daily total against its goal.
    await (await page('Calories')).click();
    await win.waitForSelector('.modal-backdrop .stk');
    await stk().locator('[name=by]').selectOption('goal');
    await sleep(300);
    txt = await stk().textContent();
    ok(await stk().locator('[data-stk-cur]').textContent() === '4' && txt.includes('Done today (1,500 kcal)') && await stk().locator('.stk-need').isHidden(), 'goal met (at most 2,000 kcal): 4 days (2,600 four days ago broke it), done today at 1,500');
    await stk().locator('[name=unit]').selectOption('week');
    await sleep(300);
    ok(await stk().locator('[name=by] option[value=goal]').isDisabled() && await stk().locator('[name=by]').inputValue() === 'times', 'a daily total’s goal can’t be judged a week at a time: that choice is turned off');
    await stk().locator('[name=unit]').selectOption('day');
    await stk().locator('[name=by]').selectOption('goal');
    await sleep(300);
    await modal(win).locator('.btn.primary').click();
    await sleep(200);

    // The tracker's page and Today.
    await sleep(300);
    const tiles = await win.locator('.tiles').textContent();
    ok(tiles.includes('Streak4 days') && tiles.includes('every day'), 'the page’s Streak tile follows the rule (4 days)');
    ok((await win.$$eval('table.stats tbody th', (a) => a.map((x) => x.textContent))).includes('Most days in a row'), 'the statistics call the plain run “Most days in a row”');
    ok(await win.locator('.tdetail-card [data-streak]').count() === 0, 'the card on the page stays simple too');
    await go(win, '#today');
    await sleep(300);
    ok(await win.locator('.tgrid.compact .tcard').count() === 3 && await win.locator('[data-streak]').count() === 0, 'and so do the cards on Today');

    await T(win, 'saveNow');
    errors.push(...app.errors);
    await app.close();
    app = await launch({ userData: dir });
    win = app.win;
    d = await data(win);
    ok(d.trackers.find((t) => t.id === 'cal').streak.by === 'goal' && d.trackers.find((t) => t.id === 'gym').streak.need === 30, 'the rules are kept after a restart');
    errors.push(...app.errors);
    ok(errors.length === 0, `no errors (${errors.join(' | ')})`);
  } finally {
    await app.close();
    await removeDir(dir);
  }
}

main().then(streaks).then(() => console.log(`\nAll ${passed} tracker checks passed.`)).catch((e) => {
  console.error(e);
  console.log(`\n${passed} passed before the failure.`);
  process.exit(1);
});
