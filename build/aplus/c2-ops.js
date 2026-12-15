// A+ Core 2 · 4.0 Operational procedures (21%): objectives 4.1–4.10.
'use strict';
const { table, key, warn, tip, check, steps, ul, meta, res } = require('../study/html');
const { messer, nist } = require('./common');

const sections = [
  {
    id: 'docs',
    title: '4.1 Documentation and ticketing',
    html: `${meta(['Given a scenario', 'Objective 4.1'])}
<h3>Ticketing systems</h3>
<p>Every request gets a <b>ticket</b> recording: the <b>user</b> and <b>device</b>, a <b>description</b> of the issue, a <b>category</b>, a <b>severity</b> (how badly it affects work), and the <b>escalation level</b> (tier 1 help desk → tier 2 specialists → tier 3 engineers or vendor). Write clearly and concisely: the issue description, progress notes and the resolution, so anyone can pick it up later.</p>
<h3>Asset management</h3>
${ul([
  '<b>Inventory lists</b> and <b>asset tags/IDs</b> on every device.',
  '<b>CMDB</b> (configuration management database): records each asset, its configuration and how it relates to others.',
  '<b>Procurement life cycle</b>: from purchase to deployment, maintenance and disposal.',
  '<b>Warranty and licensing</b> tracked with each asset, and its <b>assigned user</b>.',
])}
<h3>Types of documents</h3>
${table(['Document', 'Purpose'], [
  ['Incident report', 'Records what happened in an incident and what was done'],
  ['Standard operating procedure (SOP)', 'Step-by-step instructions for routine tasks, such as a custom software installation'],
  ['New user / onboarding checklist', 'Account, licences, hardware, access, training for a new starter'],
  ['Off-boarding checklist', 'Disable the account, collect devices, remove access, transfer data'],
  ['Service-level agreement (SLA)', 'The agreed service levels: response and resolution times, uptime; internal (between departments) or external (with a vendor)'],
  ['Knowledge base / articles', 'Searchable solutions to known problems, for staff and users'],
])}
${check([
  ['A ticket can’t be solved at the help desk. What happens?', 'It’s escalated to the next level, with clear notes of what was tried.'],
  ['What is the first step when an employee leaves?', 'Follow the off-boarding checklist: disable their account first, then collect equipment and remove access.'],
])}
${res([messer(1202, 'ticketing-systems', 'Ticketing systems'), messer(1202, 'asset-management', 'Asset management'), messer(1202, 'document-types', 'Document types')])}`,
  },
  {
    id: 'change',
    title: '4.2 Change management',
    html: `${meta(['Given a scenario', 'Objective 4.2'])}
<p>Change management makes sure changes to systems are planned, approved, tested and reversible, so they don’t cause outages.</p>
${steps([
  '<b>Request form</b>: the <b>purpose</b>, <b>scope</b>, <b>affected systems and impact</b>, the <b>date and time</b> (inside a <b>maintenance window</b>, not during a <b>change freeze</b>), the <b>responsible staff</b>.',
  '<b>Change type</b>: <b>standard</b> (pre-approved routine), <b>normal</b> (needs approval), <b>emergency</b> (urgent, approved fast and reviewed afterwards).',
  '<b>Risk analysis</b>: the <b>risk level</b> and what could go wrong.',
  '<b>Plans</b>: a <b>rollback plan</b> (how to undo it) and a <b>backup plan</b>; <b>sandbox testing</b> first.',
  '<b>Change board (CAB) approval</b>.',
  '<b>Implementation</b>, with <b>peer review</b>.',
  '<b>End-user acceptance</b>: users confirm it works. Then document it.',
])}
${check([
  ['An update broke the payroll app. What should have been prepared?', 'A rollback plan (and testing in a sandbox first).'],
  ['When are changes normally scheduled?', 'In an agreed maintenance window, and never during a change freeze.'],
])}
${res([messer(1202, 'change-management', 'Change management')])}`,
  },
  {
    id: 'backup',
    title: '4.3 Backup and recovery',
    html: `${meta(['Given a scenario', 'Objective 4.3'])}
${table(['Type', 'Backs up', 'Restore needs', 'Archive bit'], [
  ['Full', 'Everything', 'Just the full backup', 'Cleared'],
  ['Incremental', 'Changes since the <b>last backup of any kind</b>', 'The full + <b>every</b> incremental since, in order: slowest restore, fastest backup', 'Cleared'],
  ['Differential', 'Changes since the <b>last full</b>', 'The full + the <b>latest</b> differential only', 'Not cleared'],
  ['Synthetic full', 'Built by combining the last full with later incrementals, on the backup server, without re-reading the source', 'Just the synthetic full', ''],
])}
<p><b>Recovery</b> can go <b>in place</b> (overwrite the original) or to an <b>alternative location</b> (restore beside it, to compare or keep both).</p>
<p><b>Backup testing</b>: test restores regularly; a backup you’ve never restored isn’t proven. Decide the <b>frequency</b> by how much data you can afford to lose.</p>
<h3>Rotation and the 3-2-1 rule</h3>
${key('3-2-1', '<p>Keep <b>3</b> copies of your data, on <b>2</b> different kinds of media, with <b>1</b> copy offsite (or in the cloud).</p>')}
<p><b>Onsite</b> backups restore fast; <b>offsite</b> survive fire, theft and ransomware. <b>Grandfather-father-son</b> (GFS) keeps daily (son), weekly (father) and monthly (grandfather) backups, reusing the media in rotation.</p>
${check([
  ['Full on Sunday, incrementals Monday to Thursday. The server dies Friday. What do you restore?', 'Sunday’s full, then Monday, Tuesday, Wednesday and Thursday’s incrementals, in order.'],
  ['Same, but with differentials?', 'Sunday’s full and Thursday’s differential.'],
  ['What does 3-2-1 mean?', 'Three copies, two kinds of media, one offsite.'],
])}
${res([messer(1202, 'managing-backups', 'Managing backups')])}`,
  },
  {
    id: 'safety',
    title: '4.4 Safety',
    html: `${meta(['Given a scenario', 'Objective 4.4'])}
${ul([
  '<b>ESD</b> (electrostatic discharge): a static shock you can’t feel can still damage components. Wear an <b>ESD strap</b> clipped to the case or a ground, work on an <b>ESD mat</b>, keep parts in <b>antistatic bags</b>, hold cards by their edges.',
  '<b>Electrical safety</b>: <b>disconnect power</b> before working inside a PC; equipment must be <b>grounded</b>; never open power supplies or CRT monitors.',
  '<b>Cable management</b>: tidy, out of walkways, so nobody trips.',
  '<b>Lifting</b>: bend your knees, lift with your legs, keep the load close and your back straight; get help or a cart for heavy items.',
  '<b>Fire safety</b>: electrical fires need a <b>Class C</b> extinguisher (US; CO₂ is common); never water.',
  '<b>Protective gear</b>: <b>safety goggles</b> when using compressed air or cutting, an <b>air filter mask</b> for dust and toner.',
  '<b>Compliance</b> with government safety regulations (such as OSHA in the US).',
])}
${warn('Unplug first, ground yourself second', '<p>An ESD strap protects components; it does nothing for you against mains voltage. The power must be off and unplugged.</p>')}
${check([
  ['Which extinguisher class is for electrical fires in the US?', 'Class C.'],
  ['You need to carry a new RAM module to another room. How?', 'In its antistatic bag, held by the edges.'],
])}
${res([messer(1202, 'managing-electrostatic-discharge', 'Managing electrostatic discharge'), messer(1202, 'safety-procedures', 'Safety procedures')])}`,
  },
  {
    id: 'environment',
    title: '4.5 Environment and power',
    html: `${meta(['Summarize', 'Objective 4.5'])}
${ul([
  '<b>MSDS</b> (material safety data sheet, now usually SDS): the maker’s document on handling, hazards, first aid and disposal of a product like toner or cleaning fluid.',
  '<b>Disposal</b>: batteries (especially lithium) to battery recycling, never the bin; toner cartridges returned to the maker or recycled; other devices via certified e-waste recycling.',
  '<b>Temperature, humidity and ventilation</b>: keep equipment cool and ventilated; <b>low humidity</b> raises static (ESD), <b>high humidity</b> causes condensation and corrosion (aim for about 40–60%).',
  '<b>Placement and dust</b>: keep equipment off the floor and away from heat; clean dust with <b>compressed air</b> (outside, with goggles) or an ESD-safe vacuum.',
])}
<h3>Power problems</h3>
${table(['Problem', 'Means', 'Protection'], [
  ['Surge / spike', 'A brief jump in voltage', 'Surge suppressor (rated in joules)'],
  ['Brownout', 'A drop in voltage (sag)', 'UPS (line-interactive or online models correct it)'],
  ['Blackout', 'Power lost completely', 'UPS: battery power long enough to save work and shut down safely'],
])}
${check([
  ['Servers must stay up through short power cuts and shut down cleanly in long ones. What’s needed?', 'A UPS (uninterruptible power supply), with shutdown software.'],
  ['Where do you find how to dispose of a cleaning chemical?', 'Its MSDS/SDS.'],
])}
${res([messer(1202, 'environmental-impacts', 'Environmental impacts')])}`,
  },
  {
    id: 'privacy',
    title: '4.6 Incident response, licensing, privacy and policies',
    html: `${meta(['Explain', 'Objective 4.6'])}
<h3>When you find prohibited content or activity</h3>
${steps([
  '<b>Identify</b> it, and don’t touch anything more than needed.',
  '<b>Inform management</b> (and, through them, law enforcement as necessary).',
  '<b>Preserve evidence</b>: make a <b>copy of the drive</b> to work from (with a hash to prove it matches), and collect the most volatile data first (the <b>order of volatility</b>: CPU cache and RAM before disk, disk before backups).',
  '<b>Chain of custody</b>: document everyone who handles the evidence, when and why, so it stays admissible.',
  '<b>Document</b> the incident.',
])}
<h3>Licensing</h3>
${table(['Licence', 'Means'], [
  ['EULA (end-user license agreement)', 'The terms you accept to use the software'],
  ['Valid licences', 'Every installation needs one; running unlicensed copies is piracy'],
  ['Perpetual', 'Pay once, use that version forever (vs a subscription)'],
  ['Personal vs corporate', 'Home licences often forbid business use; corporate licences cover a number of users or devices'],
  ['Open source', 'Source code is free to see, change and share, under the licence’s terms (GPL, MIT, Apache)'],
  ['DRM (digital rights management)', 'Technology that restricts copying and use'],
])}
<h3>Regulated data</h3>
<p>Some data has legal protections and must be handled, stored and destroyed carefully: <b>credit card payment information</b> (PCI DSS), <b>government-issued personal information</b> (social security or passport numbers), <b>PII</b> (personally identifiable information: anything identifying a person), and <b>healthcare data</b> (HIPAA in the US). <b>Data retention requirements</b> set how long records must be kept.</p>
<p><b>NDA / MNDA</b>: a (mutual) non-disclosure agreement keeps shared confidential information secret. An <b>AUP</b> (acceptable use policy) says what users may and may not do with company systems; <b>splash screens</b> at log-in show the AUP or a legal notice before access.</p>
${check([
  ['A technician finds illegal images while fixing a PC. First action?', 'Stop, don’t alter anything, and report to management per policy (preserving the evidence and chain of custody).'],
  ['What document tracks evidence from collection to court?', 'The chain of custody.'],
  ['What’s collected first by the order of volatility?', 'The most volatile: CPU registers/cache and RAM, before disk.'],
])}
${res([messer(1202, 'incident-response', 'Incident response'), messer(1202, 'privacy-licensing-and-policies', 'Privacy, licensing, and policies'), nist('SpecialPublications/NIST.SP.800-61r3', 'SP 800-61 Rev. 3: Incident Response Recommendations', 'The current US government guide to incident response.')])}`,
  },
  {
    id: 'professional',
    title: '4.7 Communication and professionalism',
    html: `${meta(['Given a scenario', 'Objective 4.7', 'Common, easy points'])}
${ul([
  '<b>Appearance</b>: match the setting: formal or business casual.',
  '<b>Language</b>: plain words; avoid jargon, acronyms and slang.',
  '<b>Attitude</b>: positive, confident.',
  '<b>Listen actively</b> and don’t interrupt; take notes.',
  '<b>Be culturally sensitive</b>; use proper titles.',
  '<b>Be on time</b>; if late, contact the customer.',
  '<b>Avoid distractions</b>: no personal calls, texting, social media or personal interruptions.',
  '<b>Difficult customers</b>: don’t argue or get defensive; don’t dismiss their problem; don’t judge; <b>clarify</b> with open-ended questions and restate the problem to confirm understanding; don’t talk about other customers or the situation on social media.',
  '<b>Set and meet expectations</b>: give a timeline and keep the customer updated; offer repair or replace options; document the work; <b>follow up</b> later to make sure they’re satisfied.',
  '<b>Confidential materials</b>: don’t look at, copy or discuss customers’ files, papers on their desk or printouts.',
])}
${check([
  ['An angry customer blames you for a failed update. Best response?', 'Stay calm, don’t argue, listen, restate the problem, and explain what you’ll do and when.'],
  ['Your phone rings with a personal call during a repair at a client’s desk. What do you do?', 'Don’t take it (unless it’s an emergency); avoid distractions.'],
])}
${res([messer(1202, 'communication', 'Communication'), messer(1202, 'professionalism', 'Professionalism')])}`,
  },
  {
    id: 'scripting',
    title: '4.8 Scripting basics',
    html: `${meta(['Explain', 'Objective 4.8'])}
${table(['Extension', 'Language', 'Runs on'], [
  ['.bat', 'Windows batch file (Command Prompt commands)', 'Windows'],
  ['.ps1', 'PowerShell', 'Windows (and Linux/macOS with PowerShell 7)'],
  ['.vbs', 'VBScript (legacy; Microsoft is phasing it out)', 'Windows'],
  ['.sh', 'Shell script (Bash, zsh)', 'Linux, macOS'],
  ['.js', 'JavaScript', 'Browsers, Node.js, Windows Script Host'],
  ['.py', 'Python', 'Anywhere with Python installed'],
])}
<p><b>Use cases</b>: basic automation, restarting machines, remapping network drives, installing applications, automated backups, gathering information and data, and initiating updates.</p>
${warn('Script with care', `${ul(['A script from an untrusted source can <b>introduce malware</b>.', 'A mistake can <b>change system settings</b> on every machine it runs on.', 'A badly written loop or memory use can <b>crash browsers or systems</b> (mishandled resources).', 'Test on one machine first.'])}`)}
<p>Basic ideas you should recognise: <b>variables</b> (named values), <b>loops</b> (repeat for each item), <b>conditions</b> (if… then…), <b>comments</b> (# in PowerShell, Python and shell; REM or :: in batch; ' in VBScript; // in JavaScript).</p>
<pre><code># PowerShell: restart the print spooler on three PCs
$pcs = "PC01", "PC02", "PC03"
foreach ($pc in $pcs) {
  Get-Service -Name Spooler -ComputerName $pc | Restart-Service   # Windows PowerShell 5.1
}</code></pre>
${check([
  ['Which script type would a Linux admin most likely write?', '.sh (a shell script).'],
  ['Which file extension is PowerShell?', '.ps1.'],
  ['Name a risk of running scripts downloaded from forums.', 'They might contain malware or make unintended system changes.'],
])}
${res([messer(1202, 'scripting-languages', 'Scripting languages'), messer(1202, 'scripting-use-cases', 'Scripting use cases')])}`,
  },
  {
    id: 'remote',
    title: '4.9 Remote access',
    html: `${meta(['Given a scenario', 'Objective 4.9'])}
${table(['Tool', 'What it does', 'Security'], [
  ['RDP (Remote Desktop Protocol)', 'Full Windows desktop remotely (TCP 3389)', 'Never expose it straight to the internet; use a VPN or gateway, MFA and Network Level Authentication'],
  ['VPN', 'Encrypted tunnel into the network', 'Strong authentication (MFA); keep the VPN device patched'],
  ['VNC (Virtual Network Computing)', 'Cross-platform screen sharing', 'Often weakly encrypted by default: tunnel it over SSH or a VPN'],
  ['SSH (Secure Shell)', 'Encrypted command line (TCP 22)', 'Use keys instead of passwords; disable root login'],
  ['RMM (remote monitoring and management)', 'IT providers monitor, patch and fix many clients’ machines', 'A high-value target: an attacker in the RMM reaches every client: MFA and tight access'],
  ['SPICE (Simple Protocol for Independent Computing Environments)', 'Remote display for virtual machines (KVM/QEMU)', 'Encrypt with TLS'],
  ['WinRM (Windows Remote Management)', 'Run PowerShell commands on remote Windows machines', 'Use HTTPS and restrict who may connect'],
  ['Third-party tools', 'Screen-sharing, videoconferencing, file transfer, desktop management software', 'Use approved, patched tools; watch for scammers using them to get into PCs'],
])}
${check([
  ['A scammer calls, says they’re from “Windows support” and asks the user to install a screen-sharing tool. What is it?', 'A social engineering (tech support) scam: hang up, don’t install anything.'],
  ['Which remote tool gives a Linux server’s command line securely?', 'SSH.'],
])}
${res([messer(1202, 'remote-access', 'Remote access')])}`,
  },
  {
    id: 'ai',
    title: '4.10 Artificial intelligence basics',
    html: `${meta(['Explain', 'Objective 4.10', 'New in V15'])}
${ul([
  '<b>Application integration</b>: AI built into everyday tools: assistants in office apps, email summaries, search, help desk chatbots.',
  '<b>Policy</b>: the organization’s rules on <b>appropriate use</b>: which tools are allowed, for what, and what data may go into them. Passing off AI output as your own work can be <b>plagiarism</b>.',
  '<b>Limitations</b>: <b>bias</b> (the model repeats biases in its training data), <b>hallucinations</b> (confident, fluent, made-up answers), and <b>accuracy</b> (always check output before relying on it).',
  '<b>Private vs public AI</b>: a <b>public</b> AI service may keep and learn from what you type, so company and personal data shouldn’t be pasted into it; a <b>private</b> (enterprise or self-hosted) model keeps data inside the organization. Consider <b>data security</b>, the <b>data source</b> it was trained on or can read, and <b>data privacy</b>.',
])}
${check([
  ['An employee pastes customer records into a free public chatbot to summarize them. What’s the risk?', 'A data privacy breach: the service may store or train on the data. Company policy should allow only approved, private tools for such data.'],
  ['What’s an AI hallucination?', 'A confident, plausible answer that’s false or made up.'],
])}
${res([messer(1202, 'managing-ai', 'Managing AI'), nist('ai/NIST.AI.600-1', 'NIST AI 600-1: Generative AI Profile', 'The risks of generative AI and how organizations manage them.')])}`,
  },
];

module.exports = {
  key: 'c2-ops',
  title: 'Core 2 · 4 Operational procedures',
  subtitle: '21% of Core 2: documentation, change management, backups, safety, environment, incidents and licensing, professionalism, scripting, remote access and AI',
  intro: '<p>Objectives 4.1–4.10 of 220-1202. The matching deck is <b>A+ 11 · Core 2 Operational procedures</b>.</p>',
  sections,
};
