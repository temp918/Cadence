// A+ Core 1 · 1.0 Mobile devices (13%): objectives 1.1–1.3.
'use strict';
const { table, key, warn, tip, check, steps, ul, meta, res } = require('../study/html');
const { messer, wiki } = require('./common');

const sections = [
  {
    id: 'laptop-parts',
    title: '1.1 Laptop hardware and replacing parts',
    html: `${meta(['Given a scenario', 'Objective 1.1'])}
<p>A laptop packs a whole PC into a few centimetres, so its parts are smaller, often soldered, and held in by delicate ribbon cables. The exam expects you to know which parts can be replaced and how to do it without breaking anything.</p>
${table(['Part', 'What to know'], [
  ['Battery', 'Lithium-ion or lithium-polymer. Usually internal now (screws, sometimes glue). A battery that <b>swells</b> (the trackpad or case bulges) is a fire risk: power off, don’t charge, puncture or press it, replace it and recycle it as hazardous waste.'],
  ['Keyboard and keys', 'Connects by a thin ribbon cable to a ZIF (zero insertion force) connector: flip up the latch, slide the cable out. Some keyboards come out from the top, others are riveted to the palm rest (replace the whole top case).'],
  ['RAM', '<b>SODIMM</b> modules (small outline DIMM), in one or two slots, often under a panel. Many thin laptops <b>solder</b> RAM to the motherboard: it can’t be upgraded. Match the DDR generation and speed.'],
  ['Storage', '2.5-inch SATA drives (HDD or SSD) or <b>M.2</b> SSDs (one screw). To upgrade, clone the old drive or reinstall, then move the data.'],
  ['Wireless card', 'Usually an M.2 card. Two or three thin <b>antenna cables</b> snap onto it (main and auxiliary).'],
  ['Wi-Fi antenna', 'The antenna wires run up into the <b>display lid</b>, around the screen, because that’s the highest, least blocked point. After a screen repair, a pinched or unplugged antenna lead is the usual reason Wi-Fi gets weak.'],
  ['Webcam and microphone', 'In the display bezel, on the same cable bundle that runs through the hinge. No picture or sound after a repair? Check that cable first, then the privacy switch, then the driver and app permissions.'],
  ['Privacy and security parts', '<b>Biometrics</b>: a fingerprint reader or an infrared face camera (Windows Hello). <b>Near-field scanner</b>: an NFC reader to tap a badge or card to log in. Plus physical webcam shutters and privacy filters.'],
])}
<h3>How to replace a part safely</h3>
${steps([
  'Back up the data if the part could affect it. Get the <b>service manual</b> for the exact model.',
  'Shut down, unplug the charger and disconnect the battery (inside, unplug its connector first).',
  'Wear an <b>ESD strap</b> and work on an anti-static mat.',
  'Keep track of screws: they differ in length, and a long screw in a short hole can pierce the motherboard. Use a magnetic mat or a labelled tray, and take photos as you go.',
  'Use plastic tools (spudgers, opening picks) to release clips. Lift ZIF latches before pulling ribbon cables. Never force anything.',
  'Use exact-match or manufacturer-approved replacement parts, then reassemble and test before handing it back.',
])}
${check([
  ['After a screen replacement, Wi-Fi is weak but works. What’s the likely cause?', 'An antenna lead was pinched or not reconnected: the Wi-Fi antennas run around the display.'],
  ['A laptop’s trackpad is being pushed up from underneath. What do you do?', 'Stop using and charging it: the battery is swelling. Power it off, replace the battery, and recycle the old one properly. Never puncture it.'],
  ['A user wants more RAM in an ultra-thin laptop with no RAM slots. What do you tell them?', 'The RAM is soldered to the motherboard, so it can’t be upgraded; they need a model with more RAM.'],
])}
${res([messer(1201, 'laptop-hardware', 'Laptop hardware')])}`,
  },
  {
    id: 'connections',
    title: '1.2 Accessories and connection options',
    html: `${meta(['Compare and contrast', 'Objective 1.2'])}
${table(['Connection', 'What it is', 'Typical use'], [
  ['USB-C', 'Small reversible connector. Depending on the device it carries USB data, <b>power</b> (USB Power Delivery, up to 240 W), <b>video</b> (DisplayPort alt mode) and Thunderbolt.', 'Charging laptops and phones, docks, external drives, monitors'],
  ['microUSB / miniUSB', 'Older, one-way-up USB connectors. Mini is older and bigger; micro was the Android standard before USB-C.', 'Older phones, cameras, accessories'],
  ['Lightning', 'Apple’s reversible 8-pin connector. iPhones moved to USB-C from the iPhone 15 (2023).', 'Older iPhones, iPads, AirPods'],
  ['Bluetooth', 'Short-range radio (about 10 m for most devices) in the 2.4 GHz band. Devices must be <b>paired</b> once.', 'Headsets, speakers, keyboards, mice, car kits'],
  ['NFC', 'Near-field communication: a few centimetres at most, so you have to tap.', 'Tap to pay, badge entry, pairing by tapping'],
  ['Tethering / hotspot', 'Sharing a phone’s cellular data: by USB cable, Bluetooth, or as a Wi-Fi <b>hotspot</b> others join.', 'Getting a laptop online away from Wi-Fi'],
])}
<h3>Accessories</h3>
${ul([
  '<b>Stylus</b>: passive (just a soft tip, works on any touch screen) or active (has electronics and talks to a digitizer: pressure, palm rejection, buttons).',
  '<b>Headsets, speakers, webcams</b>: by USB, Bluetooth or the audio jack.',
  '<b>Trackpad, drawing pad, track point</b>: a drawing pad (graphics tablet) senses a stylus; a track point (pointing stick) is the small rubber nub in some laptop keyboards.',
])}
<h3>Docks and port replicators</h3>
<p>Both give a laptop many ports through one connection. A <b>docking station</b> is the fuller version: it usually adds power, several displays, Ethernet, USB and audio, often over USB-C or Thunderbolt (older ones used a proprietary connector underneath). A <b>port replicator</b> is simpler: it just copies the laptop’s ports to a convenient place.</p>
${tip('KVM switch', '<p>A different box with a similar idea: one keyboard, video and mouse shared between several computers, switching between them.</p>')}
${check([
  ['Which wireless connection would a user tap to make a payment?', 'NFC (near-field communication), which works over a few centimetres.'],
  ['What’s the difference between tethering and a hotspot?', 'Both share the phone’s cellular data. Tethering usually means sharing with one device over USB or Bluetooth; a hotspot turns the phone into a small Wi-Fi access point that several devices can join.'],
  ['What can one USB-C cable carry to a laptop from a good dock?', 'Power, display (DisplayPort alt mode or Thunderbolt), USB data and network, all at once, if the laptop and cable support it.'],
])}
${res([messer(1201, 'connecting-mobile-devices', 'Connecting mobile devices'), messer(1201, 'mobile-device-accessories', 'Mobile device accessories'), wiki('USB-C', 'USB-C')])}`,
  },
  {
    id: 'mobile-networks',
    title: '1.3 Mobile networks, Bluetooth, location and MDM',
    html: `${meta(['Given a scenario', 'Objective 1.3'])}
<h3>Cellular and Wi-Fi</h3>
${ul([
  '<b>Cellular data</b> can be turned on and off per phone, and per app. 3G is retired in the US; phones use 4G (LTE) and 5G. 5G’s fastest form (millimetre wave) has very short range.',
  'A <b>SIM</b> card identifies the subscriber to the carrier; an <b>eSIM</b> is the same thing built into the phone and downloaded from the carrier, so no card is needed and one phone can hold several.',
  'A <b>hotspot</b> shares cellular data over Wi-Fi; carriers may limit or charge for it.',
  'Watch <b>data caps</b>: set big syncs, backups and updates to Wi-Fi only.',
])}
<h3>Pairing a Bluetooth device</h3>
${steps(['Turn Bluetooth on on both devices.', 'Put the accessory in pairing (discoverable) mode.', 'On the phone or PC, find the device in the list.', 'Enter or confirm the PIN or code if asked (often shown on both screens).', 'Test it: play a sound, type a few keys.'])}
<h3>Location services</h3>
<p><b>GPS</b> uses satellites: accurate outdoors, slow to start, poor indoors. <b>Cellular location</b> estimates from the cell towers in range (and Wi-Fi networks nearby): rougher but works indoors and fast. Phones combine them. Location access is a per-app permission.</p>
<h3>Mobile device management (MDM)</h3>
<p>An organization enrols phones and tablets in an MDM service, which then:</p>
${ul([
  'pushes <b>configurations</b>: Wi-Fi, VPN and email settings, certificates, restrictions (no camera, no app installs from outside the store);',
  'enforces <b>policy</b>: a passcode, encryption, OS version, screen lock time; can lock or <b>remote wipe</b> a lost device;',
  'installs <b>corporate applications</b> and can remove them.',
])}
<p>A <b>corporate</b> device belongs to the company, which can control all of it. With <b>BYOD</b> (bring your own device), the employee owns it, so MDM usually manages only a work profile or container: company apps and data can be wiped without touching personal photos.</p>
<h3>Syncing and app support</h3>
<p>Mail, contacts and calendar sync with an account (Microsoft 365/Exchange, Google, iCloud). Business apps and cloud storage (OneDrive, Google Drive, iCloud Drive) sign in with the user’s account. When something doesn’t sync: check the account sign-in and password, the sync setting for that data type, network access, storage space and the data-cap setting.</p>
${check([
  ['A user’s phone uses a lot of cellular data each night. What setting do you check?', 'Sync and backup settings: set photos, backups, app updates and cloud sync to happen on Wi-Fi only.'],
  ['With BYOD, how can a company remove its data from a leaving employee’s phone without deleting their photos?', 'By managing only a work profile or container with MDM and wiping just that (a selective or enterprise wipe).'],
  ['Why does a phone find its location fast indoors but GPS apps struggle?', 'GPS needs a clear view of satellites; indoors the phone relies on cell-tower and Wi-Fi location, which is quicker but less precise.'],
])}
${res([messer(1201, 'mobile-device-networks', 'Mobile device networks'), messer(1201, 'mobile-device-management', 'Mobile device management')])}`,
  },
];

module.exports = {
  key: 'c1-mobile',
  title: 'Core 1 · 1 Mobile devices',
  subtitle: '13% of Core 1: laptop parts, connections and accessories, mobile networks and MDM',
  intro: '<p>Objectives 1.1–1.3 of 220-1201. The matching deck is <b>A+ 3 · Core 1 Mobile devices</b>.</p>',
  sections,
};
