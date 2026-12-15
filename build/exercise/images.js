// Pictures for the Exercise readings, all found on Wikimedia Commons (licences checked when fetched): figures
// from OpenStax Anatomy and Physiology (Rice University), and exercise illustrations by Everkinetic.
'use strict';
const os = (file, title, width = 1100) => ({ file, title, width, by: 'OpenStax College' });
const ek = (name) => ({ file: `${name.toLowerCase()}.png`, title: `File:${name}.png`, width: 520, by: 'Everkinetic' });
module.exports = [
  os('muscles-front-back.jpg', 'File:1105 Anterior and Posterior Views of Muscles.jpg', 1400),
  os('muscle-fibre.jpg', 'File:1007 Muscle Fibes (large).jpg'),
  os('sliding-filament.jpg', 'File:1006 Sliding Filament Model of Muscle Contraction.jpg'),
  os('motor-end-plate.jpg', 'File:1009 Motor End Plate and Innervation.jpg'),
  os('skeleton.jpg', 'File:701 Axial Skeleton-01.jpg'),
  os('long-bone.jpg', 'File:603 Anatomy of Long Bone.jpg'),
  os('bone-mass-age.jpg', 'File:615 Age and Bone Mass.jpg'),
  os('synovial-joints.jpg', 'File:909 Types of Synovial Joints.jpg', 1300),
  os('knee.jpg', 'File:917 Knee Joint.jpg'),
  os('shoulder-joint.jpg', 'File:914 Shoulder Joint.jpg'),
  os('spine.jpg', 'File:715 Vertebral Column.jpg'),
  os('disc.jpg', 'File:716 Intervertebral Disk.jpg'),
  os('heart-position.jpg', 'File:2001 Heart Position in ThoraxN.jpg'),
  os('heart-inside.jpg', 'File:2008 Internal Anatomy of the HeartN.jpg'),
  os('circulation.jpg', 'File:2003 Dual System of Human Circulation.jpg'),
  os('cardiac-cycle.jpg', 'File:2027 Phases of the Cardiac Cycle.jpg'),
  os('lungs.jpg', 'File:2301 Major Respiratory Organs.jpg'),
  os('alveoli.jpg', 'File:2310 Structures of the Respiratory Zone-a.jpg'),
  os('nervous-system.jpg', 'File:1201 Overview of Nervous System.jpg'),
  os('motor-pathway.jpg', 'File:1426 Corticospinal Pathway.jpg'),
  os('endocrine.jpg', 'File:1801 The Endocrine System.jpg'),
  ...['Squats-1', 'Squats-2', 'Romanian-deadlift-1', 'Romanian-deadlift-2', 'Push-ups-1', 'Push-ups-2', 'Reverse-grip-bent-over-rows-1', 'Reverse-grip-bent-over-rows-2', 'Dumbbell-shoulder-press-1', 'Dumbbell-shoulder-press-2', 'Lunges-1', 'Lunges-2', 'Bridge-1', 'Bridge-2', 'Side-plank-1', 'Side-plank-2'].map(ek),
];
