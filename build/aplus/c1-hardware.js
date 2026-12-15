// A+ Core 1 · 3.0 Hardware (25%): objectives 3.1–3.8.
'use strict';
const { table, key, warn, tip, check, steps, ul, meta, res, demo, fig } = require('../study/html');
const { messer, wiki, ms } = require('./common');
const D = require('./diagrams');

module.exports = (pics) => {
  const pic = (f, caption, cls) => fig('aplus', f, caption, pics[f].credit, cls);
  const sections = [
    {
      id: 'displays',
      title: '3.1 Displays',
      html: `${meta(['Compare and contrast', 'Objective 3.1'])}
<p>An <b>LCD</b> (liquid crystal display) doesn’t make light: a <b>backlight</b> shines through a layer of liquid crystals that twist to let more or less light through each red, green and blue subpixel. Modern backlights are LEDs; old ones were fluorescent tubes (CCFL), powered by an <b>inverter</b> that turned the laptop’s DC into high-voltage AC. A dead inverter or backlight leaves a very dim picture you can just see with a torch.</p>
${table(['Panel', 'How it differs', 'Best for'], [
  ['TN (twisted nematic)', 'Fastest and cheapest; colours shift and wash out when seen from an angle', 'Fast gaming on a budget'],
  ['IPS (in-plane switching)', 'Best colour accuracy and viewing angles', 'Photo and design work, most laptops and phones'],
  ['VA (vertical alignment)', 'Best contrast and deepest blacks of the LCDs; angles between TN and IPS', 'Films, dark rooms'],
  ['OLED (organic LED)', 'No backlight: each pixel makes its own light and can switch fully off, so blacks are perfect. Static images can <b>burn in</b>', 'Phones, premium laptops and TVs'],
  ['Mini-LED', 'Still an LCD, but with thousands of tiny LEDs behind it in many dimming zones: near-OLED contrast and very bright', 'HDR monitors and TVs'],
])}
${table(['Attribute', 'Means'], [
  ['Resolution', 'Pixels across × down: 1920×1080 (Full HD), 2560×1440 (QHD), 3840×2160 (4K UHD). Set it to the panel’s <b>native</b> resolution or the picture blurs.'],
  ['Refresh rate', 'Times per second the image is redrawn, in Hz: 60 Hz standard, 120–240 Hz smoother for games.'],
  ['Pixel density', 'Pixels per inch (PPI): the same resolution looks sharper on a smaller screen.'],
  ['Colour gamut', 'The range of colours it can show, compared with a standard such as sRGB or DCI-P3.'],
])}
<p>A <b>touch screen</b> has a <b>digitizer</b>, a transparent layer that turns touches into input. On some devices it’s a separate part that can be replaced (and calibrated) on its own.</p>
${check([
  ['Which panel type gives the best colour and viewing angles?', 'IPS.'],
  ['An old laptop’s screen is very dim but you can see the picture with a flashlight. What failed?', 'The backlight, or on an old CCFL screen, the inverter that powers it.'],
  ['What’s the risk of leaving a static image on an OLED?', 'Burn-in: a permanent ghost of the image.'],
])}
${res([messer(1201, 'display-types', 'Display types'), messer(1201, 'display-attributes', 'Display attributes')])}`,
    },
    {
      id: 'cables',
      title: '3.2 Cables and connectors',
      html: `${meta(['Summarize', 'Objective 3.2'])}
<h3>Copper network cable</h3>
${table(['Category', 'Speed', 'Distance'], [
  ['Cat 5', '100 Mbps', '100 m'],
  ['Cat 5e', '1 Gbps', '100 m'],
  ['Cat 6', '1 Gbps (10 Gbps up to 55 m)', '100 m'],
  ['Cat 6a', '10 Gbps', '100 m'],
  ['Cat 8', '25–40 Gbps', '30 m (data centres)'],
])}
${ul([
  '<b>UTP</b> (unshielded twisted pair) is normal office cable; the twists cancel interference. <b>STP</b> (shielded) adds foil or braid for electrically noisy places like factories, and must be grounded.',
  '<b>Plenum-rated</b> cable has a fire-resistant, low-smoke jacket and is required in plenum spaces (the air-handling space above ceilings and below floors), where burning PVC would spread toxic smoke through the building.',
  '<b>Direct burial</b> cable is waterproofed (often gel-filled) to go straight in the ground.',
  'The eight wires are crimped into an <b>RJ45</b> plug in the order of <b>T568A</b> or <b>T568B</b>:',
])}
${demo(D.t568, '<b>T568A and T568B</b>, with the plug’s clip facing away and pin 1 on the left. B is the more common in the US. Use the same on both ends.', true)}
<p><b>Coaxial</b> cable (RG-6, with a screw-on <b>F-type</b> connector) brings cable TV and cable internet.</p>
<h3>Fiber optic</h3>
<p>Fiber carries light through glass: immune to electrical interference, can’t be tapped easily, and goes much further than copper.</p>
${table(['', 'Single-mode (SMF)', 'Multimode (MMF)'], [['Core', 'Thin (about 9 µm): one path of light', 'Thicker (50 or 62.5 µm): many paths that spread out'], ['Light source', 'Laser', 'LED or cheaper laser'], ['Distance', 'Kilometres', 'Hundreds of metres'], ['Cost', 'More', 'Less']])}
${pic('fiber.jpg', '<b>Fiber connectors.</b> On the exam: <b>ST</b> (straight tip, a round bayonet you push and twist), <b>SC</b> (subscriber connector, square, push and click) and <b>LC</b> (Lucent connector, small, with a latch, often in duplex pairs). FC, FDDI and MT-RJ are older types.')}
<h3>Video</h3>
${table(['Connector', 'Signal', 'Notes'], [
  ['HDMI', 'Digital video and audio', 'TVs, monitors, consoles; also carries remote-control signals (CEC). HDMI 2.1 up to 48 Gbps'],
  ['DisplayPort', 'Digital video and audio', 'PC monitors; can daisy-chain several monitors from one port (MST). Mini DisplayPort is the small version'],
  ['DVI', 'DVI-D digital, DVI-A analog, DVI-I both', 'Older PCs and monitors; single or dual link (dual for high resolutions)'],
  ['VGA', 'Analog', 'Old 15-pin, three-row blue connector (DE-15); quality falls with cable length and resolution'],
  ['USB-C', 'Digital (DisplayPort alt mode or Thunderbolt)', 'One cable for video, data and power'],
])}
<div class="g-pair">${pic('hdmi.jpg', '<b>HDMI plugs</b>: standard (type A), mini (C) and micro (D). Type B was never used; E is for cars.')}${pic('dvi-types.jpg', '<b>DVI plugs.</b> DVI-D (digital) has only the pin grid and a flat blade; DVI-I and DVI-A add four pins around the blade for analog.')}</div>
<h3>Peripheral and drive cables</h3>
${table(['Cable', 'What to know'], [
  ['USB 2.0', '480 Mbps. Type-A, Type-B, mini, micro.'],
  ['USB 3.x', '5 Gbps (USB 3.0, now “USB 3.2 Gen 1”), 10 Gbps (Gen 2), 20 Gbps (Gen 2×2); Type-A ports are often blue. USB4 reaches 40–80 Gbps over USB-C.'],
  ['Thunderbolt', 'Intel’s fast interface for docks, displays and drives: versions 1 and 2 used the Mini DisplayPort connector; 3 and later use USB-C (40 Gbps; Thunderbolt 5 up to 80 Gbps).'],
  ['Serial', 'RS-232 on a DB9 connector: old, but still used for console ports on network gear.'],
  ['SATA', 'Internal drive cable: a thin 7-pin data cable (SATA III: 6 Gbps) plus a 15-pin power plug from the PSU.'],
  ['eSATA', 'External SATA: same speed, sturdier connector, carries no power.'],
  ['Molex', 'Old 4-pin drive power plug (12 V and 5 V); now mostly fans and adapters.'],
])}
${pic('atx-psu.jpg', '<b>A SATA power plug</b> (black, flat, 15 pins) beside an old <b>Molex</b> plug (white, 4 round pins), both from a power supply.')}
<p>Other connectors to recognise: <b>RJ11</b> (smaller, phone lines and DSL), <b>punchdown blocks</b>, <b>microUSB</b>, <b>miniUSB</b>, <b>USB-C</b>, <b>Lightning</b>, <b>DB9</b>. <b>Adapters</b> convert between them (USB-C to HDMI, DVI to VGA with an active converter, and so on).</p>
${check([
  ['Which copper cable category is the cheapest that runs 10 Gbps for the full 100 m?', 'Cat 6a.'],
  ['Cable is being run through the air-handling space above a drop ceiling. What kind must it be?', 'Plenum-rated.'],
  ['Which fiber type would connect two buildings 20 km apart?', 'Single-mode.'],
  ['Which video connector carries only analog?', 'VGA (and DVI-A).'],
  ['What’s the only difference between T568A and T568B?', 'The green and orange pairs swap places (pins 1–2 and 3–6).'],
])}
${res([messer(1201, 'network-cables', 'Network cables'), messer(1201, 'optical-fiber', 'Optical fiber'), messer(1201, 'video-cables', 'Video cables'), messer(1201, '568a-and-568b-colors', '568A and 568B colors'), messer(1201, 'copper-connectors', 'Copper connectors'), messer(1201, 'fiber-connectors', 'Fiber connectors'), wiki('ANSI/TIA-568', 'ANSI/TIA-568')])}`,
    },
    {
      id: 'ram',
      title: '3.3 RAM',
      html: `${meta(['Compare and contrast', 'Objective 3.3'])}
<p>RAM holds the programs and data the CPU is working on right now; it’s fast but forgets everything when the power goes. More RAM means more open at once without slowing down.</p>
${pic('dimm-sodimm.jpg', '<b>SODIMM above, DIMM below.</b> The small outline DIMM is for laptops and small PCs; the full-length DIMM for desktops and servers. (These are older modules; DDR4 and DDR5 look much the same.)')}
${table(['Generation', 'DIMM pins', 'SODIMM pins', 'Voltage'], [['DDR3', '240', '204', '1.5 V (1.35 V for DDR3L)'], ['DDR4', '288', '260', '1.2 V'], ['DDR5', '288', '262', '1.1 V']])}
<p>Each generation’s module has its key notch in a different place, so it <b>won’t fit</b> another generation’s slot: the motherboard decides which DDR you can use. DDR5 also carries its own power controller on the module.</p>
${ul([
  '<b>ECC</b> (error-correcting code) RAM has extra bits that detect and fix single-bit errors: used in servers and workstations, and needs a CPU and motherboard that support it. Non-ECC is normal desktop memory.',
  '<b>Speed and timings</b>: transfer rate (DDR5-5600 means 5,600 million transfers a second) and latency such as <b>CAS</b> (column address strobe) latency, CL: lower is faster. Mixed modules run at the slowest one’s speed.',
])}
<h3>Channels</h3>
<p>The memory controller has several <b>channels</b> it can use at once, like extra lanes on a road. With matched modules in the right slots, a dual-channel board reads two modules at once. Two 8 GB modules usually beat one 16 GB module. The manual (and the slot colours) tell you which slots pair up.</p>
${pic('dual-channel.jpg', '<b>Colour-coded memory slots.</b> Fill the slots of one colour first with a matched pair to run in dual channel.')}
${check([
  ['Will a DDR4 module fit a DDR5 slot?', 'No: the notches are in different places, and they’re electrically different.'],
  ['A user adds one module and the system is slower than expected for its size. Why?', 'It’s running in single channel. Matched pairs in the right slots enable dual channel.'],
  ['Why do servers use ECC RAM?', 'It detects and corrects memory errors, avoiding crashes and silent data corruption.'],
])}
${res([messer(1201, 'an-overview-of-memory', 'An overview of memory'), messer(1201, 'memory-technologies', 'Memory technologies')])}`,
    },
    {
      id: 'storage',
      title: '3.4 Storage and RAID',
      html: `${meta(['Compare and contrast', 'Objective 3.4'])}
${demo(D.hddSsd, '<b>Why SSDs are so much faster</b>: a hard drive has to spin its platters and swing its head to the right spot for every read; an SSD reaches any cell electronically.')}
${table(['Drive', 'What to know'], [
  ['HDD', 'Magnetic platters spinning at <b>5,400 or 7,200 rpm</b> (desktops and laptops) or <b>10,000–15,000 rpm</b> (servers): faster spin, faster access. <b>3.5-inch</b> for desktops, <b>2.5-inch</b> for laptops. Cheap per terabyte; fragile; noisy when failing.'],
  ['SATA SSD', 'Flash memory with the SATA interface, about 550 MB/s at most: a big upgrade from a hard drive. 2.5-inch, M.2 or mSATA.'],
  ['NVMe SSD', 'Flash memory talking straight to the CPU over <b>PCIe</b> with the NVMe protocol: several GB/s. Usually M.2, sometimes a PCIe card.'],
  ['SAS', 'Serial Attached SCSI: server drives and controllers. A SAS controller can also run SATA drives, but not the other way round.'],
])}
<div class="g-pair">${pic('m2-msata.jpg', '<b>mSATA</b> (left) and <b>M.2</b> (right) SSDs. mSATA is the older small form; M.2 replaced it.')}${pic('m2-slot.jpg', '<b>An M.2 slot</b> on a motherboard, with the standoff that its single screw goes into.')}</div>
<p>M.2 is just a <b>form factor</b> (the card shape and slot): an M.2 SSD can be SATA or NVMe, and the slot must support the kind you buy. Sizes are named by width and length in mm: 2280 is 22 mm × 80 mm.</p>
<h3>RAID</h3>
<p>RAID (redundant array of independent disks) combines drives for speed, for safety against a drive failing, or both. Watch what happens when a disk dies:</p>
${demo(D.raid, '<b>RAID levels.</b> Data blocks are written across the disks; then a disk fails. Parity is extra data computed from the others, from which a lost disk can be rebuilt.')}
${table(['Level', 'How', 'Minimum disks', 'Usable space', 'Survives'], [
  ['RAID 0', 'Striping: data split across disks', '2', 'All of it', '<b>No</b> failure: one disk dies, everything is lost'],
  ['RAID 1', 'Mirroring: identical copies', '2', 'Half', 'One disk failing'],
  ['RAID 5', 'Striping with parity spread over all disks', '3', 'All but one disk', 'One disk failing'],
  ['RAID 6', 'Striping with double parity', '4', 'All but two disks', 'Two disks failing'],
  ['RAID 10 (1+0)', 'Mirrored pairs, striped together', '4', 'Half', 'One disk per mirrored pair'],
])}
${warn('RAID is not a backup', '<p>RAID keeps a system running when a drive fails. It doesn’t protect against deleting a file, ransomware or a fire: those reach every disk in the array at once. You still need backups.</p>')}
<h3>Removable storage</h3>
<p><b>Flash drives</b>, <b>memory cards</b> (SD, microSD; SDHC up to 32 GB, SDXC beyond) and <b>optical</b> discs (CD about 700 MB, DVD 4.7 GB or 8.5 GB dual-layer, Blu-ray 25 GB per layer).</p>
${check([
  ['Four 2 TB drives in RAID 5: how much usable space?', '6 TB (all but one drive’s worth).'],
  ['Which RAID level is fastest but has no fault tolerance?', 'RAID 0.'],
  ['A user buys an M.2 NVMe SSD but the laptop doesn’t see it. What might be wrong?', 'The M.2 slot may support SATA only, not NVMe (PCIe). Check the manual.'],
  ['Which needs at least four disks and survives any two failing?', 'RAID 6.'],
])}
${res([messer(1201, 'storage-devices', 'Storage devices'), messer(1201, 'raid', 'RAID'), messer(1201, 'storage-cables', 'Storage cables'), wiki('Standard_RAID_levels', 'Standard RAID levels'), wiki('M.2', 'M.2')])}`,
    },
    {
      id: 'motherboard',
      title: '3.5 Motherboards, CPUs, firmware and add-on cards',
      html: `${meta(['Given a scenario', 'Objective 3.5'])}
${pic('motherboard.png', '<b>A labelled motherboard.</b> It’s an older board (it still has IDE and floppy connectors, which modern boards have replaced with SATA and M.2), but the layout is the same: CPU socket, memory slots, expansion slots, power and drive connectors, the CMOS battery and the rear I/O.', 'wide')}
<h3>Form factors</h3>
${table(['Form factor', 'Size', 'Expansion slots'], [['ATX', '305 × 244 mm', 'Up to 7'], ['microATX', '244 × 244 mm', 'Up to 4'], ['ITX (mini-ITX)', '170 × 170 mm', '1']])}
<p>A smaller board fits a bigger case (the screw holes line up), not the other way round.</p>
<h3>Connectors on the board</h3>
${ul([
  '<b>PCIe</b> (PCI Express) slots: x1, x4, x8 and x16 lanes; graphics cards use x16. Each generation doubles the speed per lane (PCIe 4.0 about 2 GB/s per lane, 5.0 about 4 GB/s). Old <b>PCI</b> slots are parallel and obsolete.',
  '<b>Power</b>: the 24-pin (20+4) ATX connector, a 4- or 8-pin CPU (EPS12V) connector near the socket.',
  '<b>SATA</b> and <b>M.2</b> for drives; <b>eSATA</b> on some older boards.',
  '<b>Headers</b>: pins for the case’s front-panel buttons and lights, front USB, audio, fans.',
])}
<h3>The CPU</h3>
${ul([
  '<b>Sockets</b> must match the CPU: Intel uses LGA sockets (pins in the socket, such as LGA 1700 and LGA 1851); AMD used PGA (pins on the CPU, AM4) and moved to LGA with AM5. The chipset and BIOS version must support the CPU too.',
  '<b>Architecture</b>: <b>x86</b> (32-bit) and <b>x64</b> (x86-64, 64-bit) from Intel and AMD; <b>ARM</b> (advanced RISC machine): simpler instructions, very power-efficient: phones, tablets, Apple’s M-series Macs, Snapdragon laptops.',
  '<b>Cores</b>: several independent processors in one chip; hyperthreading/SMT lets each core run two threads; some CPUs mix performance and efficiency cores. <b>Multisocket</b> boards (servers) hold two or more CPUs.',
])}
<h3>BIOS/UEFI settings</h3>
<p>The firmware starts the computer: it tests the hardware (<b>POST</b>), then hands over to the boot loader. <b>UEFI</b> is the modern replacement for the BIOS: graphical, mouse-driven, supports big GPT drives and Secure Boot. Settings are kept in flash memory; the <b>CMOS battery</b> (a CR2032 coin cell) keeps the clock running when unplugged.</p>
${table(['Setting', 'What it’s for'], [
  ['Boot options', 'The order of devices to boot from: drive, USB, network (PXE).'],
  ['USB permissions', 'Turn USB ports off, or allow only keyboards and mice, for security.'],
  ['TPM', 'Trusted Platform Module: a security chip (or firmware TPM) that stores encryption keys and checks the boot hasn’t been tampered with. BitLocker uses it; Windows 11 requires TPM 2.0.'],
  ['Secure Boot', 'Only boot loaders signed by trusted keys may run, which stops boot-sector malware and rootkits.'],
  ['Passwords', 'A <b>BIOS/supervisor</b> password protects the settings; a <b>boot (user)</b> password is needed before anything boots.'],
  ['Virtualization support', 'Intel VT-x or AMD-V: must be on for virtual machines and some Windows security features.'],
  ['Temperature monitoring', 'CPU and system temperatures, fan speeds and alarms.'],
])}
<p>An <b>HSM</b> (hardware security module) is a separate, tamper-resistant device (a card or network box) that stores and uses keys for many systems, such as a company’s certificate authority.</p>
<h3>Cooling</h3>
${ul([
  '<b>Heat sink</b>: metal fins that draw heat away from the CPU; a <b>fan</b> blows air through them.',
  '<b>Thermal paste or pads</b> fill the tiny air gaps between the CPU and heat sink. Whenever a heat sink comes off, clean off the old paste (isopropyl alcohol) and apply new.',
  '<b>Fans</b>: case fans usually pull cool air in at the front and push hot air out at the back and top. Consider size, speed, noise and direction.',
  '<b>Liquid cooling</b>: a pump moves coolant from a block on the CPU to a radiator with fans.',
])}
<h3>Expansion cards</h3>
<p><b>Video card</b> (GPU, with its own VRAM), <b>sound card</b>, <b>capture card</b> (records video from a camera or console), <b>network card</b>. Install: power off, ESD strap, seat it fully in the right slot, screw the bracket, connect its power, install the driver.</p>
${check([
  ['Which setting must be enabled before installing a hypervisor?', 'Virtualization support (Intel VT-x or AMD-V) in the UEFI/BIOS.'],
  ['The PC loses its date and time every time it’s unplugged. What do you replace?', 'The CMOS battery (CR2032).'],
  ['Which UEFI feature stops an unsigned boot loader from running?', 'Secure Boot.'],
  ['You reseated a CPU cooler and the CPU now overheats. What was likely skipped?', 'Cleaning off the old thermal paste and applying fresh paste.'],
  ['What processor architecture do most phones use?', 'ARM.'],
])}
${res([messer(1201, 'motherboard-form-factors', 'Motherboard form factors'), messer(1201, 'motherboard-expansion-slots', 'Motherboard expansion slots'), messer(1201, 'motherboard-compatibility', 'Motherboard compatibility'), messer(1201, 'bios-settings', 'BIOS settings'), messer(1201, 'hsm-and-tpm', 'HSM and TPM'), messer(1201, 'cooling', 'Cooling'), messer(1201, 'expansion-cards', 'Expansion cards'), ms('windows/security/hardware-security/tpm/trusted-platform-module-overview', 'Trusted Platform Module overview')])}`,
    },
    {
      id: 'power',
      title: '3.6 Power supplies',
      html: `${meta(['Given a scenario', 'Objective 3.6'])}
<p>The PSU turns wall AC into the low DC voltages the parts need.</p>
${ul([
  '<b>Input</b>: 110–120 V AC (North America, Japan) or 220–240 V AC (most of the rest of the world). Most PSUs switch automatically; an old one with a red switch set to the wrong voltage won’t work (115 V on 230 V mains can destroy it).',
  '<b>Output</b>: <b>12 V</b> for the hungry parts (CPU, graphics card, fans, drive motors), <b>5 V</b> and <b>3.3 V</b> for logic, USB and drives.',
  '<b>Connectors</b>: the 20+4-pin motherboard connector, 4+4-pin CPU, 6+2-pin PCIe for graphics cards (and the newer 16-pin 12V-2×6), SATA power, Molex.',
  '<b>Wattage</b>: add up the parts and leave headroom; the graphics card and CPU use the most. Too small a PSU causes random shutdowns under load.',
  '<b>Efficiency</b>: the 80 Plus ratings (Bronze, Silver, Gold, Platinum, Titanium) mean at least 80% of the power drawn reaches the parts (Gold and above, about 90%); the rest becomes heat.',
  '<b>Modular</b> PSUs have detachable cables: use only the ones you need, for tidier airflow.',
  '<b>Redundant</b> PSUs (servers): two hot-swappable units, each able to run the system, so one can fail or be replaced without shutting down.',
])}
${warn('Never open a power supply', '<p>Its capacitors can hold a dangerous charge long after it’s unplugged. A faulty PSU is replaced, not repaired.</p>')}
${check([
  ['A gaming PC shuts off when a game starts but is fine on the desktop. First suspect?', 'An underpowered or failing PSU (or overheating); check the wattage against the graphics card’s needs.'],
  ['Which voltage feeds the CPU and graphics card?', '12 V.'],
  ['What advantage do redundant power supplies give a server?', 'If one fails it keeps running on the other, and the failed one can be swapped while it runs.'],
])}
${res([messer(1201, 'computer-power', 'Computer power'), wiki('80_Plus', '80 Plus')])}`,
    },
    {
      id: 'printers-setup',
      title: '3.7 Setting up printers and multifunction devices',
      html: `${meta(['Given a scenario', 'Objective 3.7'])}
${steps([
  '<b>Unbox properly</b>: remove all the packing tape and foam inside, and the toner seal; let a printer brought in from the cold reach room temperature. Choose the place: ventilation, power, network, not in direct sun or heat, near its users, on a surface that takes its weight.',
  '<b>Driver</b>: the right one for the OS and its 32- or 64-bit version. The <b>page description language</b> is chosen by the driver: <b>PCL</b> (HP’s Printer Command Language: fast, common, device-dependent) or <b>PostScript</b> (Adobe’s: device-independent, best for graphics and publishing, same output on any PostScript printer).',
  '<b>Firmware</b>: update it for fixes and security.',
  '<b>Connect</b>: USB, Ethernet or wireless (Wi-Fi, Wi-Fi Direct, Bluetooth).',
  '<b>Share</b>: from a PC (a printer share), or better, through a <b>print server</b> that holds the queue and drivers for everyone.',
  '<b>Configure</b>: duplex (both sides), orientation, trays and paper types, quality.',
])}
<h3>Security</h3>
${ul([
  '<b>User authentication</b> and <b>badging</b>: log in with a PIN or tap a badge at the device.',
  '<b>Secured prints</b>: jobs wait at the printer until the user authenticates, so confidential pages don’t sit in the tray.',
  '<b>Audit logs</b>: who printed, scanned or copied what, and when.',
])}
<h3>Scanning</h3>
<p>A multifunction device scans with a <b>flatbed</b> (one page or a book) or an <b>ADF</b> (automatic document feeder) for a stack, and sends the result to <b>email</b> (needs SMTP settings), an <b>SMB</b> shared folder (needs the path and an account with write permission) or a <b>cloud</b> service.</p>
${check([
  ['Confidential HR pages keep being picked up by the wrong person. What printer feature helps?', 'Secured (held) printing: the job prints only when the owner authenticates at the device.'],
  ['Scan-to-folder fails with access denied. What do you check?', 'The SMB share path and that the account the device uses has write permission to it.'],
  ['Which page description language gives identical graphics output across different printers?', 'PostScript.'],
])}
${res([messer(1201, 'multifunction-devices', 'Multifunction devices')])}`,
    },
    {
      id: 'printers',
      title: '3.8 Printer types and maintenance',
      html: `${meta(['Given a scenario', 'Objective 3.8'])}
<h3>Laser printers</h3>
${demo(D.laser, '<b>The laser imaging process.</b> Seven steps in order: <b>processing, charging, exposing, developing, transferring, fusing, cleaning</b>. Mnemonic: “Please Check Every Document Then Fax Copies”.')}
<p>Maintenance: replace the <b>toner</b> cartridge (on many printers it includes the drum); apply the <b>maintenance kit</b> at the page count the printer asks for (a new fuser, transfer roller, pickup rollers and separation pads), then <b>reset the page counter</b>; run <b>calibration</b>; <b>clean</b> with a toner-rated vacuum (toner is fine enough to pass through ordinary vacuum filters) and isopropyl alcohol. Let the fuser cool before touching it.</p>
<h3>Inkjet printers</h3>
<p>Spray tiny drops of ink from a <b>printhead</b> (built into the cartridge, or fixed in the printer) moving back and forth on a carriage, while <b>rollers</b> and the <b>feeder</b> move the paper. Maintenance: run the <b>printhead cleaning</b> utility for streaks and missing colours, replace cartridges, <b>calibrate</b> (align the heads), clear jams.</p>
<h3>Thermal printers</h3>
<p>Receipts and labels. A <b>direct thermal</b> printer heats special heat-sensitive <b>thermal paper</b> that darkens; (thermal-transfer printers melt a ribbon instead). The <b>feed assembly</b> moves the paper past the <b>heating element</b>. Maintenance: replace paper, clean the heating element (isopropyl alcohol), remove debris.</p>
<h3>Impact printers</h3>
<p>Dot-matrix printers strike an inked <b>ribbon</b> with pins, which makes them the only kind that prints <b>multipart</b> (carbon-copy) forms; they often use tractor-fed paper. Maintenance: replace the ribbon, printhead and paper.</p>
${check([
  ['Name the seven laser printing steps in order.', 'Processing, charging, exposing, developing, transferring, fusing, cleaning.'],
  ['Toner smudges and rubs off the page. Which part is failing?', 'The fuser (it isn’t melting the toner into the paper).'],
  ['Which printer type is needed for carbon-copy invoices?', 'An impact (dot-matrix) printer.'],
  ['After installing a maintenance kit, what must you do?', 'Reset the printer’s maintenance page counter.'],
  ['Why not use a household vacuum on toner?', 'Toner particles are fine enough to pass through its filter (and can be ignited by its motor); use a toner-rated vacuum.'],
])}
${res([messer(1201, 'laser-printer-maintenance', 'Laser printer maintenance'), messer(1201, 'inkjet-printers', 'Inkjet printers'), messer(1201, 'thermal-printers', 'Thermal printers'), messer(1201, 'impact-printers', 'Impact printers'), ['Read', 'How laser printers work', 'HowStuffWorks', 'https://computer.howstuffworks.com/laser-printer.htm', '']])}`,
    },
  ];
  return {
    key: 'c1-hardware',
    title: 'Core 1 · 3 Hardware',
    subtitle: '25% of Core 1: displays, cables, RAM, storage and RAID, motherboards and CPUs, power, printers',
    intro: '<p>Objectives 3.1–3.8 of 220-1201. The matching deck is <b>A+ 5 · Core 1 Hardware</b>.</p>',
    sections,
  };
};
