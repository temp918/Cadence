// A+ Core 1 · 5.0 Hardware and network troubleshooting (28%): objectives 5.1–5.6.
'use strict';
const { table, tip, warn, check, meta, res, ul } = require('../study/html');
const { messer, wiki } = require('./common');

const T = (rows) => table(['Symptom', 'Likely causes', 'What to do'], rows);

const sections = [
  {
    id: 'approach',
    title: 'How to approach these questions',
    html: `<p>Every objective in this domain is “Given a scenario, troubleshoot…”: a symptom, and which cause or fix is most likely. Three habits answer most of them:</p>
${ul([
  '<b>Simple and cheap first.</b> Power, cables, settings and restarts before replacing parts; replace the cheapest likely part before the expensive one.',
  '<b>Match the symptom to the part that does that job.</b> Clock wrong → the CMOS battery keeps the clock. Toner rubs off → the fuser melts it on. 169.254 address → DHCP gives addresses.',
  '<b>Protect the data and the person.</b> A grinding drive: back it up now. A burning smell or swollen battery: power off before anything else.',
])}`,
  },
  {
    id: 'board',
    title: '5.1 Motherboard, RAM, CPU and power',
    html: `${meta(['Given a scenario', 'Objective 5.1'])}
${T([
  ['POST beeps', 'POST found a hardware fault: often RAM or video. The pattern’s meaning depends on the firmware maker (AMI, Phoenix…)', 'Look the pattern up in the motherboard manual; reseat RAM and the video card. Many boards show a POST code or debug LEDs instead'],
  ['Proprietary crash screens', 'Windows blue screen (BSOD) or macOS kernel panic: driver, RAM, overheating or disk faults', 'Note the stop code; check Event Viewer; test RAM (Windows Memory Diagnostic); update or roll back drivers'],
  ['Blank screen', 'Monitor off, wrong input, loose cable; RAM or graphics card not seated; no power to the board', 'Check the monitor and cable first; then reseat RAM and the video card; listen for POST beeps'],
  ['No power', 'Wall outlet, power strip or the PSU’s rear switch; failed PSU; front-panel button header loose', 'Try another outlet and cable; test the PSU with a PSU tester or multimeter; check the power-switch header'],
  ['Sluggish performance', 'CPU throttling from heat, too little RAM, a failing drive, malware', 'Check temperatures and Task Manager; clean dust; add RAM'],
  ['Overheating', 'Dust, failed fans, blocked vents, dried thermal paste', 'Clean with compressed air, replace fans, reapply thermal paste'],
  ['Burning smell', 'A failing PSU or burnt component', '<b>Unplug immediately</b>; find the scorched part; replace it'],
  ['Random shutdowns', 'Overheating, a failing or underpowered PSU, faulty RAM', 'Check temperatures and fans; test the PSU; test RAM'],
  ['Application crashes', 'Faulty RAM, overheating, corrupt files or drivers', 'Run a memory test; check temperatures; repair or reinstall the app'],
  ['Unusual noise', 'Fan bearings (whine, rattle), a hard drive (clicks, grinding), coil whine', 'Find the source; replace the fan; back up a noisy drive now'],
  ['Capacitor swelling', 'Bulging or leaking capacitor tops on the motherboard (or PSU)', 'Replace the motherboard (or PSU)'],
  ['Wrong system date and time', 'Dead CMOS battery', 'Replace the CR2032 coin cell, then reset the date, time and settings'],
])}
${check([
  ['A PC loses its clock settings and boots with BIOS defaults every morning. Fix?', 'Replace the CMOS battery.'],
  ['A PC smells of burning and the fan is loud. First step?', 'Turn it off and unplug it before anything else.'],
  ['Random restarts under load, fine at idle; temperatures are normal. Next suspect?', 'The power supply (underpowered or failing).'],
])}
${res([messer(1201, 'troubleshooting-hardware', 'Troubleshooting hardware')])}`,
  },
  {
    id: 'drives',
    title: '5.2 Drives and RAID',
    html: `${meta(['Given a scenario', 'Objective 5.2'])}
${T([
  ['LED status indicators', 'Drive activity lights; on servers and RAID enclosures an amber or red light marks a failed drive', 'Replace the marked drive; check the controller’s management tool'],
  ['Grinding noises', 'Failing motor bearings or the head touching the platter', '<b>Back up immediately</b> and replace the drive'],
  ['Clicking sounds', 'The read/write head failing (“click of death”)', 'Back up what you can now; replace the drive'],
  ['Bootable device not found', 'Wrong boot order, a USB stick left in, a loose cable, a damaged boot loader, a dead drive', 'Check boot order and remove USB drives; check the drive shows in UEFI; repair the boot loader; replace the drive'],
  ['Data loss or corruption', 'Failing drive, bad sectors, power loss during writes, malware', 'Restore from backup; run chkdsk; check S.M.A.R.T.'],
  ['RAID failure', 'One or more drives failed; controller failure', 'Replace failed drives and let the array rebuild; restore from backup if too many failed'],
  ['S.M.A.R.T. failure', 'The drive’s self-monitoring predicts it will fail soon', 'Back up and replace it now, before it dies'],
  ['Extended read/write times, low IOPS', 'A failing drive, a degraded or rebuilding array, a nearly full or heavily fragmented hard drive', 'Check S.M.A.R.T. and the array status; free space; defragment a hard drive (never needed on an SSD)'],
  ['Missing drives in the OS', 'A new drive not initialized or formatted, no drive letter, a loose cable, disabled in UEFI', 'Open Disk Management to initialize, partition and assign a letter; check cables and the UEFI'],
  ['Array missing', 'RAID controller failed or lost its configuration', 'Check the controller and its configuration; replace with a compatible controller'],
  ['Audible alarms', 'A RAID controller beeping because the array is degraded', 'Find and replace the failed drive'],
])}
${check([
  ['A new second drive doesn’t appear in File Explorer but is listed in the UEFI. What do you do?', 'Open Disk Management, initialize it, create a partition and give it a drive letter.'],
  ['A server beeps and one drive light is amber; the RAID 5 array still works. What’s happening?', 'The array is degraded by one failed drive. Replace that drive and let it rebuild (and check backups: another failure would lose the array).'],
  ['What does a S.M.A.R.T. warning mean?', 'The drive predicts its own failure: back up and replace it.'],
])}
${res([messer(1201, 'troubleshooting-storage-devices', 'Troubleshooting storage devices'), wiki('Self-Monitoring,_Analysis_and_Reporting_Technology', 'S.M.A.R.T.')])}`,
  },
  {
    id: 'display',
    title: '5.3 Video, projectors and displays',
    html: `${meta(['Given a scenario', 'Objective 5.3'])}
${T([
  ['No picture: incorrect input source', 'Monitor or projector set to the wrong input', 'Choose the right input (HDMI 1, DisplayPort…)'],
  ['Physical cabling issues', 'Loose, damaged or wrong cable; bent pins', 'Reseat or replace the cable; check pins'],
  ['Burnt-out bulb', 'Projector lamp at end of life (a few thousand hours)', 'Replace the lamp (let it cool; don’t touch the glass) and reset its timer'],
  ['Fuzzy image', 'Not at the native resolution; wrong scaling; projector focus', 'Set the native resolution; focus the projector'],
  ['Display burn-in', 'A static image left too long (OLED, plasma)', 'Prevent with screen savers and auto-off; often permanent'],
  ['Dead pixels', 'A pixel that’s always black (dead) or one colour (stuck)', 'Stuck pixels sometimes recover with pixel-exercising tools; dead ones mean replacement under warranty'],
  ['Flashing screen', 'Loose cable, wrong refresh rate, a driver problem, a failing backlight or inverter', 'Reseat the cable; set the right refresh rate; update the driver'],
  ['Incorrect colour display', 'Bent or missing pins, a damaged cable, a wrong colour profile or settings', 'Replace the cable; reset the colour settings'],
  ['Audio issues', 'HDMI/DisplayPort carry sound: the wrong output device chosen', 'Pick the right playback device in Sound settings'],
  ['Dim image', 'Brightness or power saving; an ageing projector lamp; a failing backlight', 'Adjust brightness and power plan; replace lamp or backlight'],
  ['Intermittent projector shutdown', 'Overheating: clogged filter, blocked vents, failing fan', 'Clean or replace the filter, clear the vents, check the fan'],
  ['Sizing issues', 'Wrong resolution, scaling or overscan', 'Set the native resolution and correct scaling'],
  ['Distorted image', 'Wrong resolution or refresh rate, a damaged cable, a bad driver', 'Correct the settings; replace the cable; update the driver'],
])}
${check([
  ['A projector shuts off every 20 minutes during meetings. Likely cause?', 'Overheating: clean the air filter and make sure the vents aren’t blocked.'],
  ['A monitor shows a blurry picture with slightly fuzzy text. First fix?', 'Set the display to its native resolution.'],
  ['A TV connected by HDMI shows the picture but plays no sound. What do you check?', 'That the TV/HDMI device is selected as the playback device.'],
])}
${res([messer(1201, 'troubleshooting-display-issues', 'Troubleshooting display issues')])}`,
  },
  {
    id: 'mobile',
    title: '5.4 Mobile devices',
    html: `${meta(['Given a scenario', 'Objective 5.4'])}
${T([
  ['Poor battery health', 'Age and charge cycles; heat', 'Check battery health in settings; replace the battery'],
  ['Swollen battery', 'Damaged or aged lithium battery', 'Stop using and charging it; replace it; recycle as hazardous waste'],
  ['Broken screen', 'Physical damage', 'Replace the screen or digitizer assembly'],
  ['Improper charging', 'Faulty cable or charger, lint in the port, liquid detected, a failing battery', 'Try another cable and charger; clean the port gently; dry the device'],
  ['Poor or no connectivity', 'Airplane mode, Wi-Fi or Bluetooth off, out of range, antenna damage', 'Check the toggles; forget and rejoin the network; restart'],
  ['Liquid damage', 'Water or other liquid inside (the liquid-contact indicator changes colour)', 'Power off at once, don’t charge; dry it; repair or replace'],
  ['Overheating', 'Heavy apps, charging while gaming, direct sun, a thick case, a failing battery', 'Close apps, remove the case, let it cool; check the battery'],
  ['Digitizer issues', 'Unresponsive touch or ghost touches: a damaged digitizer, a bad screen protector, dirt', 'Clean the screen, remove the protector, restart; replace the digitizer'],
  ['Physically damaged ports', 'Bent or broken charging or audio ports', 'Repair the port or use wireless charging'],
  ['Malware', 'Apps from untrusted sources', 'Remove the app; scan; factory reset if needed (see Core 2)'],
  ['Cursor drift / touch calibration', 'The pointer or touches land in the wrong place', 'Recalibrate the touch screen; clean; update drivers'],
  ['Unable to install new applications', 'Storage full, OS too old, MDM restrictions', 'Free up space; update the OS; check the company policy'],
  ['Stylus does not work', 'Active stylus not charged or not paired; worn tip; a passive stylus on a screen that needs an active one', 'Charge and pair it; replace the tip'],
  ['Degraded performance', 'Low storage, too many background apps, old OS, worn battery throttling', 'Free storage, close apps, update, restart; replace the battery'],
])}
${check([
  ['A phone dropped in water. What do you do first?', 'Power it off and don’t charge it; dry it before trying it again.'],
  ['A tablet’s touches register a little to the left of the finger. Fix?', 'Recalibrate the touch screen (and clean it, remove the screen protector).'],
])}
${res([messer(1201, 'troubleshooting-mobile-devices', 'Troubleshooting mobile devices')])}`,
  },
  {
    id: 'network',
    title: '5.5 Network problems',
    html: `${meta(['Given a scenario', 'Objective 5.5'])}
${T([
  ['Intermittent wireless connectivity', 'Interference, distance, overlapping channels, weak signal', 'Use a Wi-Fi analyzer; change channel or band; move or add an access point'],
  ['Slow network speeds', 'Congestion, interference, a weak signal, a bad cable linking at a lower speed, a duplex mismatch', 'Check link speeds; replace cables; check for heavy users; set QoS'],
  ['Limited connectivity', 'An APIPA address (DHCP failed), wrong gateway or DNS', 'Run ipconfig; renew the lease; check the DHCP server, gateway and DNS'],
  ['Jitter', 'Delay that varies from packet to packet (congestion)', 'QoS to prioritize voice and video; reduce congestion; use wired connections'],
  ['Poor VoIP quality', 'Jitter, latency and packet loss', 'Enable QoS for voice traffic; check bandwidth; wire the phones'],
  ['Port flapping', 'A switch port going up and down over and over: a bad cable, connector or NIC', 'Replace the cable; test the NIC; check the switch logs'],
  ['High latency', 'Congestion, distance (satellite), too many hops', 'Run ping and tracert to see where delay starts; change connection type'],
  ['External interference', 'Microwaves, Bluetooth and cordless phones on 2.4 GHz; electrical noise on copper near motors and lights', 'Move to 5/6 GHz; reroute cable away from noise or use STP'],
  ['Authentication failures', 'A wrong Wi-Fi password, an expired account or certificate, a RADIUS problem, a wrong clock', 'Re-enter credentials; check the account, certificates and time'],
  ['Intermittent internet connectivity', 'The ISP, the modem or router, a loose cable', 'Restart modem and router; check their logs and cables; contact the ISP'],
])}
${tip('The commands you’ll use', '<p><code>ipconfig</code> (your address, mask, gateway, DNS) → <code>ping</code> the gateway, then an outside address (8.8.8.8), then a name (to test DNS) → <code>tracert</code> to see where it stops. They’re covered in Core 2’s command-line section.</p>')}
${check([
  ['Phone calls over VoIP sound choppy while large downloads run. What helps most?', 'QoS (quality of service) giving voice traffic priority.'],
  ['A switch log shows port 14 going up and down every few seconds. What is that called, and what’s the usual cause?', 'Port flapping, usually a bad cable or connector (or a failing NIC).'],
  ['Users can ping 8.8.8.8 but can’t open websites by name. What’s wrong?', 'DNS: name resolution is failing; check the DNS server settings.'],
])}
${res([messer(1201, 'troubleshooting-networks', 'Troubleshooting networks')])}`,
  },
  {
    id: 'printers',
    title: '5.6 Printers',
    html: `${meta(['Given a scenario', 'Objective 5.6'])}
${T([
  ['Lines down the printed pages', 'Laser: a scratched or dirty drum, a dirty fuser; inkjet: clogged nozzles', 'Replace the drum/toner cartridge; clean; run printhead cleaning'],
  ['Garbled print', 'The wrong driver or page description language (PCL vs PostScript)', 'Install the correct driver; restart the job'],
  ['Paper jams', 'Wrong paper type or weight, worn rollers, damp paper, debris', 'Use the right paper; replace rollers; clear debris'],
  ['Faded prints', 'Low toner or ink, economy/toner-save mode, low density setting', 'Replace the toner; check the settings'],
  ['Paper not feeding', 'Worn pickup rollers, wrong tray settings', 'Clean or replace the pickup roller; check the tray'],
  ['Multipage misfeed', 'Several sheets at once: a worn separation pad, damp or static paper', 'Replace the separation pad; fan the paper; store it dry'],
  ['Multiple prints pending in queue', 'A stuck job blocking the rest', 'Delete the stuck job'],
  ['Speckling on printed pages', 'Loose toner inside the printer, a leaking cartridge, a dirty drum', 'Clean inside (toner vacuum); replace the cartridge'],
  ['Double / echo (ghost) images', 'Laser: the drum isn’t being cleaned or discharged between rotations (cleaning blade, erase), or the fuser', 'Replace the drum/cartridge or the fuser'],
  ['Grinding noise', 'Worn or broken gears, a foreign object', 'Remove debris; replace the worn assembly'],
  ['Finishing issues: staple jams, hole punch', 'The finisher unit jammed, out of staples, punch waste bin full', 'Clear the stapler, refill, empty the punch bin'],
  ['Incorrect page orientation', 'Driver or application settings', 'Set portrait/landscape in the app and driver'],
  ['Tray not recognized', 'The tray not configured as an installed option in the driver, a sensor fault, not seated', 'Enable the tray in the driver’s device settings; reseat it'],
  ['Connectivity issues', 'The printer’s IP address changed, it’s off the network, the wrong port in the driver', 'Give it a reserved or static address; check its network; fix the port'],
  ['Frozen print queue', 'The Print Spooler service stuck', 'Restart the <b>Print Spooler</b> service (and clear stuck jobs)'],
])}
${warn('Toner on the page that rubs off', '<p>That’s the <b>fuser</b> not melting the toner. Easy marks on the exam.</p>')}
${check([
  ['The same faint image repeats lower down each page. Cause?', 'Ghosting: the drum isn’t being cleaned or discharged properly (or the fuser): replace the drum/cartridge.'],
  ['Nothing prints and the queue won’t clear. Fix?', 'Restart the Print Spooler service (services.msc) and delete the stuck jobs.'],
  ['The printer grabs several sheets at once. Which part?', 'The separation pad.'],
])}
${res([messer(1201, 'troubleshooting-printers', 'Troubleshooting printers')])}`,
  },
];

module.exports = {
  key: 'c1-trouble',
  title: 'Core 1 · 5 Hardware and network troubleshooting',
  subtitle: '28% of Core 1, the biggest domain: symptoms, likely causes and fixes for PCs, drives, displays, phones, networks and printers',
  intro: '<p>Objectives 5.1–5.6 of 220-1201. The matching deck is <b>A+ 7 · Core 1 Troubleshooting</b>.</p>',
  sections,
};
