// Seed data for screenshot comparisons: every section filled in, relative to a fixed "now".
// NOW is the run's real start time (CADENCE_FIXTURE_NOW, ms; whole minute), so nothing in it is overdue on the real
// clock either: the apps load once on the real clock before the tests freeze it.
const NOW = +process.env.CADENCE_FIXTURE_NOW || Math.floor(Date.now() / 60000) * 60000;
const DAY = 86400000;
const pad = (n) => String(n).padStart(2, '0');
const key = (t) => { const d = new Date(t); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const at = (daysAgo, h, m = 0) => { const d = new Date(NOW - daysAgo * DAY); d.setHours(h, m, 0, 0); return d.getTime(); };
const monthsBack = (t, n) => { const d = new Date(t); d.setMonth(d.getMonth() - n); return d.getTime(); };
const card = (id, term, def, extra = {}) => ({ id, term, def, stage: 0, level: -1, due: null, seen: 0, right: 0, wrong: 0, last: null, ...extra });

function fixture({ theme = 'light' } = {}) {
  const entries = [];
  let n = 0;
  for (let d = 0; d < 40; d++) {
    for (let i = 0; i < (d * 7) % 5; i++) entries.push({ id: `e${n++}`, trackerId: 'trk1', t: at(d, 7 + ((d * 3 + i * 5) % 14), (i * 17) % 60) });
    if (d % 2 === 0) {
      const s = at(d, 6 + (d % 4), 15);
      entries.push({ id: `e${n++}`, trackerId: 'trk2', t: s, marks: [s, s + 22 * 60000 + d * 30000, s + 41 * 60000 + d * 45000] });
    }
  }
  return {
    version: 1,
    settings: { theme, hour12: true, scrollHour: 7, sound: 'none', volume: 0.7, popup: true, bringToFront: false, closeToTray: true, launchAtLogin: false, gpu: false, quoteRemind: false, quoteTime: 540, updateDir: require('path').join(require('os').tmpdir(), 'cadence-no-updates-here') },
    routines: [
      { id: 'r1', days: [1, 2, 3, 4, 5], since: null, until: null, title: 'Deep work', start: 540, end: 690, color: 0, notes: 'Phone in the other room', images: [], alarmStart: true, alarmEnd: false },
      { id: 'r2', days: [0, 1, 2, 3, 4, 5, 6], since: null, until: null, title: 'Sleep', start: 1380, end: 420, color: 5, notes: '', images: [], alarmStart: false, alarmEnd: false },
      { id: 'r3', days: [1, 3, 5], since: null, until: null, title: 'Gym', start: 1050, end: 1140, color: 2, notes: '', images: [], alarmStart: true, alarmEnd: true },
      { id: 'r4', days: [0, 1, 2, 3, 4, 5, 6], since: null, until: null, title: 'Lunch', start: 750, end: 810, color: 3, notes: '', images: [], alarmStart: false, alarmEnd: false },
      { id: 'r5', days: [2, 4], since: null, until: null, title: 'Spanish class', start: 900, end: 975, color: 6, notes: 'Bring workbook', images: [], alarmStart: true, alarmEnd: false },
    ],
    exceptions: { r3: { [key(at(0, 0))]: { start: 1080, end: 1170 } } },
    events: [
      { id: 'ev1', date: key(at(-1, 0)), title: 'Dentist', start: 600, end: 660, color: 1, notes: 'Dr. Ruiz', images: [], alarmStart: true, alarmEnd: false },
      { id: 'ev2', date: key(at(0, 0)), title: 'Call with Sam', start: 720, end: 750, color: 4, notes: '', images: [], alarmStart: false, alarmEnd: false },
      { id: 'ev3', date: key(at(-9, 0)), title: 'Flight to Denver', start: 480, end: 690, color: 7, notes: '', images: [], alarmStart: true, alarmEnd: false },
      { id: 'ev4', date: key(at(6, 0)), title: 'Birthday dinner', start: 1140, end: 1260, color: 1, notes: '', images: [], alarmStart: false, alarmEnd: false },
    ],
    trackers: [
      { id: 'trk1', name: 'Glass of water', type: 'tap', phases: [], phaseColors: [], color: 0, images: [], running: null, createdAt: at(45, 9) },
      { id: 'trk2', name: 'Morning run', type: 'stopwatch', phases: ['Run', 'Cool down'], phaseColors: [2, 4], color: 2, images: [], running: null, createdAt: at(45, 9) },
    ],
    entries,
    presets: [60, 300, 600, 900, 1500, 1800, 2700, 3600],
    timers: [
      { id: 'tm1', label: 'Tea', duration: 240000, endAt: NOW + 150000, remaining: null, state: 'running', createdAt: NOW - 90000, trackerId: null, logged: false },
      { id: 'tm2', label: 'Laundry', duration: 2700000, endAt: null, remaining: 1200000, state: 'paused', createdAt: NOW - 1500000, trackerId: null, logged: false },
    ],
    stopwatches: [
      { id: 'sw1', label: 'Reading', trackerId: null, elapsed: 754000, since: null, state: 'paused', startedAt: NOW - 3600000, doneAt: null, logged: false },
    ],
    tasks: [
      { id: 't1', title: 'Email the landlord', date: key(at(0, 0)), done: false, doneAt: null, createdAt: at(0, 8) },
      { id: 't2', title: 'Pick up dry cleaning', date: key(at(0, 0)), done: true, doneAt: at(0, 9), createdAt: at(0, 8) },
      { id: 't3', title: 'Renew passport photos', date: key(at(1, 0)), done: false, doneAt: null, createdAt: at(1, 8) },
      { id: 't4', title: 'Water the plants', date: key(at(0, 0)), done: false, doneAt: null, createdAt: at(0, 8, 5) },
    ],
    reminders: [
      { id: 'rm1', title: 'Change toothbrush head', every: 90, unit: 'days', from: key(at(80, 0)), time: 540, repeat: true, images: [], notified: null, archived: false, history: [], createdAt: at(80, 9) },
      // Overdue by 10 days and already rung (so no alarm comes up over the screenshots).
      { id: 'rm2', title: 'Replace furnace filter', every: 3, unit: 'months', from: key(monthsBack(at(10, 0), 3)), time: 600, repeat: true, images: [], notified: key(at(10, 0)), archived: false, history: [], createdAt: at(100, 9) },
    ],
    goals: [
      { id: 'g1', title: 'Run a half marathon', why: 'Prove I can', due: key(at(-60, 0)), measure: 'steps', color: 2, images: [], start: 0, target: null, current: 0, unit: '',
        steps: [{ id: 's1', title: 'Run 5k without stopping', done: true, doneAt: at(20, 8) }, { id: 's2', title: 'Run 10k', done: true, doneAt: at(5, 8) }, { id: 's3', title: 'Run 15k', done: false, doneAt: null }, { id: 's4', title: 'Sign up for a race', done: false, doneAt: null }],
        status: 'active', achievedAt: null, createdAt: at(40, 9) },
      { id: 'g2', title: 'Read 24 books', why: '', due: key(at(-295, 0)), measure: 'number', color: 6, images: [], start: 0, target: 24, current: 7, unit: 'books', steps: [], status: 'active', achievedAt: null, createdAt: at(70, 9) },
      { id: 'g3', title: 'Learn to make bread', why: '', due: null, measure: 'none', color: 3, images: [], start: 0, target: null, current: 0, unit: '', steps: [], status: 'active', achievedAt: null, createdAt: at(10, 9) },
      { id: 'g4', title: 'Clean out the garage', why: '', due: null, measure: 'none', color: 4, images: [], start: 0, target: null, current: 0, unit: '', steps: [], status: 'achieved', achievedAt: at(12, 15), createdAt: at(30, 9) },
    ],
    decks: [
      { id: 'd1', title: 'Spanish verbs', description: 'Present tense', color: 0, answerWithTerm: false, createdAt: at(20, 9), cards: [
        card('c1', 'hablar', 'to speak', { stage: 2, level: 1, due: key(at(0, 0)), seen: 4, right: 3, wrong: 1, last: at(2, 9) }),
        card('c2', 'comer', 'to eat', { stage: 1, level: 0, seen: 2, right: 1, wrong: 1, last: at(2, 9) }),
        card('c3', 'vivir', 'to live'), card('c4', 'tener', 'to have'), card('c5', 'ir', 'to go'),
      ] },
      { id: 'd2', title: 'Capitals', description: '', color: 3, answerWithTerm: true, createdAt: at(5, 9), cards: [card('c6', 'France', 'Paris'), card('c7', 'Japan', 'Tokyo'), card('c8', 'Kenya', 'Nairobi')] },
    ],
    quotes: [
      { id: 'q1', text: 'The secret of getting ahead is getting started.', by: 'Mark Twain', images: [], createdAt: at(30, 9) },
    ],
    quotePick: { date: key(at(0, 0)), id: 'q1' },
    quoteNotified: key(at(0, 0)),
    seeded: { quote: true },
  };
}

module.exports = { NOW, fixture, key, at };
