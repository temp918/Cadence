// Builds the CompTIA A+ folder (ui/renderer/library/aplus.json and aplus/): readings for every domain of
// Core 1 (220-1201) and Core 2 (220-1202), V15 objectives document version 4.0, with pictures from
// Wikimedia Commons and diagrams drawn for Cadence, and a flashcard deck per domain.
//   node build/aplus.js            (OFFLINE=1 skips the link check)
'use strict';
const fs = require('fs');
const path = require('path');
const { writeLibrary } = require('./study/write-lib');

const dir = path.join(__dirname, 'aplus');
const has = (f) => fs.existsSync(path.join(dir, f + '.js'));
const GUIDES = ['map', 'start', 'c1-mobile', 'c1-network', 'c1-hardware', 'c1-virt', 'c1-trouble', 'c2-os', 'c2-security', 'c2-software', 'c2-ops'].filter(has).map((f) => require(`./aplus/${f}`));
const DECKS = fs.existsSync(path.join(dir, 'decks.js')) ? require('./aplus/decks') : [];
const IMAGES = has('images') ? require('./aplus/images') : [];

writeLibrary(
  {
    id: 'aplus',
    version: 1,
    folder: { id: 'lib-aplus', title: 'CompTIA A+', color: 6 },
    credit:
      'Readings, diagrams and cards written for Cadence from the official CompTIA A+ Core 1 (220-1201) and Core 2 (220-1202) exam objectives (V15, document version 4.0). Video links go to Professor Messer’s free course. Photos from Wikimedia Commons, credited under each one. CompTIA and A+ are trademarks of CompTIA, Inc.; this folder isn’t made or endorsed by CompTIA.',
    images: IMAGES,
    guides: GUIDES,
    decks: DECKS,
  },
  { offline: !!process.env.OFFLINE }
).catch((e) => {
  console.error(e.message);
  process.exit(1);
});
