// Exercise readings: Start here, recovery, training principles, the exercise library and a 12-week plan.
'use strict';
const { table, key, warn, tip, check, steps, ul, meta, res, demo, fig } = require('../study/html');
const { cc, ted, os, paper, page } = require('./common');
const D = require('./diagrams');
const F = require('./figure');

const WHO = page('https://www.who.int/news-room/fact-sheets/detail/physical-activity', 'Physical activity: fact sheet', 'World Health Organization', 'The official guidelines in one page.');
const NHS_ADULTS = page('https://www.nhs.uk/live-well/exercise/physical-activity-guidelines-for-adults-aged-19-to-64/', 'Physical activity guidelines for adults', 'NHS', 'What counts as moderate and vigorous, with examples.');
const BULL = paper('10.1136/bjsports-2020-102955', 'World Health Organization 2020 guidelines on physical activity and sedentary behaviour', 'Bull and others, British Journal of Sports Medicine, 2020', 'The evidence behind the guidelines. Optional.');
const ACSM = paper('10.1249/MSS.0b013e3181915670', 'Progression models in resistance training for healthy adults', 'American College of Sports Medicine position stand, 2009', 'The classic reference for sets, reps and progression. Optional.');

module.exports = (pics) => {
  const pic = (f, caption, cls) => fig('exercise', f, caption, pics[f].credit, cls);
  // A two-column table with the row names as headers (no header row).
  const cues = (rows) => `<div class="g-table"><table><tbody>${rows.map(([h, c]) => `<tr><th>${h}</th><td>${c}</td></tr>`).join('')}</tbody></table></div>`;
  const pair = (a, b, ca, cb) => `<div class="g-pair">${pic(a, ca)}${pic(b, cb)}</div>`;

  const start = {
    key: 'start',
    title: 'Start here: how it all fits together',
    subtitle: 'The one-page picture of what happens in your body when you work out, how much exercise you need, and how to start safely',
    intro: '<p>This folder explains how your body works when you exercise, simply, with pictures and animations, so you can train smarter. Read this page first, then the readings in order, or jump to <b>Exercise library</b> and <b>12-week beginner plan</b> to start moving today.</p>',
    sections: [
      {
        id: 'together',
        title: 'One set of squats, start to finish',
        html: `${demo(D.together, '<b>Every system has a job.</b> Nerves give the order, muscles pull on bones, energy systems supply ATP, heart and lungs deliver oxygen and clear waste, and recovery turns the effort into progress.')}
${table(['System', 'Its job in a workout', 'What training does to it', 'Reading'], [
  ['Muscles', 'Pull on bones to move you', 'Stronger, bigger, more enduring', '1 · Muscles'],
  ['Bones and joints', 'Levers and hinges', 'Denser bones, tougher tendons', '2 · Bones and joints'],
  ['Heart and blood', 'Deliver oxygen and fuel, carry away heat and waste', 'Bigger stroke volume, lower resting heart rate, more capillaries', '3 · Heart and blood'],
  ['Lungs', 'Bring oxygen in, CO₂ out', 'Stronger breathing muscles; less breathless at the same pace', '4 · Lungs and breathing'],
  ['Energy systems', 'Keep ATP topped up', 'More mitochondria, better fuel use, faster recovery', '5 · Energy'],
  ['Nerves and hormones', 'Command, coordinate, regulate', 'Better recruitment and skill; insulin sensitivity; mood', '6 · Brain, nerves and hormones'],
])}
${key('The one idea behind all training', '<p>Your body adapts to exactly what you ask of it, a little at a time, <b>during recovery</b>. Give it a challenge slightly beyond what it’s used to, recover, repeat, and gradually raise the challenge. Everything else is detail. (See <b>7 · Recovery and adaptation</b>.)</p>')}`,
      },
      {
        id: 'how-much',
        title: 'How much exercise you need',
        html: `<p>The World Health Organization’s guidelines for adults (18–64):</p>
${table(['What', 'How much', 'Examples'], [
  ['Aerobic activity, moderate', '150–300 minutes a week', 'Brisk walking, easy cycling, swimming: you can talk but not sing'],
  ['…or vigorous', '75–150 minutes a week', 'Running, fast cycling, sports: only a few words at a time'],
  ['Muscle strengthening', 'At least 2 days a week, all major muscle groups', 'Weights, bodyweight exercises, resistance bands'],
  ['Sitting', 'Less, and break it up', 'Any movement instead of sitting helps'],
])}
<p>Any amount is better than none, and more brings more benefit: lower risk of heart disease, stroke, type 2 diabetes, several cancers and depression, and better sleep, mood and thinking. The plan in this folder meets these guidelines.</p>`,
      },
      {
        id: 'safe',
        title: 'Starting safely',
        html: `${ul([
  'Most people can safely start with light to moderate exercise and build up gradually. The <b>PAR-Q+</b> questionnaire is a quick self-check of whether to talk to a doctor first.',
  '<b>See a doctor first</b> if you have heart disease or a heart condition, high blood pressure that isn’t controlled, diabetes, or you get chest pain, faintness or unusual breathlessness with exertion, or you’re pregnant and new to exercise.',
  '<b>Start easier than you think you need to.</b> The first weeks are for learning the movements; the body is primed to improve fast, and soreness or injury from doing too much too soon is the usual reason beginners stop.',
])}
${warn('Stop and get help', '<p>Stop exercising and seek medical help for chest pain or pressure, severe breathlessness, dizziness or fainting, or a racing or irregular heartbeat. Stop the exercise (not necessarily the workout) for sharp pain or pain in a joint.</p>')}
${check([
  ['How much moderate aerobic activity do the WHO guidelines recommend each week?', '150–300 minutes (or 75–150 minutes vigorous), plus muscle strengthening on at least 2 days.'],
  ['When does the body actually get fitter: during the workout or after?', 'After, during recovery. The workout is the signal.'],
])}
${res([WHO, NHS_ADULTS, page('https://eparmedx.com/', 'PAR-Q+ (the Physical Activity Readiness Questionnaire)', 'PAR-Q+ Collaboration', 'A short self-check before starting to exercise.'), cc('uBGl2BujkPQ', 'Introduction to Anatomy and Physiology', 'The course all the body-system videos in this folder come from.')])}`,
      },
    ],
  };

  const recovery = {
    key: 'recovery',
    title: '7 · Recovery and adaptation',
    subtitle: 'Why you get fitter between workouts, and what recovery needs: sleep, food, protein and rest',
    intro: '<p>A workout doesn’t make you fitter; it makes you tired. The improvement is built afterwards. Recovering well is half of training.</p>',
    sections: [
      {
        id: 'adapt',
        title: 'Stress, recovery, adaptation',
        html: `${demo(D.adaptation, '<b>The training cycle.</b> A workout is a stress that leaves you temporarily weaker; recovery rebuilds you slightly beyond where you were. Repeat at the right rhythm and the gains stack. A simplified model, but the right picture to train by.')}
${table(['Principle', 'Means'], [
  ['Progressive overload', 'The challenge must slowly increase (more weight, reps, sets, distance or pace), or the body stops adapting'],
  ['Specificity', 'You get better at what you practise: lifting makes you strong, running makes you a runner'],
  ['Recovery', 'Adaptation happens between sessions: hard sessions for the same muscles usually need 48 hours or more apart'],
  ['Reversibility', 'Stop training and the gains fade, cardio fitness faster than strength; but they come back faster the second time'],
  ['Individuality', 'People respond at different rates; compare yourself with yourself'],
])}`,
      },
      {
        id: 'needs',
        title: 'What recovery needs',
        html: `${table(['Need', 'Why', 'Practical target'], [
  ['Sleep', 'Most repair, learning and hormone regulation happen asleep; poor sleep lowers performance and raises injury risk', '7 or more hours a night for adults, at regular times'],
  ['Protein', 'The raw material for building muscle; training raises the body’s use of it for a day or two', 'About 1.6 g per kg of body weight a day to maximize muscle gain (little extra benefit beyond about 2.2), spread across 3–4 meals'],
  ['Enough food overall', 'Building needs energy; carbohydrate refuels glycogen for the next hard session', 'Eat enough to train well; beginners can still gain muscle while slowly losing fat'],
  ['Water', 'Sweat losses; even mild dehydration hurts performance', 'Drink to thirst, more in heat; pale yellow urine is a good sign'],
  ['Easy days', 'Fatigue clears; tissues adapt', 'Walking and light activity help; rest days are part of the plan'],
])}
<p>For a 70 kg person, 1.6 g/kg is about 110 g of protein a day: for example, eggs at breakfast, a chicken or bean dish at lunch, yogurt as a snack and fish or tofu at dinner. Ordinary food is enough; supplements are a convenience, not a requirement.</p>
${warn('Signs you’re doing too much', ul(['Performance dropping for more than a week or two despite rest', 'Constant tiredness, poor sleep, low mood or irritability', 'Resting heart rate noticeably higher than usual for days', 'Aches that don’t fade, or pain that’s getting worse'])
  + '<p>Then take an easier week (half the sets, lighter weights), sleep and eat more, and come back. Persistent pain needs a doctor or physiotherapist.</p>')}
${check([
  ['Roughly how much protein a day helps maximize muscle gain for an 80 kg person?', 'About 130 g (1.6 g/kg); much more than about 175 g (2.2 g/kg) adds little.'],
  ['Why train the same muscles hard only every 48 hours or so as a beginner?', 'They need time to recover and adapt; training again too soon piles up fatigue.'],
  ['What does “specificity” mean?', 'You adapt to the specific demands you train: you get better at what you practise.'],
])}
${res([
  paper('10.1136/bjsports-2017-097608', 'A systematic review, meta-analysis and meta-regression of the effect of protein supplementation on resistance training-induced gains in muscle mass and strength', 'Morton and others, British Journal of Sports Medicine, 2018', 'Where the 1.6 g/kg figure comes from. Optional.'),
  paper('10.5664/jcsm.4758', 'Recommended amount of sleep for a healthy adult', 'American Academy of Sleep Medicine and Sleep Research Society, 2015', 'The basis of the 7-hours-or-more advice. Optional.'),
  cc('kb146Y1igTQ', 'Metabolism and Nutrition, Part 2', 'What the body does with protein, carbs and fat.'),
])}`,
      },
    ],
  };

  const training = {
    key: 'training',
    title: '8 · Training: how to get stronger and fitter',
    subtitle: 'Sets, reps, weight, effort and progression for strength; how much and how hard for cardio; warming up',
    intro: '<p>The research on training is huge, but for a beginner it comes down to a few rules. Here they are, with where each comes from.</p>',
    sections: [
      {
        id: 'strength',
        title: 'Strength training',
        html: `${table(['Variable', 'For a beginner', 'Why'], [
  ['Frequency', '2–3 full-body sessions a week, a day between', 'Each muscle trained about twice a week, with time to recover'],
  ['Exercises', 'One for each basic movement: squat, hinge, push, pull, lunge, plus core', 'Covers every major muscle group with a handful of exercises'],
  ['Sets', '2–3 per exercise (about 6–10 hard sets per muscle per week to start)', 'More sets bring more growth up to a point; beginners grow on little'],
  ['Reps', '8–12 is a good default; anything from about 6 to 20 works', 'Light and heavy weights build similar muscle if sets are taken close to failure; heavier builds more maximum strength'],
  ['Effort', 'Stop each set with 1–3 good reps still “in the tank”', 'Close enough to failure to recruit the big motor units, without the fatigue of grinding out every rep'],
  ['Rest', '1–3 minutes between sets', 'Refills phosphocreatine so the next set is good quality'],
  ['Tempo', 'Lower under control (about 2 seconds), lift with intent', 'Control keeps the target muscles working and joints safe'],
])}
<h3>Progression: double progression</h3>
${steps([
  'Pick a weight you can lift for 8 good reps with 2 to spare.',
  'Each session, try to add a rep to your sets, keeping the form identical.',
  'When you reach 12 reps on all sets, add the smallest weight step (about 5%), and drop back to 8 reps.',
  'Write it down. A notebook or app with the date, exercise, weight and reps is the most useful training tool there is.',
])}
${key('Reps in reserve (RIR)', '<p>The simplest way to judge effort: at the end of a set, how many more clean reps could you have done? “2 in reserve” means you stopped two short. Beginners tend to underestimate what they can do, so now and then take a last set of an exercise like push-ups or goblet squats to a true, safe limit, to calibrate.</p>')}`,
      },
      {
        id: 'cardio',
        title: 'Cardio (aerobic) training',
        html: `${ul([
  '<b>Mostly easy.</b> Well-trained endurance athletes do about 80% of their training at an easy, conversational pace and about 20% hard. Easy work builds the heart, capillaries and mitochondria without wearing you down; the hard sessions raise the ceiling.',
  '<b>Build volume gradually</b>: total weekly time up by roughly 10% a week is a common rule of thumb.',
  '<b>Intervals</b> once a week when you have a base: for example 6 × 1 minute hard with 2 minutes easy between.',
  '<b>Anything counts</b>: brisk walking, cycling, swimming, rowing, dancing, sports. Pick what you’ll keep doing.',
])}
<h3>Warming up</h3>
${steps(['5–10 minutes of easy movement (walk, bike) to raise heart rate and muscle temperature.', 'A few dynamic moves for the joints you’ll use: leg swings, arm circles, bodyweight squats.', 'For each lifting exercise, one or two lighter sets before the work sets.'])}
<p><b>Stretching</b>: improves flexibility if you do it regularly, and short stretches before lifting are fine. It doesn’t prevent soreness. If a lift’s range is limited, the lift itself through a comfortable range is often the best stretch.</p>
${check([
  ['You did 3 sets of 12 goblet squats with 2 reps in reserve at 12 kg. What next session?', 'Add the next weight step (say 14 kg) and start back at about 8 reps.'],
  ['Do you need heavy weights to build muscle?', 'No: light and moderate weights build similar muscle when sets are taken close to failure; heavy weights build more maximal strength.'],
  ['What share of cardio should be easy?', 'Most of it: roughly 80% easy, 20% hard.'],
])}
${res([
  ACSM,
  paper('10.1519/JSC.0000000000002200', 'Strength and hypertrophy adaptations between low- vs. high-load resistance training', 'Schoenfeld and others, Journal of Strength and Conditioning Research, 2017', 'Light and heavy loads build similar muscle when taken near failure. Optional.'),
  paper('10.1080/02640414.2016.1210197', 'Dose-response relationship between weekly resistance training volume and increases in muscle mass', 'Schoenfeld, Ogborn and Krieger, Journal of Sports Sciences, 2017', 'More weekly sets, more growth, up to a point. Optional.'),
  paper('10.1123/ijspp.5.3.276', 'What is best practice for training intensity and duration distribution in endurance athletes?', 'Seiler, International Journal of Sports Physiology and Performance, 2010', 'The source of the 80/20 idea. Optional.'),
  BULL,
])}`,
      },
    ],
  };

  const ex = (id, title, svg, a, b, ca, cb, works, steps_, mistakes, easier, harder) => ({
    id,
    title,
    html: `${meta(works)}
${demo(svg, `<b>${title}</b>, animated. Orange marks the main muscles working.`)}
${pair(a, b, ca, cb)}
${cues([['Cues', ul(steps_)], ['Common mistakes', ul(mistakes)], ['Easier', easier], ['Harder', harder]])}`,
  });

  const library = {
    key: 'exercises',
    title: '9 · Exercise library',
    subtitle: 'Eight basic exercises that train the whole body: what they work, how to do them, and how to make them easier or harder',
    intro: '<p>Each exercise has an animation of the movement and illustrations of its start and end. The illustrations sometimes show a barbell; the same movement works with dumbbells, a kettlebell or your bodyweight, as the cues describe. Learn them light; the plan uses all eight.</p>',
    sections: [
      ex('squat', 'Goblet squat', F.squat, 'squats-1.png', 'squats-2.png', 'Squat: standing.', 'Squat: at the bottom.', ['Legs', 'Quadriceps, glutes', 'Squat pattern'], ['Hold a dumbbell or kettlebell against your chest', 'Feet about shoulder-width, toes turned out a little', 'Sit down between your heels; knees travel in the direction of your toes', 'Go as deep as you can with heels down and back flat', 'Push the floor away to stand'], ['Heels lifting', 'Knees caving inwards', 'Chest dropping forward and the back rounding'], 'Squat to a chair or bench (sit and stand)', 'Heavier weight; pause at the bottom; later a barbell back squat'),
      ex('hinge', 'Romanian deadlift', F.hinge, 'romanian-deadlift-1.png', 'romanian-deadlift-2.png', 'Romanian deadlift: standing.', 'Romanian deadlift: hinged.', ['Back of the body', 'Hamstrings, glutes, back', 'Hinge pattern'], ['Dumbbells in front of the thighs, knees slightly bent', 'Push the hips back as if closing a car door with your bottom', 'Keep the back flat and the weights close to the legs', 'Lower until you feel a strong stretch in the back of the thighs (often just below the knees)', 'Stand by driving the hips forward'], ['Rounding the back to reach lower', 'Bending the knees into a squat', 'Leaning back at the top'], 'Practise the hinge with a broomstick along the back (head, upper back and tailbone touching it)', 'Heavier weights; single-leg version'),
      ex('push', 'Push-up', F.pushup, 'push-ups-1.png', 'push-ups-2.png', 'Push-up: top.', 'Push-up: bottom.', ['Upper body push', 'Chest, shoulders, triceps', 'Push pattern'], ['Hands a little wider than the shoulders', 'Body in a straight line, glutes and stomach tight', 'Lower the chest towards the floor, elbows at about 45° from the body', 'Push back up as one piece'], ['Hips sagging or piking up', 'Elbows flared straight out to the sides', 'Half reps'], 'Hands on a wall, a counter or a bench: the higher, the easier', 'Feet raised; slower lowering; later a weighted vest or dumbbell bench press'),
      ex('pull', 'Dumbbell row', F.row, 'reverse-grip-bent-over-rows-1.png', 'reverse-grip-bent-over-rows-2.png', 'Bent-over row: arms long.', 'Bent-over row: pulled in.', ['Upper body pull', 'Upper back, lats, biceps', 'Pull pattern'], ['Hinge forward with a flat back (or support one hand on a bench)', 'Pull the elbows back towards the hips', 'Squeeze the shoulder blades together at the top', 'Lower under control until the arms are straight'], ['Jerking the weight with the whole body', 'Shrugging the shoulders up to the ears', 'Rounding the back'], 'One arm at a time with a hand on a bench; or a resistance band row', 'Heavier weight; pause at the top; later pull-ups'),
      ex('press', 'Overhead press', F.press, 'dumbbell-shoulder-press-1.png', 'dumbbell-shoulder-press-2.png', 'Shoulder press: at the shoulders.', 'Shoulder press: overhead.', ['Overhead push', 'Shoulders, triceps', 'Push pattern'], ['Dumbbells at the shoulders, palms forward or facing each other', 'Brace the stomach and glutes so the lower back doesn’t arch', 'Press straight up until the arms are straight by the ears', 'Lower to the shoulders'], ['Leaning back to push', 'Pressing forward instead of up', 'Bouncing out of the bottom'], 'Seated, with back support (as illustrated); or lighter weights', 'Standing; heavier; one arm at a time'),
      ex('lunge', 'Split squat', F.split, 'lunges-1.png', 'lunges-2.png', 'Lunge: down.', 'Lunge: up.', ['Single leg', 'Quadriceps, glutes, balance', 'Lunge pattern'], ['Long stance, back heel raised, torso upright', 'Drop the back knee straight down towards the floor', 'Front heel stays down; front knee follows the toes', 'Drive up through the front foot; do all reps, then switch'], ['Stance too short (front knee pushed far past the toes, heel lifts)', 'Leaning the torso far forward', 'Front knee caving in'], 'Hold a wall or chair for balance; shorter range', 'Hold dumbbells; back foot on a bench (Bulgarian split squat); walking lunges'),
      ex('bridge', 'Glute bridge', F.bridge, 'bridge-1.png', 'bridge-2.png', 'Bridge: down.', 'Bridge: up.', ['Hips', 'Glutes, hamstrings', 'Hinge pattern'], ['Lie on your back, knees bent, feet flat near your bottom', 'Push through the heels to lift the hips', 'Squeeze the glutes at the top: shoulders, hips and knees in a line', 'Lower slowly'], ['Arching the lower back instead of using the glutes', 'Pushing through the toes'], 'Smaller range', 'Single leg; a weight on the hips; shoulders on a bench (hip thrust)'),
      {
        id: 'plank',
        title: 'Plank and side plank',
        html: `${meta(['Core', 'Abdominals, obliques, deep core', 'Bracing'])}
${demo(F.plank, '<b>Forearm plank</b>, animated. The work is holding a straight line; the core glows as it braces.')}
${pair('side-plank-1.png', 'side-plank-2.png', 'Side plank: on the forearm.', 'Side plank: hips lifted.')}
${cues([['Cues', ul(['Forearms under the shoulders; body straight from heels to head', 'Squeeze the glutes and brace the stomach', 'Breathe slowly; hold 20–30 seconds to start, building to 60', 'Side plank: stack the feet (or stagger them), lift the hips into a straight line, then switch sides'])], ['Common mistakes', ul(['Hips sagging towards the floor', 'Bottom pushed high in the air', 'Holding the breath'])], ['Easier', 'Knees on the floor; or hands on a bench'], ['Harder', 'Longer holds; lift one leg or arm; dead bugs and carries']])}
${check([
  ['Which of these exercises is a hinge: goblet squat, Romanian deadlift, split squat?', 'The Romanian deadlift (the glute bridge is a hinge too).'],
  ['Which exercises in the library are pulls?', 'The dumbbell row (later pull-ups).'],
  ['How do you make a push-up easier without changing the movement?', 'Put the hands on something raised: a wall, counter or bench.'],
])}
${res([
  page('https://www.nhs.uk/live-well/exercise/strength-and-flexibility-exercises/strength-exercises/', 'Strength exercises', 'NHS', 'Short follow-along videos of simple strength exercises.'),
  cc('I80Xx7pA9hQ', 'Muscles, Part 2: Organismal Level', 'How muscles work in pairs and in groups: useful for understanding what each exercise trains.'),
])}`,
      },
    ],
  };

  const plan = {
    key: 'plan',
    title: '10 · 12-week beginner plan',
    subtitle: 'Three full-body strength sessions and two or three cardio sessions a week, building up over twelve weeks',
    intro: '<p>A simple plan that meets the WHO guidelines and uses every idea in this folder. You need a few pairs of dumbbells (or adjustable ones), a mat and somewhere to walk or ride. Read <b>Start here</b> first.</p>',
    sections: [
      {
        id: 'week',
        title: 'The week',
        html: `${table(['Day', 'Session'], [['Monday', 'Strength A'], ['Tuesday', 'Cardio'], ['Wednesday', 'Strength B'], ['Thursday', 'Cardio or rest'], ['Friday', 'Strength A (next week: B)'], ['Saturday', 'Cardio'], ['Sunday', 'Rest (a walk is welcome)']])}
${table(['Strength A', 'Strength B'], [
  ['Goblet squat', 'Romanian deadlift'],
  ['Push-up', 'Overhead press'],
  ['Dumbbell row', 'Split squat'],
  ['Glute bridge', 'Dumbbell row'],
  ['Plank', 'Side plank'],
])}
<p>Alternate A and B: week 1 is A, B, A; week 2 is B, A, B; and so on. Start every session with the warm-up from <b>8 · Training</b>. Each session takes 35–50 minutes.</p>`,
      },
      {
        id: 'phases',
        title: 'The twelve weeks',
        html: `${table(['Weeks', 'Strength', 'Effort', 'Cardio'], [
  ['1–2 · Learn', '2 sets × 10–12 reps', 'Easy: 4 or more reps in reserve. Learn the movements; find your starting weights', '2 × 20 minutes easy'],
  ['3–6 · Build', '3 sets × 8–12 reps; double progression', '2–3 reps in reserve', '3 × 25–30 minutes easy'],
  ['7–10 · Push on', '3 sets × 8–12 (squat, deadlift and row can go to 6–10 with heavier weights)', '1–2 reps in reserve', '2 × 30–40 minutes easy + 1 interval session (6 × 1 minute hard, 2 minutes easy between)'],
  ['11 · Easier week', '2 sets of everything, same weights', 'Easy', '2 × 30 minutes easy'],
  ['12 · Check in', 'Back to week 10’s sets; note your best weights and reps', '1–2 in reserve', 'Repeat a timed walk or ride from week 1 and compare'],
])}
${ul(['Planks: start at 20–30 seconds × 2, add 5–10 seconds a week up to 60.', 'Rest 1–2 minutes between sets (2–3 for squats and deadlifts).', 'Any week you’re very tired or sore, repeat the previous week instead of progressing.'])}
${tip('After week 12', '<p>Keep going with the same rules: double progression, mostly easy cardio, enough sleep and protein. When progress stalls for several weeks, add a set to the exercises you care most about, or try a 4-day upper/lower split.</p>')}`,
      },
      {
        id: 'log',
        title: 'Keeping a log',
        html: `${table(['Date', 'Exercise', 'Weight', 'Reps (each set)', 'Notes'], [['Mon 6 Jan', 'Goblet squat', '12 kg', '12, 11, 10', 'Felt good; depth improving'], ['', 'Push-up (hands on bench)', 'body', '10, 9, 8', 'Next: lower bench'], ['', 'Dumbbell row', '10 kg each', '12, 12, 12', 'Add weight next time']])}
<p>The log is how you apply progressive overload: each session, beat last time by a rep or a little weight. It also shows you, on the bad days, how far you’ve come.</p>
${check([
  ['In weeks 3–6, you hit 12 reps on all 3 sets of rows. What do you do next session?', 'Increase the weight one step and aim for 8 reps, then build back up.'],
  ['Why is week 11 easier?', 'To let fatigue clear, so the adaptations show (see the training cycle in 7 · Recovery and adaptation).'],
])}
${res([WHO, ACSM])}`,
      },
    ],
  };

  return { start, recovery, training, library, plan };
};
