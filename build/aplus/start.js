// A+ reading 1: the exams themselves, how they're scored, how the questions work and a study plan.
'use strict';
const { table, key, warn, tip, check, steps, ul } = require('../study/html');

const sections = [
  {
    id: 'what',
    title: 'What A+ is',
    html: `<p>CompTIA A+ is the standard entry certificate for IT support: the help desk, desktop support and field technician jobs. It says you can build, fix and secure a PC, phone and small network, and work with users. You get it by passing <b>two exams</b>, in either order:</p>
${table(['', 'Core 1', 'Core 2'], [
  ['Exam code', '220-1201', '220-1202'],
  ['Covers', 'Mobile devices, networking, hardware, virtualization and cloud, hardware and network troubleshooting', 'Operating systems, security, software troubleshooting, operational procedures'],
  ['Questions', 'At most 90', 'At most 90'],
  ['Time', '90 minutes', '90 minutes'],
  ['Passing score', '675 on a scale of 100–900', '700 on a scale of 100–900'],
])}
<p>This is the <b>V15</b> series, launched on 25 March 2025. Both of your exams must come from the same series: you can’t pass a 220-1101 and a 220-1202 and combine them. Everything in this folder follows the final V15 exam objectives (document version 4.0 of each).</p>
${key('The certificate lasts three years', '<p>You renew it by passing a higher CompTIA exam or by earning continuing-education credits (20 for A+) during those three years.</p>')}`,
  },
  {
    id: 'questions',
    title: 'How the questions work',
    html: `<p>There are three kinds of question:</p>
${ul([
  '<b>Multiple choice</b>: one answer, or several (“Choose two”). The question says how many.',
  '<b>Drag and drop</b>: match items, or put steps in order.',
  '<b>Performance-based questions (PBQs)</b>: a small simulation. Configure a SOHO router, run commands in a command prompt, match cables to ports, pick the right RAID level for drives you’re given, sort malware symptoms. They usually come first and take longest.',
])}
<p>Most objectives start with “Given a scenario…”, which means the question will describe a situation, not ask for a definition: <i>“A user reports that their laptop shows a 169.254.10.4 address and can’t reach the internet. Which of the following should a technician check FIRST?”</i> You need the fact (169.254 means DHCP failed) and the judgement (check the DHCP server or the connection, not reinstall the network driver).</p>
${tip('Read the last line first', '<p>Questions often have a paragraph of story and then ask for the <b>FIRST</b>, <b>BEST</b> or <b>MOST likely</b> thing. Several answers can be true; only one fits that word. FIRST usually means the least disruptive, quickest check. BEST means the one that solves the whole problem with the least risk.</p>')}
${ul([
  '<b>Scaled score</b>: questions aren’t all worth the same, and the result is converted to the 100–900 scale. CompTIA doesn’t publish a percentage to aim for; scoring 85% or more on good practice tests is a sensible sign you’re ready.',
  '<b>No penalty for guessing</b>: never leave a question blank.',
  '<b>Flag and return</b>: you can mark a question and come back. If a PBQ is eating your time, flag it, do the multiple choice, then go back.',
  '<b>Unscored questions</b>: a few questions are being tried out and don’t count. You can’t tell which, so treat all of them seriously.',
])}`,
  },
  {
    id: 'method',
    title: 'The troubleshooting method',
    html: `<p>CompTIA’s troubleshooting method is printed in both objectives documents. In the V15 exams it isn’t tested as its own objective, but every “Given a scenario, troubleshoot…” question assumes you think this way, and it’s how real support work goes:</p>
${steps([
  '<b>Identify the problem.</b> Ask the user what happened and what changed; reproduce it; back up data before you change anything.',
  '<b>Establish a theory of probable cause</b>, questioning the obvious (is it plugged in, turned on, the right input?). Research the error message if needed.',
  '<b>Test the theory</b> to find the cause. If it’s wrong, form a new theory or escalate.',
  '<b>Establish a plan of action</b> to fix it and <b>implement</b> the solution (and think about what else the fix affects).',
  '<b>Verify full system functionality</b> and, if applicable, put <b>preventive measures</b> in place.',
  '<b>Document</b> what you found, what you did and the outcome.',
])}
${tip('A classic exam trap', '<p>Answers that jump ahead (replace the motherboard!) before the simple checks are almost always wrong. Simple, cheap and quick first; then escalate.</p>')}`,
  },
  {
    id: 'plan',
    title: 'A study plan',
    html: `<p>With no IT background, plan on about 6–10 weeks per exam at an hour or so a day; less if you already fix computers. One way to use this folder:</p>
${steps([
  '<b>See the whole map first</b> (the Syllabus map reading), so each topic has a place to go.',
  '<b>One domain at a time</b>: read its reading here, watch the matching Professor Messer videos (linked in each section), then drill its deck in Learn until every card is mastered.',
  '<b>Every day</b>: 10 minutes of the Ports and protocols and Acronyms decks until they’re automatic. They show up everywhere.',
  '<b>Hands on</b>: run every Windows and Linux command in this folder on your own computer (a free Linux virtual machine in VirtualBox covers Linux, and teaches virtualization too). Open each MMC tool. Log in to your router and find each setting named in the SOHO sections.',
  '<b>Practice exams near the end</b>: when you’re scoring 85%+ on good practice tests, book the exam. Professor Messer and others sell practice exams; CompTIA sells its own CertMaster practice.',
])}
${warn('Avoid “brain dumps”', '<p>Sites that sell the real exam questions are against CompTIA’s rules: using them can get your certificate revoked and you banned from testing. They’re also often wrong. Learn the material instead.</p>')}`,
  },
  {
    id: 'day',
    title: 'Booking and test day',
    html: `${ul([
  'Buy a voucher from CompTIA (students can get a discount), then book through Pearson VUE: at a test centre, or online at home with a webcam and a clean, quiet room.',
  'Bring government ID that matches your registration exactly.',
  'You get a note board or whiteboard. Before starting, some people jot down the port numbers and the laser printing steps from memory.',
  'Your score shows as soon as you finish, with the objectives you missed questions in. If you fail, you can retake (a waiting period applies from the third attempt).',
])}`,
  },
  {
    id: 'acronyms',
    title: 'Fixes to the official acronym list',
    html: `<p>Both objectives documents end with a list of acronyms you should know; the Acronyms deck in this folder has all of them. Both lists have some mistakes (the Core 2 list fixes three of them). The deck uses the right meanings:</p>
${table(['Acronym', 'Printed in the list', 'What it actually stands for'], [
  ['CAC', 'Calling-card Authorization Computer', 'Common Access Card (the US military’s smart ID card)'],
  ['NAT', 'Network Access Translation', 'Network Address Translation (fixed in the Core 2 list)'],
  ['RADIUS', 'Remote Authentication Dial-in User Server', 'Remote Authentication Dial-In User Service'],
  ['SPICE', 'Software Process Improvement and Capability Determination', 'Simple Protocol for Independent Computing Environments (a remote-desktop protocol; fixed in Core 2)'],
  ['WISP', 'Written Internet Service Provider', 'Wireless Internet service provider'],
  ['XXS', 'Cross-site Scripting', 'XSS (fixed in Core 2)'],
  ['HDMI', 'High-definition Media Interface', 'High-Definition Multimedia Interface'],
  ['IMAP', 'Internet Mail Access Protocol', 'Internet Message Access Protocol'],
  ['exFAT', 'Extended File Allocation Table', 'Extensible File Allocation Table (as Core 2 objective 1.1 itself says)'],
  ['VNC', 'Virtual Network Computer', 'Virtual Network Computing'],
])}
<p>Two more to know: <b>NAS</b> is listed as Network Access Server, which is a real RADIUS term (the device a user connects through), but in everyday IT NAS nearly always means <b>network-attached storage</b>, a file server box; know both. And objective 3.7 says “Printer Control Language” while the list says “Printer Command Language”: HP’s official name is Printer Command Language, but both are used for PCL.</p>`,
  },
  {
    id: 'check',
    title: 'Check yourself',
    html: check([
      ['How many exams do you need for A+, and can they come from different series?', 'Two: Core 1 (220-1201) and Core 2 (220-1202). Both must be from the same series (V15).'],
      ['What are the passing scores?', '675 for Core 1 and 700 for Core 2, both on a 100–900 scale.'],
      ['A question asks what to do FIRST. What kind of answer is it usually looking for?', 'The simplest, least disruptive check that tests the most likely cause: question the obvious before replacing parts or reinstalling.'],
      ['What are the six steps of the troubleshooting method?', 'Identify the problem; establish a theory (question the obvious); test the theory; plan and implement the fix; verify full functionality and add preventive measures; document findings, actions and outcomes.'],
      ['Is there a penalty for a wrong answer?', 'No. Answer every question.'],
    ]),
  },
];

module.exports = {
  key: 'start',
  title: 'Start here: the exams',
  subtitle: 'What A+ is, how the two exams are scored, the question types, a study plan and test day',
  intro: '<p>Read this once before starting. It explains how the exams work and how to use the rest of this folder.</p>',
  sections,
};
