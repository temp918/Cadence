// Exercise reading 0: the syllabus map. The cornerstone topics cut down to their bare components, with
// where to go deeper on each: mostly videos and a free textbook, and only the few papers worth knowing.
'use strict';
const { res, key, ul } = require('../study/html');
const { cc, ted, os, paper, page } = require('./common');

const map = (items) => `<ol class="g-map">${items.map(([head, body]) => `<li><b>${head}</b>: ${body}</li>`).join('')}</ol>`;
const topic = (id, title, items, links) => ({ id, title, html: `${map(items)}\n${res(links)}` });

module.exports = {
  key: 'map',
  title: 'Syllabus map',
  subtitle: 'The cornerstones of how the body works and how it adapts to exercise, each cut down to its bare components, with the best places to go deeper',
  intro: `<p>Nine cornerstone topics. The first six are how the body works; the last three are how to use that to train. Each has its own reading in this folder with pictures, animations and self-checks.</p>
${key('How the resources were chosen', ul([
  '<b>Videos first</b>: Crash Course Anatomy &amp; Physiology (about 10 minutes each, clear and accurate) and TED-Ed (about 5 minutes).',
  '<b>One free textbook</b>: OpenStax Anatomy and Physiology, the source of most pictures here, for when you want the full explanation.',
  '<b>Papers kept to a minimum</b>: only the handful that today’s beginner advice actually rests on, marked “optional”. You don’t need to read them; they’re there to show the advice isn’t made up.',
]))}`,
  sections: [
    topic('muscles', '1 · Muscles: the engine', [
      ['Structure', 'muscle → bundles → fibres (cells) → myofibrils → sarcomeres of actin and myosin.'],
      ['Contraction', 'a nerve signal releases calcium; myosin heads pull actin inwards, using ATP. Muscles only pull, so they work in pairs.'],
      ['Control', 'motor units are all-or-none; force rises by recruiting more (small to large) and firing faster.'],
      ['Fibre types', 'slow-twitch (enduring) and fast-twitch (powerful, the ones that grow most).'],
      ['Growth', 'first the nervous system learns; then hard sets near failure plus protein make fibres thicker over weeks.'],
    ], [cc('Ktv-CaOt6UQ', 'Muscles, Part 1: Muscle Cells'), cc('I80Xx7pA9hQ', 'Muscles, Part 2: Organismal Level'), ted('2tM1LFFxeKg', 'What makes muscles grow?'), os('10-6-exercise-and-muscle-performance', 'Exercise and muscle performance')]),
    topic('bones', '2 · Bones and joints: the frame', [
      ['Bone is alive', 'constantly broken down and rebuilt; it gets denser where it’s loaded (Wolff’s law). Peak bone mass around 30.'],
      ['Joints', 'synovial joints: cartilage, fluid, capsule; the shape decides the movement (hinge, ball-and-socket…).'],
      ['Connective tissue', 'tendons (muscle to bone) and ligaments (bone to bone) adapt slower than muscle.'],
      ['Spine', 'a curved stack of vertebrae and discs; keep its natural curve when lifting.'],
    ], [cc('rDGqkMHPDqE', 'The Skeletal System'), cc('DLxYDoN634c', 'Joints'), os('6-6-exercise-nutrition-hormones-and-bone-tissue', 'Exercise, nutrition, hormones and bone tissue')]),
    topic('heart', '3 · Heart and blood: the delivery system', [
      ['Two pumps', 'right side to the lungs, left side to the body.'],
      ['Cardiac output', 'heart rate × stroke volume: about 5 L/min at rest, 20+ in hard exercise.'],
      ['Training effect', 'bigger stroke volume, so a lower resting heart rate; more capillaries in muscle.'],
      ['Vessels', 'arteries out, capillaries exchange, veins back (helped by the muscle pump).'],
    ], [cc('X9ZZ6tcxArI', 'The Heart, Part 1: Under Pressure'), cc('FLBMwcvOaEo', 'The Heart, Part 2: Heart Throbs'), cc('v43ej5lCeBo', 'Blood Vessels, Part 1'), os('19-4-cardiac-physiology', 'Cardiac physiology')]),
    topic('lungs', '4 · Lungs: oxygen in, carbon dioxide out', [
      ['Gas exchange', 'oxygen diffuses from the alveoli into the blood; CO₂ the other way.'],
      ['Breathing', 'the diaphragm draws air in; rising CO₂ is what makes you breathe harder.'],
      ['VO₂max', 'the most oxygen you can use per minute; limited mostly by the heart and muscles, not the lungs; trainable.'],
    ], [cc('bHZsvBdUC2I', 'Respiratory System, Part 1'), cc('Cqt4LjHnMEA', 'Respiratory System, Part 2'), ted('GVU_zANtroE', 'Oxygen’s surprisingly complex journey through your body')]),
    topic('energy', '5 · Energy: how muscles are fuelled', [
      ['ATP', 'the only direct fuel; a few seconds’ worth is stored, so it’s remade constantly.'],
      ['Three systems', 'phosphocreatine (about 10 s), glycolysis (to a minute or two, makes lactate), aerobic (minutes to hours, uses oxygen).'],
      ['Fuel mix', 'harder means more carbohydrate, easier means more fat.'],
      ['Lactate', 'a fuel, not a waste product, and not the cause of soreness.'],
    ], [cc('fR3NxCR9z2U', 'Metabolism and Nutrition, Part 1'), ['Watch', 'The surprising reason our muscles get tired', 'Christian Moro, TED-Ed', 'https://www.ted.com/talks/christian_moro_the_surprising_reason_our_muscles_get_tired', ''], paper('10.2165/00007256-200131100-00003', 'Energy system interaction and relative contribution during maximal exercise', 'Gastin, Sports Medicine, 2001', 'Optional: the classic on how the three systems share the work.')]),
    topic('nerves', '6 · Brain, nerves and hormones: the control system', [
      ['Path of a movement', 'motor cortex → spinal cord → motor neuron → muscle.'],
      ['Strength is a skill', 'early gains are the nervous system learning; practise good technique.'],
      ['Autonomic system', 'sympathetic (“go”) during exercise, parasympathetic (“recover”) after.'],
      ['Hormones', 'adrenaline, cortisol, insulin (exercise improves its action); brief post-workout spikes matter little.'],
    ], [cc('qPix_X-9t7E', 'The Nervous System, Part 1'), cc('71pCilo8k4M', 'Autonomic Nervous System'), ['Watch', 'The brain-changing benefits of exercise', 'Wendy Suzuki, TED', 'https://www.ted.com/talks/wendy_suzuki_the_brain_changing_benefits_of_exercise', '']]),
    topic('recovery', '7 · Recovery and adaptation: where progress happens', [
      ['The cycle', 'stress → fatigue → recovery → slightly fitter; repeat at the right rhythm.'],
      ['Principles', 'progressive overload, specificity, recovery, reversibility, individuality.'],
      ['Needs', 'sleep 7+ hours, protein about 1.6 g/kg/day, enough food, easy days.'],
    ], [paper('10.1136/bjsports-2017-097608', 'Protein supplementation and resistance training gains: systematic review and meta-analysis', 'Morton and others, British Journal of Sports Medicine, 2018', 'Optional: the source of the protein target.'), cc('kb146Y1igTQ', 'Metabolism and Nutrition, Part 2')]),
    topic('training', '8 · Training: putting it together', [
      ['Strength', '2–3 full-body sessions a week; 2–3 sets of about 8–12 reps; 1–3 reps short of failure; add reps, then weight.'],
      ['Cardio', 'mostly easy (talk test), some hard; build gradually.'],
      ['Guidelines', '150–300 min moderate (or 75–150 vigorous) aerobic a week plus strength on 2+ days.'],
    ], [page('https://www.who.int/news-room/fact-sheets/detail/physical-activity', 'Physical activity: fact sheet', 'World Health Organization', ''), paper('10.1249/MSS.0b013e3181915670', 'Progression models in resistance training for healthy adults', 'ACSM position stand, 2009', 'Optional: the classic guide to sets, reps and progression.'), paper('10.1519/JSC.0000000000002200', 'Strength and hypertrophy adaptations between low- vs. high-load resistance training', 'Schoenfeld and others, 2017', 'Optional: why effort matters more than the weight for growth.'), paper('10.1123/ijspp.5.3.276', 'What is best practice for training intensity and duration distribution in endurance athletes?', 'Seiler, 2010', 'Optional: mostly easy, some hard.')]),
    topic('movements', '9 · The basic movements', [
      ['Squat', 'goblet squat: thighs and glutes.'],
      ['Hinge', 'Romanian deadlift, glute bridge: back of the body.'],
      ['Push', 'push-up, overhead press: chest, shoulders, triceps.'],
      ['Pull', 'row: back and biceps.'],
      ['Lunge', 'split squat: one leg at a time, balance.'],
      ['Core', 'plank, side plank: bracing the trunk.'],
    ], [page('https://www.nhs.uk/live-well/exercise/strength-and-flexibility-exercises/strength-exercises/', 'Strength exercises', 'NHS', 'Follow-along videos.'), page('https://www.nhs.uk/live-well/exercise/physical-activity-guidelines-for-adults-aged-19-to-64/', 'Physical activity guidelines for adults', 'NHS', '')]),
  ],
};
