// Exercise readings 2–7: how the body systems work, and what exercise does to each.
'use strict';
const { table, key, warn, tip, check, ul, meta, res, demo, fig } = require('../study/html');
const { cc, ted, os, paper, page } = require('./common');
const D = require('./diagrams');

module.exports = (pics) => {
  const pic = (f, caption, cls) => fig('exercise', f, caption, pics[f].credit, cls);

  const muscles = {
    key: 'muscles',
    title: '1 · Muscles',
    subtitle: 'What muscles are made of, how they pull, how the nervous system controls the force, and how they grow',
    intro: '<p>Everything you do in a workout ends with a muscle pulling on a bone. Understand this reading and most training advice starts to make sense.</p>',
    sections: [
      {
        id: 'map',
        title: 'Your muscles',
        html: `<p>You have more than 600 skeletal muscles, the ones you control, and together they make up roughly a third to two-fifths of your body weight. Each one is attached to bones by <b>tendons</b>, usually across a joint. When it shortens it pulls the bones closer together and the joint moves.</p>
${pic('muscles-front-back.jpg', '<b>The major muscles</b>, front and back. For training you mainly need the big groups: chest (pectoralis major), shoulders (deltoids), upper back (trapezius, rhomboids) and lats (latissimus dorsi), arms (biceps, triceps), abdominals and obliques, buttocks (gluteus maximus and medius), front of the thigh (quadriceps), back of the thigh (hamstrings) and calves (gastrocnemius, soleus).', 'wide')}
${key('Muscles can only pull', '<p>A muscle never pushes. That’s why they come in opposing pairs: the biceps bends the elbow and the triceps straightens it; the quadriceps straightens the knee and the hamstrings bend it. A balanced program trains both sides of each pair, so a week has pushing and pulling, and the front and back of the legs.</p>')}`,
      },
      {
        id: 'inside',
        title: 'Inside a muscle',
        html: `<p>A muscle is built like a rope made of smaller ropes:</p>
${pic('muscle-fibre.jpg', '<b>From muscle to fibre.</b> A muscle is wrapped in connective tissue and divided into bundles (fascicles); each bundle holds hundreds of <b>muscle fibres</b>, each one a single long cell, as thin as a hair but often several centimetres long. Inside each fibre run <b>myofibrils</b>, chains of tiny repeating units called <b>sarcomeres</b>.')}
<p>A sarcomere is where the pulling happens. It holds two kinds of protein filament that overlap: thin <b>actin</b> and thick <b>myosin</b>. Myosin has little heads that grab actin, pull it towards the middle, let go and grab again, like a team pulling a rope hand over hand. Each pull uses one molecule of <b>ATP</b>, the cell’s energy currency.</p>
${demo(D.sarcomere, '<b>The sliding filaments.</b> Nothing gets shorter except the overlap: the filaments slide past each other and the Z-discs at each end move together. Thousands of sarcomeres end to end, all shortening at once, shorten the whole fibre.')}
${pic('sliding-filament.jpg', '<b>The same thing in the textbook figure</b>: relaxed above, contracted below.')}
<p>The signal to contract comes from a nerve: it releases calcium inside the fibre, which uncovers the spots on actin where myosin can grab. When the signal stops, calcium is pumped away (also using ATP) and the muscle relaxes.</p>
${tip('Three ways a muscle works', ul(['<b>Concentric</b>: shortening while it pulls (standing up out of a squat).', '<b>Eccentric</b>: lengthening under control (lowering into the squat). Muscles are strongest this way, and it causes the most soreness when it’s new.', '<b>Isometric</b>: holding still under load (a plank).']))}`,
      },
      {
        id: 'control',
        title: 'How the force is controlled',
        html: `<p>One motor nerve cell (a <b>motor neuron</b>) and all the fibres it connects to form a <b>motor unit</b>. When it fires, all its fibres contract fully: it’s all or nothing. So how do you lift a pen gently and a heavy box hard? Two ways: by <b>recruiting more motor units</b>, and by <b>firing them faster</b>.</p>
${demo(D.recruitment, '<b>The size principle.</b> Units are always recruited from small to large. Easy efforts use only the small, tireless ones; the big, powerful fast-twitch units only join in when the effort is heavy, or when a lighter set gets hard near its end as the small units tire.')}
${table(['Fibre type', 'Contracts', 'Tires', 'Mostly used for'], [
  ['Type I (slow-twitch)', 'Slowly, with less force', 'Very slowly: rich in mitochondria and blood vessels', 'Posture, walking, long endurance'],
  ['Type IIa (fast-twitch, fatigue-resistant)', 'Fast and strong', 'Moderately', 'Hard runs, most weight training sets'],
  ['Type IIx (fast-twitch)', 'Fastest and strongest', 'Quickly', 'Sprints, jumps, heavy lifts'],
])}
<p>Everyone has a mix, mostly set by genes, which is part of why some people take to sprinting and others to distance. Training can’t turn slow fibres into fast ones to any real degree, but it makes each type better at its job, and endurance training shifts IIx fibres towards IIa.</p>
${key('Why this matters for your training', '<p>The fibres that grow most are the big fast-twitch ones, and they only work when a set is <b>hard</b>. That’s why a set should end close to the point where you couldn’t do another clean rep, whatever the weight. A set that stays easy all the way never recruits them.</p>')}`,
      },
      {
        id: 'grow',
        title: 'How muscles get stronger and bigger',
        html: `${ul([
  '<b>First weeks: the nervous system.</b> Early strength gains come largely from learning: recruiting more motor units, firing them faster and together, and coordinating the muscles around a joint. That’s why beginners get stronger every week before they look any different.',
  '<b>Then: the fibres grow.</b> Hard work under tension signals the fibres to build more actin and myosin. After a workout, muscle protein building stays raised for a day or two, if you eat enough protein. Fibres get thicker (hypertrophy); you don’t add many new fibres. Measurable growth usually takes six to eight weeks or more.',
  '<b>Tendons follow more slowly.</b> They adapt over months, not weeks: one reason to add weight gradually even when the muscles feel ready.',
])}
${pic('motor-end-plate.jpg', '<b>Where nerve meets muscle</b>: the neuromuscular junction. The nerve releases a chemical messenger (acetylcholine) that starts the fibre’s contraction.')}
${warn('Soreness is not the goal', '<p>The ache a day or two after unfamiliar exercise (delayed-onset muscle soreness, DOMS) peaks around 24–72 hours and fades as you get used to the exercise. It isn’t caused by lactic acid, and it isn’t a measure of a good workout: you can grow without it. Sharp pain, or pain in a joint, is different: stop and ease off.</p>')}
${check([
  ['Why does a hard set build more muscle than an easy set with the same weight?', 'The big fast-twitch motor units, which grow the most, are only recruited when the effort is high: near the end of a hard set.'],
  ['You’ve trained for three weeks and you’re much stronger but look the same. What changed?', 'Mostly the nervous system: better recruitment and coordination. Visible growth takes longer.'],
  ['What’s the difference between concentric and eccentric?', 'Concentric: the muscle shortens as it works (lifting). Eccentric: it lengthens under control (lowering).'],
  ['Which molecule powers every pull of a myosin head?', 'ATP.'],
])}
${res([
  cc('Ktv-CaOt6UQ', 'Muscles, Part 1: Muscle Cells', 'The sarcomere and sliding filaments, with good animations.'),
  cc('I80Xx7pA9hQ', 'Muscles, Part 2: Organismal Level', 'Motor units, fibre types and how force is graded.'),
  ted('2tM1LFFxeKg', 'What makes muscles grow?', 'Jeffrey Siegel: the five-minute version of this whole reading.'),
  os('10-3-muscle-fiber-contraction-and-relaxation', 'Muscle fiber contraction and relaxation'),
  os('10-5-types-of-muscle-fibers', 'Types of muscle fibers'),
  os('10-6-exercise-and-muscle-performance', 'Exercise and muscle performance'),
])}`,
      },
    ],
  };

  const bones = {
    key: 'bones',
    title: '2 · Bones and joints',
    subtitle: 'The frame and its hinges: how bone is alive and grows stronger with load, and how joints move',
    intro: '<p>Bones are the levers your muscles pull; joints are the hinges. Both are living tissue that responds to how you use them.</p>',
    sections: [
      {
        id: 'skeleton',
        title: 'The skeleton',
        html: `<p>An adult has 206 bones: the <b>axial</b> skeleton (skull, spine, ribs: 80 bones) protects and holds you up; the <b>appendicular</b> skeleton (shoulders, arms, pelvis, legs: 126 bones) is what moves.</p>
${pic('skeleton.jpg', '<b>The skeleton</b>, front and back, with the axial skeleton highlighted.', 'wide')}
${table(['Job', 'How'], [['Support', 'Holds the body’s shape and carries its weight'], ['Protection', 'Skull, ribs and spine shield the brain, heart, lungs and spinal cord'], ['Movement', 'Levers for muscles to pull'], ['Storage', 'A bank of calcium and phosphate the body draws on'], ['Blood cells', 'Red marrow in many bones makes red and white blood cells']])}`,
      },
      {
        id: 'alive',
        title: 'Bone is alive',
        html: `${pic('long-bone.jpg', '<b>Inside a long bone.</b> A hard outer shell of compact bone, spongy bone at the ends, marrow inside, a blood supply, and cartilage capping the ends where they meet other bones.')}
<p>Bone is constantly rebuilt: cells called <b>osteoclasts</b> break old bone down and <b>osteoblasts</b> lay new bone down. In adults roughly a tenth of the skeleton is replaced each year. The key rule (Wolff’s law): <b>bone adapts to the loads put on it</b>. Bones that are loaded (by impact and by muscles pulling hard) get denser; bones that aren’t (bed rest, spaceflight) lose mass fast.</p>
${pic('bone-mass-age.jpg', '<b>Bone mass over a lifetime.</b> It peaks around 30, then slowly falls, faster in women after menopause. Strength training and impact (running, jumping) build the peak higher and slow the decline: the best protection against osteoporosis.')}`,
      },
      {
        id: 'joints',
        title: 'Joints',
        html: `<p>Some joints don’t move (the skull’s seams), some barely move (between vertebrae), and most of the ones you train with are <b>synovial joints</b>: the bone ends are capped with smooth <b>cartilage</b>, wrapped in a capsule and lubricated by <b>synovial fluid</b>. <b>Ligaments</b> tie bone to bone and keep the joint stable; <b>tendons</b> tie muscle to bone.</p>
${pic('synovial-joints.jpg', '<b>The six kinds of synovial joint</b>: pivot (top of the neck), hinge (elbow), saddle (base of the thumb), plane (between the wrist bones), condyloid (wrist) and ball-and-socket (shoulder, hip). The shape decides which ways a joint can move.', 'wide')}
<div class="g-pair">${pic('knee.jpg', '<b>The knee</b>: mostly a hinge, with the menisci (cartilage cushions) and four main ligaments.')}${pic('shoulder-joint.jpg', '<b>The shoulder</b>: a shallow ball-and-socket, the most mobile joint and so the least stable; the rotator cuff muscles hold it together.')}</div>
${key('Movement feeds joints', '<p>Cartilage has no blood supply; it gets its nutrients from synovial fluid squeezed in and out as the joint is loaded and unloaded. For most people regular exercise helps joints rather than wearing them out: it is a first-line treatment for knee and hip osteoarthritis. Tendons and ligaments adapt more slowly than muscle, so add load gradually.</p>')}`,
      },
      {
        id: 'spine',
        title: 'The spine',
        html: `<div class="g-pair">${pic('spine.jpg', '<b>The spine</b>: 7 neck (cervical), 12 upper back (thoracic) and 5 lower back (lumbar) vertebrae, then the sacrum and coccyx. Its natural S-curve spreads load like a spring.')}${pic('disc.jpg', '<b>An intervertebral disc</b>: a tough fibrous ring around a gel-like centre, between each pair of vertebrae.')}</div>
<p>When you lift, keep the spine in its natural curve (a “neutral” or flat back), and let the hips and knees do the bending. Bracing the trunk muscles makes the spine a stiff column the legs and hips can push through. The spine is strong and adapts like everything else; a flat-back hinge is about putting the load where the big muscles of the hips can handle it.</p>
${check([
  ['Which tissue connects muscle to bone, and which connects bone to bone?', 'Tendons connect muscle to bone; ligaments connect bone to bone.'],
  ['Why does strength training help prevent osteoporosis?', 'Bone adapts to load (Wolff’s law): muscles pulling hard and impact make bone denser, raising peak bone mass and slowing its loss.'],
  ['Name a ball-and-socket joint and a hinge joint.', 'Ball-and-socket: shoulder or hip. Hinge: elbow (the knee is mostly a hinge).'],
  ['Why should you increase weights gradually even if your muscles feel ready?', 'Tendons and ligaments adapt more slowly than muscle.'],
])}
${res([
  cc('rDGqkMHPDqE', 'The Skeletal System', 'What bone is made of and how it’s remodelled.'),
  cc('DLxYDoN634c', 'Joints', 'The kinds of joints and how they move.'),
  os('6-6-exercise-nutrition-hormones-and-bone-tissue', 'Exercise, nutrition, hormones and bone tissue'),
  os('9-4-synovial-joints', 'Synovial joints'),
])}`,
      },
    ],
  };

  const heart = {
    key: 'heart',
    title: '3 · Heart and blood',
    subtitle: 'The pump and the pipes: how blood carries oxygen to working muscles, and why training slows your resting heart rate',
    intro: '<p>Your muscles can only keep working as long as blood brings them oxygen and fuel and takes away the waste. The heart and blood vessels are that delivery system, and training makes it much better.</p>',
    sections: [
      {
        id: 'pump',
        title: 'The heart is two pumps',
        html: `<div class="g-pair">${pic('heart-position.jpg', '<b>Where the heart sits</b>: behind the breastbone, between the lungs, tilted to the left. It’s about the size of a fist.')}${pic('heart-inside.jpg', '<b>Inside the heart</b>: four chambers, two atria above and two ventricles below, with valves that let blood flow only one way.')}</div>
<p>The right side and the left side are two pumps beating together. The <b>right side</b> sends blood that has given up its oxygen to the <b>lungs</b>; the <b>left side</b> sends the freshly oxygenated blood out to the <b>whole body</b>. That’s why the left ventricle has the thickest wall.</p>
${demo(D.circulation, '<b>The double circulation.</b> Blood goes heart → lungs → heart → body → heart, over and over. At rest the whole blood supply (about 5 litres) goes round about once a minute.')}
${pic('circulation.jpg', '<b>The same loops in the textbook figure.</b>')}
<p>Each beat is started by the heart’s own pacemaker (the sinoatrial node). Nerves and hormones such as adrenaline speed it up or slow it down: it rises before you even start exercising, as your brain anticipates the effort.</p>
${pic('cardiac-cycle.jpg', '<b>One heartbeat</b>: the atria contract first, filling the ventricles, then the ventricles contract and push blood out; then everything relaxes and fills again. The valves snapping shut make the “lub-dub” sound.')}`,
      },
      {
        id: 'output',
        title: 'How much blood: cardiac output',
        html: `${key('Cardiac output = heart rate × stroke volume', '<p>The blood the heart pumps each minute is how many times it beats, times how much each beat pushes out. At rest: about 70 beats × 70 ml ≈ 5 litres a minute. During hard exercise both rise, to about 20 litres a minute in an untrained person and up to 35–40 in elite endurance athletes.</p>')}
${table(['', 'What it is', 'What training does'], [
  ['Maximum heart rate', 'The fastest your heart can beat. Roughly 220 minus your age, but individuals vary by 10 beats or more either way', 'Barely changes: it’s set by age'],
  ['Stroke volume', 'Blood pushed out per beat', 'Rises: the heart’s left ventricle gets bigger and stronger, and blood volume increases'],
  ['Resting heart rate', 'Typically 60–100 beats a minute', 'Falls, because each beat moves more blood. Endurance athletes can rest in the 40s or lower'],
  ['Capillaries and mitochondria', 'The tiny vessels in muscle, and the cell’s aerobic power plants', 'More of both: muscles take more oxygen out of the blood'],
])}
<p>During exercise the body also redirects blood: vessels in the working muscles open wide, vessels to the gut narrow, and most of the extra output goes to the muscles. Some goes to the skin to get rid of heat.</p>`,
      },
      {
        id: 'vessels',
        title: 'Vessels and blood',
        html: `${ul([
  '<b>Arteries</b> carry blood away from the heart under pressure: thick, muscular, elastic walls.',
  '<b>Capillaries</b> are one cell thick: here oxygen and fuel pass into the tissues and carbon dioxide and waste pass back.',
  '<b>Veins</b> bring blood back at low pressure; one-way valves and the squeezing of your leg muscles as you move (the “muscle pump”) push it up towards the heart.',
  '<b>Blood</b>: about 5 litres in an adult. Red blood cells carry almost all the oxygen, bound to the protein <b>haemoglobin</b>; plasma carries nutrients, hormones, carbon dioxide and heat.',
])}
${tip('Blood pressure', '<p>Measured as two numbers: the pressure when the heart beats (systolic) over the pressure between beats (diastolic); under 120/80 is normal. It rises during exercise, which is healthy; over months of regular exercise, resting blood pressure tends to fall a few points, more in people whose pressure is high.</p>')}
${check([
  ['Which side of the heart pumps blood to the body?', 'The left side (left ventricle).'],
  ['Why does a trained person’s resting heart rate fall?', 'Their stroke volume rises (bigger, stronger heart, more blood volume), so fewer beats move the same blood.'],
  ['Your maximum heart rate is roughly…?', '220 minus your age: a rough estimate that can be off by 10 or more beats.'],
  ['How does blood in your legs get back to the heart?', 'Through veins with one-way valves, helped by leg muscles squeezing the veins as you move.'],
])}
${res([
  cc('X9ZZ6tcxArI', 'The Heart, Part 1: Under Pressure', 'Anatomy of the heart and the two circulations.'),
  cc('FLBMwcvOaEo', 'The Heart, Part 2: Heart Throbs', 'The heartbeat: pacemaker, electrical signals, cardiac output.'),
  cc('v43ej5lCeBo', 'Blood Vessels, Part 1: Form and Function', 'Arteries, veins, capillaries and blood pressure.'),
  cc('ZVklPwGALpI', 'Blood Vessels, Part 2', 'How blood flow is directed where it’s needed.'),
  cc('HQWlcSp9Sls', 'Blood, Part 1: True Blood', 'What blood is made of.'),
  os('19-4-cardiac-physiology', 'Cardiac physiology', 'Cardiac output, heart rate and stroke volume, including the effects of exercise.'),
])}`,
      },
    ],
  };

  const lungs = {
    key: 'lungs',
    title: '4 · Lungs and breathing',
    subtitle: 'How oxygen gets from the air into your muscles, and carbon dioxide gets out',
    intro: '<p>Breathing is the first step in the oxygen delivery chain. In healthy people the lungs are rarely what limits exercise, but understanding them explains why you get out of breath and why that’s fine.</p>',
    sections: [
      {
        id: 'airways',
        title: 'The airways',
        html: `<div class="g-pair">${pic('lungs.jpg', '<b>The respiratory system</b>: nose and mouth, throat, windpipe (trachea), the two bronchi and the lungs, with the diaphragm underneath.')}${pic('alveoli.jpg', '<b>The alveoli</b>: the airways branch more than twenty times and end in tiny air sacs wrapped in capillaries. There are hundreds of millions of them.')}</div>
<p>Spread out, the alveoli would cover something like 50–100 square metres, the floor of a small flat, and the barrier between air and blood is less than a thousandth of a millimetre thick. Oxygen simply <b>diffuses</b> across, from the air where there’s more of it into the blood where there’s less; carbon dioxide diffuses the other way.</p>
${demo(D.oxygen, '<b>Oxygen’s journey</b> and carbon dioxide’s return. Every link matters: lungs, blood, heart, capillaries and the mitochondria that finally use the oxygen.')}`,
      },
      {
        id: 'breathing',
        title: 'Breathing in and out',
        html: `${demo(D.breathing, '<b>The diaphragm</b> is a dome of muscle under the lungs. Contracting, it flattens and enlarges the chest, so air flows in. At rest, breathing out is just letting go.')}
${ul([
  '<b>What makes you breathe harder</b> is mainly rising <b>carbon dioxide</b>, sensed in the brainstem, not falling oxygen. Being out of breath during hard work is your body clearing CO₂: normal and safe.',
  '<b>How much</b>: about 6 litres of air a minute at rest (12–15 breaths of half a litre), and 100 litres or more during hard exercise, using the rib and stomach muscles too.',
  '<b>VO₂max</b> is the most oxygen your body can take in and use per minute: the best single measure of aerobic fitness. In healthy people it’s limited mostly by how much blood the heart can pump and how well the muscles use oxygen, not by the lungs. Regular training raises it, often by 10–20% in previously untrained people.',
])}
${tip('Breathing while lifting', '<p>Breathe in at the top, and out as you push through the hard part. For heavier lifts, take a breath and brace your middle (as if about to be poked in the stomach) for the rep, then breathe. Avoid holding your breath for long, especially if you have high blood pressure.</p>')}
${check([
  ['What mainly drives the urge to breathe harder during exercise?', 'Rising carbon dioxide (and acidity) in the blood, sensed by the brainstem.'],
  ['How does oxygen get from the alveoli into the blood?', 'By diffusion across the thin walls, from higher to lower concentration.'],
  ['What is VO₂max?', 'The maximum rate at which you can take in and use oxygen: a measure of aerobic fitness.'],
  ['Which muscle does most of the work of breathing in?', 'The diaphragm.'],
])}
${res([
  cc('bHZsvBdUC2I', 'Respiratory System, Part 1', 'The airways, the lungs and the mechanics of breathing.'),
  cc('Cqt4LjHnMEA', 'Respiratory System, Part 2', 'Gas exchange and how blood carries oxygen.'),
  ted('GVU_zANtroE', 'Oxygen’s surprisingly complex journey through your body', 'Enda Butler: the whole chain in five minutes.'),
  os('22-3-the-process-of-breathing', 'The process of breathing'),
  os('22-4-gas-exchange', 'Gas exchange'),
])}`,
      },
    ],
  };

  const energy = {
    key: 'energy',
    title: '5 · Energy: how muscles are fuelled',
    subtitle: 'ATP and the three systems that refill it, what fuel you burn, and what lactate really is',
    intro: '<p>This is the reading that ties muscles, heart and lungs together: why a sprint and a jog feel so different, why you need rests between sets, and what “aerobic” actually means.</p>',
    sections: [
      {
        id: 'atp',
        title: 'Everything runs on ATP',
        html: `<p>Muscles have one direct source of energy: <b>ATP</b> (adenosine triphosphate). Every pull of a myosin head spends one. But a muscle only holds enough ATP for a couple of seconds of all-out work, so it must be remade constantly, as fast as it’s used. Three systems do that, at different speeds:</p>
${table(['System', 'Fuel', 'Speed', 'Lasts', 'Example'], [
  ['<b>Phosphocreatine</b> (PCr)', 'Creatine phosphate stored in the muscle', 'Instant', 'About 10 seconds of maximal effort; mostly refilled in 3–5 minutes of rest', 'A heavy set of 3, a jump, a 60 m sprint'],
  ['<b>Glycolysis</b> (anaerobic)', 'Glucose and stored glycogen (carbohydrate), without oxygen', 'Fast', 'Leads from about 10 seconds to a minute or two of hard effort; makes lactate', 'A set of 12, a 400 m run'],
  ['<b>Aerobic</b> (oxidative)', 'Carbohydrate and fat (a little protein), burned with oxygen in the mitochondria', 'Slower to ramp up, but huge capacity', 'Minutes to hours', 'Walking, jogging, cycling, rest between sets'],
])}
${demo(D.energy, '<b>Who supplies the energy, by effort length.</b> All three systems run all the time; what changes is the share. Shape approximate, for all-out efforts, after Gastin (2001).')}
${key('What this means in practice', ul(['<b>Rest between sets</b> refills phosphocreatine: 1–2 minutes for small exercises, 2–3 minutes or more for heavy squats and deadlifts.', '<b>You can go hard or long, not both.</b> The faster systems are powerful but short-lived; the aerobic system is endless but has a speed limit.', '<b>Aerobic fitness helps everything</b>, including lifting: it’s the aerobic system that recovers you between sets and between workouts.']))}`,
      },
      {
        id: 'fuel',
        title: 'Carbs, fat and lactate',
        html: `${ul([
  '<b>Carbohydrate</b> is stored as glycogen in the muscles and liver: a few hundred grams, enough for roughly 90 minutes of hard endurance exercise. It’s the fuel for hard efforts.',
  '<b>Fat</b> is stored in huge amounts, tens of thousands of calories even in a lean person. It can only be burned aerobically, and slowly, so it fuels easy, long efforts.',
  'The harder you go, the bigger the share from carbohydrate; the easier, the bigger the share from fat. Total calories burned is what matters for body weight, not which fuel.',
])}
${warn('Lactate is not the villain', '<p>Lactate (often wrongly called lactic acid) is made by glycolysis, and its level rises in hard efforts. But it isn’t waste and doesn’t cause next-day soreness: it’s carried to the heart and to other muscles and burned as fuel, or turned back into glucose by the liver, and it’s cleared within an hour or so. The burning feeling of a hard set comes from other by-products of fast energy use. Blood lactate is still a useful marker of how hard you’re working.</p>')}
<h3>How hard am I working?</h3>
${table(['Effort', 'Talk test', 'Feels (0–10)', 'Mostly'], [
  ['Easy / moderate', 'Can talk in full sentences', '3–5', 'Aerobic: builds the base, and can be done often'],
  ['Hard (“threshold”)', 'A few words at a time', '6–8', 'Aerobic plus rising glycolysis and lactate'],
  ['Very hard', 'Can’t talk', '9–10', 'All systems, glycolysis and PCr heavy; minutes at most'],
])}
${check([
  ['Why do you need about 3 minutes of rest between heavy sets of squats?', 'To refill phosphocreatine, the instant energy source for short maximal efforts.'],
  ['Which energy system can only use fat?', 'None uses only fat, but fat can only be burned by the aerobic system.'],
  ['Does lactate cause the soreness you feel two days later?', 'No. Lactate is cleared within about an hour and used as fuel; delayed soreness comes from muscle micro-damage and repair.'],
  ['From about how long does an all-out effort get most of its energy aerobically?', 'About 75 seconds; beyond that the aerobic share keeps growing.'],
])}
${res([
  cc('fR3NxCR9z2U', 'Metabolism and Nutrition, Part 1', 'How cells turn food into ATP.'),
  cc('kb146Y1igTQ', 'Metabolism and Nutrition, Part 2', 'Carbohydrate, fat and protein metabolism.'),
  ['Watch', 'The surprising reason our muscles get tired', 'Christian Moro, TED-Ed (free, about 5 min)', 'https://www.ted.com/talks/christian_moro_the_surprising_reason_our_muscles_get_tired', 'What really makes a muscle fatigue.'],
  os('24-1-overview-of-metabolic-reactions', 'Overview of metabolic reactions'),
  paper('10.2165/00007256-200131100-00003', 'Energy system interaction and relative contribution during maximal exercise', 'Gastin, Sports Medicine, 2001', 'The source for the chart above. Optional.'),
  paper('10.1016/j.cmet.2018.03.008', 'The science and translation of lactate shuttle theory', 'Brooks, Cell Metabolism, 2018', 'Why lactate is a fuel, not a waste product. Optional.'),
])}`,
      },
    ],
  };

  const nerves = {
    key: 'nerves',
    title: '6 · Brain, nerves and hormones',
    subtitle: 'The control system: how movement starts, why practice makes you stronger, and how exercise changes your brain',
    intro: '<p>Every rep begins as a decision in your brain. The nervous system turns it into precisely timed signals to dozens of muscles, and it’s the first thing to improve when you train.</p>',
    sections: [
      {
        id: 'system',
        title: 'The nervous system',
        html: `${pic('nervous-system.jpg', '<b>The nervous system.</b> The <b>central</b> nervous system (brain and spinal cord) decides; the <b>peripheral</b> nervous system (the nerves) carries messages to and from the body.')}
${table(['Part', 'Does'], [
  ['Somatic (voluntary)', 'Moves your skeletal muscles: everything you choose to do'],
  ['Sensory nerves', 'Report back: touch, pain, and where your joints and muscles are (proprioception) from sensors in muscles and tendons'],
  ['Autonomic: sympathetic', '“Fight or flight”: raises heart rate and breathing, sends blood to muscles, releases adrenaline. Switched on by exercise'],
  ['Autonomic: parasympathetic', '“Rest and digest”: slows the heart, restores. Takes over after the workout, and during sleep'],
])}
${demo(D.nerve, '<b>From thought to movement</b>: the motor cortex signals down the spinal cord; motor neurons carry it to the muscle fibres.')}
${pic('motor-pathway.jpg', '<b>The main movement pathway</b> (corticospinal tract) from the motor cortex, crossing to the other side low in the brainstem, down the spinal cord to the motor neurons: the left brain moves the right side of the body.')}`,
      },
      {
        id: 'skill',
        title: 'Strength is a skill',
        html: `${ul([
  '<b>Recruitment and firing rate</b>: with practice you can switch on more motor units and fire them faster.',
  '<b>Coordination</b>: the muscles that do a movement fire together, and the ones that oppose it relax. A squat is a skill involving dozens of muscles.',
  '<b>Balance and body awareness</b> (proprioception) improve with practice, which also helps prevent falls and injuries.',
])}
${key('Train movements, and practise them well', '<p>Because the nervous system learns what you repeat, the way you practise a lift is how you’ll do it. Learn each exercise with light weights and good form, and keep the same technique as the weight goes up. Strength in one movement carries over only partly to others (specificity).</p>')}
<h3>Exercise and the brain</h3>
<p>Exercise is good for the brain itself: it improves mood, sleep and the ability to focus, reduces symptoms of anxiety and depression, and is linked to a lower risk of dementia. Some effects come after a single session; the larger ones build over months.</p>`,
      },
      {
        id: 'hormones',
        title: 'Hormones in brief',
        html: `${pic('endocrine.jpg', '<b>The endocrine system</b>: glands that release hormones into the blood, from the pituitary in the brain to the adrenal glands above the kidneys and the pancreas.')}
${ul([
  '<b>Adrenaline</b> (adrenal glands): the fast “go” signal: heart rate, breathing, fuel release.',
  '<b>Cortisol</b>: a stress hormone that frees up fuel during exercise; a normal part of training that settles with recovery and sleep.',
  '<b>Insulin</b> (pancreas): moves glucose into cells. Exercise makes muscles more sensitive to it, for a day or two after each session: one of its biggest health benefits.',
  '<b>Growth hormone and testosterone</b> rise briefly after hard workouts, but these short spikes matter far less for muscle growth than the work itself, protein and sleep.',
])}
${check([
  ['Which branch of the nervous system raises your heart rate when you start exercising?', 'The sympathetic (“fight or flight”) branch of the autonomic nervous system.'],
  ['Why practise a new exercise with light weights first?', 'Strength is partly a skill: the nervous system learns the movement pattern you repeat.'],
  ['What is proprioception?', 'Your sense of where your body and joints are, from sensors in muscles, tendons and joints.'],
  ['Which hormone does exercise make your muscles more sensitive to?', 'Insulin.'],
])}
${res([
  cc('qPix_X-9t7E', 'The Nervous System, Part 1', 'How the nervous system is organized.'),
  cc('QY9NTVh-Awo', 'Peripheral Nervous System', 'Nerves, reflexes and the sensors in muscles.'),
  cc('71pCilo8k4M', 'Autonomic Nervous System', '“Fight or flight” and “rest and digest”.'),
  cc('eWHH9je2zG4', 'Endocrine System, Part 1: Glands and Hormones', 'The hormone system.'),
  ['Watch', 'The brain-changing benefits of exercise', 'Wendy Suzuki, TED (free, 13 min)', 'https://www.ted.com/talks/wendy_suzuki_the_brain_changing_benefits_of_exercise', 'A neuroscientist on what exercise does for mood, memory and attention.'],
  os('10-4-nervous-system-control-of-muscle-tension', 'Nervous system control of muscle tension'),
])}`,
      },
    ],
  };

  return [muscles, bones, heart, lungs, energy, nerves];
};
