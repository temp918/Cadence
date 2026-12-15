// A+ Core 2 · 3.0 Software troubleshooting (23%): objectives 3.1–3.4.
'use strict';
const { table, tip, check, meta, res } = require('../study/html');
const { messer } = require('./common');

const T = (rows) => table(['Symptom', 'Likely causes', 'What to do'], rows);

const sections = [
  {
    id: 'windows',
    title: '3.1 Windows problems',
    html: `${meta(['Given a scenario', 'Objective 3.1'])}
${T([
  ['Blue screen of death (BSOD)', 'A bad driver, faulty RAM, a failing disk, overheating, a bad update', 'Note the stop code; check Event Viewer; boot safe mode; roll back the driver or update; test RAM; run <code>sfc /scannow</code>'],
  ['Degraded performance', 'Too many startup apps, low RAM, a full or failing disk, malware, background updates', 'Task Manager and Resource Monitor; disable startup apps; free disk space; scan; add RAM or an SSD'],
  ['Boot issues', 'Damaged boot files, wrong boot order, a failing drive, a bad update', 'Windows Recovery Environment: Startup Repair, System Restore, uninstall updates; <code>bootrec</code>; check boot order'],
  ['Frequent shutdowns', 'Overheating, a failing PSU, power settings, malware', 'Check temperatures and Event Viewer; check power options'],
  ['Services not starting', 'A dependent service stopped, wrong account or password, corrupt files', 'services.msc: check its dependencies, log-on account and start type; Event Viewer'],
  ['Applications crashing', 'Corrupt app files, incompatibility, missing updates, bad RAM', 'Update or repair/reinstall the app; compatibility mode; Event Viewer'],
  ['Low memory warnings', 'Too many apps, a memory leak, a too-small page file', 'Close apps; find the leaking process; enlarge virtual memory; add RAM'],
  ['USB controller resource warnings', 'Too many USB devices on one controller using up its resources (endpoints)', 'Move devices to other ports or controllers (rear ports, another USB generation); remove unused ones; update chipset drivers'],
  ['System instability', 'Drivers, overheating, failing hardware, corrupt system files', 'Event Viewer; <code>sfc</code>; check temperatures; test hardware'],
  ['No OS found', 'Wrong boot device (a USB stick left in), a damaged boot record, a dead drive', 'Remove media; check boot order; Startup Repair; check the drive in UEFI'],
  ['Slow profile load', 'A huge roaming profile, slow network to the profile server, a corrupt profile', 'Use folder redirection, trim the profile; rebuild a corrupt one'],
  ['Time drift', 'A dead CMOS battery, no time sync', 'Check the NTP time source (<code>w32tm</code>); replace the CMOS battery'],
])}
${tip('Tools for Windows problems', '<p>Safe mode (Shift+Restart → Troubleshoot → Advanced → Startup Settings), System Restore, rolling back drivers and updates, <code>sfc /scannow</code>, Event Viewer, msconfig, and the last resort: Reset this PC or reimage.</p>')}
${check([
  ['After a new graphics driver, Windows shows a BSOD every boot. Fix?', 'Boot safe mode and roll back the driver (or use System Restore).'],
  ['A PC says “No operating system found” after the weekend; a USB stick is plugged in. First step?', 'Remove the USB stick (and check the boot order).'],
  ['Domain users get Kerberos errors on one PC whose clock keeps drifting. Fix?', 'Check its time sync source; replace the CMOS battery if the clock is lost when off.'],
])}
${res([messer(1202, 'troubleshooting-windows', 'Troubleshooting Windows')])}`,
  },
  {
    id: 'mobile',
    title: '3.2 Mobile OS and app problems',
    html: `${meta(['Given a scenario', 'Objective 3.2'])}
${T([
  ['App fails to launch, close, or crashes', 'A bug, corrupt data, an old version', 'Force stop; clear the app’s cache/data (Android); update; reinstall; restart'],
  ['App fails to update or install', 'Low storage, poor connection, OS too old, store account or MDM restrictions', 'Free space; check the connection; update the OS; check restrictions'],
  ['Slow to respond', 'Low storage, too many apps, old OS', 'Close apps, free storage, restart, update'],
  ['OS fails to update', 'Not enough storage or battery, poor connection, the model is no longer supported', 'Free space, charge, use Wi-Fi; check if the device is still supported'],
  ['Battery life issues', 'Bright screen, background apps, poor signal, location services, an ageing battery', 'Check battery usage by app; reduce brightness and background activity; replace an old battery'],
  ['Random reboots', 'Overheating, a faulty app or update, a failing battery', 'Update; remove recent apps; check the battery; factory reset as a last resort'],
  ['Connectivity: Bluetooth, Wi-Fi, NFC', 'The radio off, airplane mode, pairing lost, out of range, NFC off in settings', 'Toggle the radio; forget and re-pair; restart; reset network settings'],
  ['Screen does not autorotate', 'Rotation lock on; the app doesn’t support rotation; a faulty sensor', 'Turn off rotation lock; try another app; restart'],
])}
${check([
  ['An Android app crashes on launch after an update. Before reinstalling, what do you try?', 'Force stop it and clear its cache (then its data).'],
  ['A phone won’t rotate in any app. First check?', 'Rotation lock.'],
])}
${res([messer(1202, 'troubleshooting-mobile-devices', 'Troubleshooting mobile devices')])}`,
  },
  {
    id: 'mobile-security',
    title: '3.3 Mobile security problems',
    html: `${meta(['Given a scenario', 'Objective 3.3'])}
<h3>Risky practices</h3>
${table(['Concern', 'Why it’s risky'], [
  ['Apps from unofficial stores (sideloading)', 'No vetting: much more likely to be malware'],
  ['Developer mode', 'Enables debugging and lowers protections; leave it off unless developing'],
  ['Root access / jailbreak', 'Removes the OS’s security model; MDM will usually block such devices'],
  ['Unauthorized or malicious apps, application spoofing', 'Fake apps that copy the name and look of real ones'],
])}
<h3>Symptoms of a compromised device</h3>
<p>High network traffic, a <b>data-usage limit notification</b> nobody expected, slow response, limited or no internet connectivity, a <b>high number of ads</b>, <b>fake security warnings</b> (“Your phone has 5 viruses! Install now”), apps behaving unexpectedly, and <b>leaked personal files or data</b>.</p>
<p>Fix: remove suspicious and recently installed apps, run a mobile security scan, update the OS, change passwords from a clean device, and <b>factory reset</b> if it continues (restoring from a backup made before the infection).</p>
${check([
  ['A phone suddenly uses all its data and shows full-screen ads. Likely cause and first step?', 'A malicious app (adware); find and remove recently installed apps, then scan.'],
  ['Why does MDM block jailbroken phones?', 'Jailbreaking removes the OS’s security protections, so company data on it can’t be trusted to be safe.'],
])}
${res([messer(1202, 'troubleshooting-mobile-device-security', 'Troubleshooting mobile device security')])}`,
  },
  {
    id: 'pc-security',
    title: '3.4 PC security problems',
    html: `${meta(['Given a scenario', 'Objective 3.4'])}
${table(['Symptom', 'What it suggests'], [
  ['Unable to access the network', 'Malware changing network settings, the proxy or DNS, or a PC quarantined by the network'],
  ['Desktop alerts, false antivirus alerts', 'Rogue antivirus (scareware) trying to sell a fake fix'],
  ['Altered system or personal files: missing or renamed files, inability to access files', 'Ransomware or other malware'],
  ['Unwanted notifications within the OS', 'A malicious website allowed to send browser notifications, or adware'],
  ['OS update failures', 'Malware blocking updates to protect itself'],
  ['Random/frequent pop-ups', 'Adware, a malicious extension'],
  ['Certificate warnings', 'A fake site, an on-path attack, or the PC’s clock being wrong'],
  ['Redirection', 'Hijacked DNS settings or hosts file, or a malicious extension'],
  ['Degraded browser performance', 'Malicious or too many extensions, adware'],
])}
<p>Fix: follow the <b>malware removal procedure</b> (Security 2.6). For browser problems, remove unknown extensions, reset the browser, check the proxy and DNS settings and the hosts file (<code>C:\\Windows\\System32\\drivers\\etc\\hosts</code>), and revoke notification permissions.</p>
${check([
  ['Typing a bank’s address opens a different site. What two places could be altered?', 'DNS settings and the hosts file (or a malicious extension).'],
  ['A pop-up says the PC is infected and to call a phone number. What is it?', 'A fake security alert (scam / scareware): don’t call; close it, and scan the PC.'],
])}
${res([messer(1202, 'troubleshooting-security-issues', 'Troubleshooting security issues')])}`,
  },
];

module.exports = {
  key: 'c2-software',
  title: 'Core 2 · 3 Software troubleshooting',
  subtitle: '23% of Core 2: Windows, mobile OS and app problems, and mobile and PC security symptoms',
  intro: '<p>Objectives 3.1–3.4 of 220-1202. The matching deck is <b>A+ 10 · Core 2 Software troubleshooting</b>.</p>',
  sections,
};
