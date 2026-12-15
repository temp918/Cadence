// Builds the Exercise basics folder (ui/renderer/library/exercise.json and exercise/): how the body works
// and adapts to exercise, for beginners. Pictures from OpenStax and Everkinetic via Wikimedia Commons,
// animations drawn for Cadence, and flashcard decks.
//   node build/exercise.js            (OFFLINE=1 skips the link check)
'use strict';
const { writeLibrary } = require('./study/write-lib');
const body = require('./exercise/body');
const training = require('./exercise/training');

// Reading order: map, start, the six body systems, then recovery, training, exercises, plan.
const guides = (pics) => {
  const t = training(pics);
  return [require('./exercise/map'), t.start, ...body(pics), t.recovery, t.training, t.library, t.plan];
};

writeLibrary(
  {
    id: 'exercise',
    version: 1,
    folder: { id: 'lib-exercise', title: 'Exercise basics', color: 2 },
    credit:
      'Readings, animations and cards written for Cadence. Anatomy figures from OpenStax Anatomy and Physiology (Rice University) and exercise illustrations by Everkinetic, via Wikimedia Commons under Creative Commons licences, credited under each one. Videos link to Crash Course, TED-Ed and TED. General education, not medical advice.',
    images: require('./exercise/images'),
    guides: [guides],
    decks: require('./exercise/decks'),
  },
  { offline: !!process.env.OFFLINE }
).catch((e) => {
  console.error(e.message);
  process.exit(1);
});
