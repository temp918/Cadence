// A+ reading 0: the syllabus map. Every domain of both exams cut down to its bare components, with
// where to go deeper on each (a free video, an article, and a reference where one is the real source).
'use strict';
const { meta, res, ul, key, table } = require('../study/html');
const { messer, cf, ms, wiki, rfc, nist } = require('./common');

const map = (items) => `<ol class="g-map">${items.map(([head, body]) => `<li><b>${head}</b>: ${body}</li>`).join('')}</ol>`;

const sections = [
  {
    id: 'how',
    title: 'How to read this map',
    html: `<p>CompTIA A+ is two exams: <b>Core 1 (220-1201)</b> is hardware, networking, mobile devices, virtualization and fixing hardware; <b>Core 2 (220-1202)</b> is operating systems, security, fixing software and how a technician works. Each exam is split into numbered domains, weighted by how many questions they get. This map lists every domain, cut down to the few ideas everything else hangs on, and where to go deeper on each.</p>
${table(['Core 1 (220-1201)', 'Weight', 'Core 2 (220-1202)', 'Weight'], [
  ['1.0 Mobile devices', '13%', '1.0 Operating systems', '28%'],
  ['2.0 Networking', '23%', '2.0 Security', '28%'],
  ['3.0 Hardware', '25%', '3.0 Software troubleshooting', '23%'],
  ['4.0 Virtualization and cloud computing', '11%', '4.0 Operational procedures', '21%'],
  ['5.0 Hardware and network troubleshooting', '28%', '', ''],
])}
<p>Each domain below has its own reading in this folder, with the full explanations, diagrams and self-checks, and its own flashcard deck. A good order: read a domain, watch the matching videos, then drill its deck in Learn until it’s mastered.</p>
${key('The three resources used throughout', ul([
  '<b>Professor Messer’s free course</b>: a short video for every exam topic, made for these exact exams (220-1201 and 220-1202). The single most useful free resource for A+.',
  '<b>The official exam objectives</b> from CompTIA: the list of everything that can be asked. If it isn’t in the objectives, it isn’t on the exam.',
  '<b>Reference sources</b>: Cloudflare’s Learning Center and Microsoft Learn explain networking and Windows clearly; the RFCs and NIST papers listed are where the rules actually come from (skim them, don’t study them).',
]))}`,
  },
  {
    id: 'c1-mobile',
    title: 'Core 1 · 1.0 Mobile devices (13%)',
    html: `${meta(['Core 1', '13% of the exam', '3 objectives'])}
${map([
  ['Laptop parts', 'battery, keyboard, RAM (SODIMM), drive (2.5″ or M.2), Wi-Fi card and antenna, webcam, microphone, biometrics (fingerprint, face) and NFC readers. Know what can be swapped and the safe way to do it.'],
  ['Connecting things', 'USB-C (also Thunderbolt, power and video), Lightning (older iPhones), microUSB/miniUSB, Bluetooth (pair with a PIN), NFC (a few cm, tap to pay), tethering and hotspots; docking stations and port replicators.'],
  ['Phone networks and apps', 'cellular data (4G/5G), SIM and eSIM, Wi-Fi, location (GPS vs cell towers), syncing mail, contacts and calendar; data caps.'],
  ['Managing company phones', 'MDM pushes settings and apps and enforces policy; BYOD (your phone) vs corporate-owned.'],
])}
${res([
  messer(1201, 'laptop-hardware', 'Laptop hardware'),
  messer(1201, 'connecting-mobile-devices', 'Connecting mobile devices'),
  messer(1201, 'mobile-device-networks', 'Mobile device networks'),
  messer(1201, 'mobile-device-management', 'Mobile device management'),
  wiki('USB-C', 'USB-C', 'What the one connector can carry, and why two USB-C cables can behave differently.'),
])}`,
  },
  {
    id: 'c1-network',
    title: 'Core 1 · 2.0 Networking (23%)',
    html: `${meta(['Core 1', '23% of the exam', '8 objectives'])}
${map([
  ['Ports and protocols', 'every service listens on a numbered port: FTP 20/21, SSH 22, Telnet 23, SMTP 25, DNS 53, DHCP 67/68, HTTP 80, POP3 110, NetBIOS 137–139, IMAP 143, LDAP 389, HTTPS 443, SMB 445, RDP 3389. TCP is a checked conversation; UDP just sends.'],
  ['Wireless', 'bands 2.4 / 5 / 6 GHz (range vs speed), channels and their width, 802.11 a/b/g/n/ac/ax/be, Bluetooth, NFC, RFID.'],
  ['Network services', 'DNS (names to addresses), DHCP (hands out addresses), file, print, mail, web, database, NTP (time), syslog, AAA (RADIUS, TACACS+); appliances: UTM, spam gateway, load balancer, proxy; SCADA and IoT.'],
  ['Configuration', 'DNS records (A, AAAA, CNAME, MX, TXT) and the email ones (SPF, DKIM, DMARC); DHCP scope, lease, reservation, exclusion; VLANs split one switch into several networks; VPNs tunnel privately across the internet.'],
  ['Hardware', 'router (between networks), switch (within one; managed or not), access point, firewall, patch panel, PoE (power over the network cable), cable modem, DSL, ONT (fiber), NIC and its MAC address.'],
  ['Addressing', 'IPv4 (private 10.x, 172.16–31.x, 192.168.x), IPv6, subnet mask, default gateway, static vs DHCP, APIPA 169.254.x.x (= DHCP failed).'],
  ['Connection and network types', 'fiber, cable, DSL, satellite, cellular, WISP; LAN, WAN, PAN, MAN, SAN, WLAN.'],
  ['Tools', 'crimper, stripper, punchdown tool, cable tester, toner probe, loopback plug, Wi-Fi analyzer, network tap.'],
])}
${res([
  messer(1201, 'introduction-to-ip', 'Introduction to IP', 'Then the rest of his section 2: each objective is a few short videos.'),
  cf('ddos/glossary/tcp-ip', 'What is TCP/IP?'),
  cf('dns/what-is-dns', 'What is DNS? How DNS works', 'The clearest walk through a DNS lookup.'),
  cf('email-security/dmarc-dkim-spf', 'What are DMARC, DKIM and SPF?'),
  cf('network-layer/what-is-a-subnet', 'What is a subnet?'),
  rfc(1918, 'Address Allocation for Private Internets', 'Two pages that define the private address ranges.'),
  wiki('IEEE_802.11', 'IEEE 802.11 (Wi-Fi standards)', 'The table of standards, bands and speeds.'),
])}`,
  },
  {
    id: 'c1-hardware',
    title: 'Core 1 · 3.0 Hardware (25%)',
    html: `${meta(['Core 1', '25% of the exam', '8 objectives'])}
${map([
  ['Displays', 'LCD (TN fast, IPS best colour and angles, VA best contrast) with a backlight, OLED (each pixel lights itself), mini-LED; resolution, refresh rate, pixel density, colour gamut; touch digitizer; inverter (old fluorescent backlights).'],
  ['Cables and connectors', 'copper network (Cat 5e/6/6a, UTP vs STP, plenum, direct burial, T568A/B, RJ45), coax (F-type), fiber (single- vs multimode; ST, SC, LC), video (HDMI, DisplayPort, DVI, VGA, USB-C), USB 2.0/3.x, Thunderbolt, SATA/eSATA, Molex, serial DB9, RJ11.'],
  ['Memory', 'DIMM (desktop) vs SODIMM (laptop), DDR generations don’t mix, ECC for servers, channels (matched pairs run faster).'],
  ['Storage', 'HDD (spinning; rpm, 2.5″/3.5″), SSD (SATA, or NVMe over PCIe; M.2 and mSATA forms), SAS; RAID 0/1/5/6/10; flash drives, memory cards, optical.'],
  ['Motherboard, CPU and firmware', 'ATX / microATX / ITX; PCIe, M.2, SATA, headers, power connectors; sockets (Intel, AMD), x86-64 vs ARM, cores, multisocket; BIOS/UEFI settings: boot order, Secure Boot, passwords, TPM, virtualization; cooling (fan, heat sink, paste, liquid); expansion cards; HSM.'],
  ['Power', 'PSU input 110–120 V or 220–240 V AC; outputs 3.3/5/12 V DC; 20+4-pin connector; watts, efficiency, modular, redundant.'],
  ['Printers', 'set up (drivers, PCL vs PostScript, network sharing, scanning to email/SMB/cloud, secure printing); laser (seven steps), inkjet, thermal, impact, and the maintenance each needs.'],
])}
${res([
  messer(1201, 'an-overview-of-memory', 'An overview of memory'),
  messer(1201, 'storage-devices', 'Storage devices'),
  messer(1201, 'raid', 'RAID'),
  messer(1201, 'the-bios', 'The BIOS'),
  messer(1201, 'laser-printer-maintenance', 'Laser printer maintenance'),
  wiki('Standard_RAID_levels', 'Standard RAID levels', 'Diagrams and the capacity and fault tolerance of every level.'),
  ['Read', 'How laser printers work', 'HowStuffWorks', 'https://computer.howstuffworks.com/laser-printer.htm', 'The physics of the charge, laser and toner steps, plainly told.'],
  ms('windows/security/hardware-security/tpm/trusted-platform-module-overview', 'Trusted Platform Module overview'),
])}`,
  },
  {
    id: 'c1-virt',
    title: 'Core 1 · 4.0 Virtualization and cloud computing (11%)',
    html: `${meta(['Core 1', '11% of the exam', '2 objectives'])}
${map([
  ['Virtual machines', 'one computer runs several: for sandboxes, testing, old software, other OSes. A hypervisor runs them: type 1 on bare metal, type 2 as an app. They need CPU virtualization support, enough RAM and storage, and network and security setup. VDI puts desktops on a server; containers share the host’s kernel.'],
  ['Cloud models', 'public, private, hybrid, community; IaaS (you run the OS up), PaaS (you run the app), SaaS (you just use it).'],
  ['Cloud traits', 'shared vs dedicated resources, metered (pay for use, including data in and out), elastic (grows and shrinks), available, synchronized files, multitenant.'],
])}
${res([
  messer(1201, 'virtualization-concepts', 'Virtualization concepts'),
  messer(1201, 'cloud-models', 'Cloud models'),
  messer(1201, 'cloud-characteristics', 'Cloud characteristics'),
  ['Read', 'What is a hypervisor?', 'Red Hat', 'https://www.redhat.com/en/topics/virtualization/what-is-a-hypervisor', ''],
  nist('Legacy/SP/nistspecialpublication800-145', 'SP 800-145: The NIST Definition of Cloud Computing', 'Three pages; where IaaS, PaaS, SaaS and the deployment models are defined.'),
])}`,
  },
  {
    id: 'c1-trouble',
    title: 'Core 1 · 5.0 Hardware and network troubleshooting (28%)',
    html: `${meta(['Core 1', '28% of the exam: the biggest domain', '6 objectives'])}
${map([
  ['The method', 'identify the problem, theorize (obvious first), test, plan and fix, verify and prevent, document. Not tested itself in this version, but every scenario question is built on it.'],
  ['Motherboard, RAM, CPU, power', 'POST beeps, blank screen, no power, random shutdowns, overheating, burning smell, swollen capacitors, wrong date and time (dead CMOS battery), crashes.'],
  ['Drives and RAID', 'clicking or grinding, S.M.A.R.T. warnings, slow I/O, “boot device not found”, missing drives, a degraded or missing array.'],
  ['Displays and projectors', 'wrong input, cabling, dead pixels, burn-in, dim image, fuzzy or distorted image, wrong colours, flashing, overheating projector and its bulb.'],
  ['Mobile devices', 'battery health and swelling, charging, connectivity, liquid damage, overheating, digitizer and touch calibration, broken ports and screens.'],
  ['Networks', 'intermittent or slow wireless, limited connectivity, jitter, latency, poor VoIP, port flapping, interference, authentication failures.'],
  ['Printers', 'lines, smudges, faded or garbled prints, ghost images, jams, misfeeds, grinding, tray and queue problems.'],
])}
${res([
  messer(1201, 'troubleshooting-hardware', 'Troubleshooting hardware'),
  messer(1201, 'troubleshooting-storage-devices', 'Troubleshooting storage devices'),
  messer(1201, 'troubleshooting-networks', 'Troubleshooting networks'),
  messer(1201, 'troubleshooting-printers', 'Troubleshooting printers'),
  wiki('Self-Monitoring,_Analysis_and_Reporting_Technology', 'S.M.A.R.T.', 'What a drive reports about its own health.'),
])}`,
  },
  {
    id: 'c2-os',
    title: 'Core 2 · 1.0 Operating systems (28%)',
    html: `${meta(['Core 2', '28% of the exam', '11 objectives'])}
${map([
  ['OS types and filesystems', 'Windows, macOS, Linux, ChromeOS, iOS, iPadOS, Android; NTFS, ReFS, FAT32, exFAT, ext4, XFS, APFS; end-of-life means no more updates.'],
  ['Installing', 'boot from USB, network (PXE), image; clean vs upgrade vs repair; GPT (UEFI) vs MBR; drivers; back up first.'],
  ['Windows editions', 'Home vs Pro vs Pro for Workstations vs Enterprise: domain join, BitLocker, Group Policy (gpedit.msc), RDP host, RAM limits; Windows 11 needs TPM 2.0, UEFI and Secure Boot.'],
  ['Windows tools', 'Task Manager; the MMC snap-ins (eventvwr, diskmgmt, taskschd, devmgmt, certmgr, lusrmgr, perfmon, gpedit); msinfo32, resmon, msconfig, cleanmgr, dfrgui, regedit.'],
  ['Command line', 'cd, dir, md, rmdir, robocopy, chkdsk, format, diskpart, ipconfig, ping, tracert, pathping, netstat, nslookup, net use, net user, hostname, whoami, winver, gpupdate, gpresult, sfc, /?.'],
  ['Settings and networking', 'Control Panel and Settings pages; domain vs workgroup, mapped drives, firewall exceptions, static vs DHCP addressing, proxy, public vs private network, metered connections.'],
  ['macOS and Linux', 'macOS: .dmg/.pkg/.app, Time Machine, FileVault, Keychain, Spotlight, Disk Utility, Terminal, Force Quit. Linux: ls, pwd, mv, cp, rm, chmod, chown, grep, find, su/sudo, apt/dnf, ip, dig, ps, top, df, du, nano; /etc/passwd, shadow, hosts, fstab, resolv.conf.'],
  ['Apps and cloud tools', '32- vs 64-bit, RAM/VRAM/CPU/storage needs, ISO and package installs; Microsoft 365-style mail, storage, collaboration, identity sync and licensing.'],
])}
${res([
  messer(1202, 'an-overview-of-windows', 'An overview of Windows'),
  messer(1202, 'windows-command-line-tools', 'Windows command-line tools'),
  messer(1202, 'the-microsoft-management-console', 'The Microsoft Management Console'),
  messer(1202, 'linux-commands-part-1', 'Linux commands, part 1'),
  messer(1202, 'macos-overview', 'macOS overview'),
  ms('windows-server/administration/windows-commands/windows-commands', 'Windows commands (reference)', 'Every command and switch, from Microsoft.'),
  ['Read', 'Windows 11 specifications', 'Microsoft', 'https://www.microsoft.com/en-us/windows/windows-11-specifications', 'The official hardware requirements.'],
  ['Read', 'Linux Journey', 'linuxjourney.com', 'https://linuxjourney.com/', 'Free, bite-sized lessons on the Linux command line.'],
])}`,
  },
  {
    id: 'c2-security',
    title: 'Core 2 · 2.0 Security (28%)',
    html: `${meta(['Core 2', '28% of the exam', '11 objectives'])}
${map([
  ['Physical and logical security', 'locks, badges, vestibules, guards, cameras, bollards; least privilege, zero trust, ACLs, MFA (something you know, have, are), SSO, SAML, PAM, MDM, DLP, IAM, directory services.'],
  ['Windows security', 'Defender, firewall, account types, UAC, Windows Hello, NTFS vs share permissions, BitLocker, EFS, Active Directory (domain, OUs, Group Policy, login scripts, home folders, folder redirection).'],
  ['Wireless', 'WPA2 and WPA3 with AES (not TKIP); RADIUS, TACACS+, Kerberos.'],
  ['Malware', 'virus, boot sector virus, Trojan, ransomware, rootkit, spyware, keylogger, cryptominer, stalkerware, fileless malware, adware, PUPs; tools: anti-malware, EDR/MDR/XDR, recovery console, OS reinstall, user education.'],
  ['Attacks and weaknesses', 'phishing (vishing, smishing, QR, spear, whaling), shoulder surfing, tailgating, impersonation, dumpster diving; DoS/DDoS, evil twin, zero-day, spoofing, on-path, brute force, dictionary, insider, SQL injection, XSS, BEC, supply chain; unpatched, EOL, unprotected systems.'],
  ['Malware removal', 'investigate, quarantine, disable System Restore, remediate (update, scan, reinstall), schedule scans, re-enable System Restore, educate.'],
  ['Hardening', 'encryption at rest, password rules, BIOS passwords, screen locks, account lockout and expiry, disable guest and AutoRun, rename admin, remove unused services; mobile: locks, encryption, remote wipe, MDM.'],
  ['Disposal', 'shred, drill, degauss, incinerate; wipe to reuse; certificates of destruction.'],
  ['SOHO networks and browsers', 'change default passwords, update firmware, disable WPS/UPnP, guest network, port forwarding, screened subnet; browser: trusted sources, extensions, pop-up blockers, certificates, private browsing.'],
])}
${res([
  messer(1202, 'malware', 'Malware'),
  messer(1202, 'social-engineering', 'Social engineering'),
  messer(1202, 'removing-malware', 'Removing malware'),
  messer(1202, 'wireless-encryption', 'Wireless encryption'),
  cf('security/glossary/what-is-zero-trust', 'What is Zero Trust security?'),
  ['Read', 'OWASP Top 10', 'OWASP', 'https://owasp.org/www-project-top-ten/', 'The standard list of web-app attacks, including injection and XSS.'],
  ['Paper', 'SP 800-63B: Authentication and Authenticator Management', 'NIST', 'https://pages.nist.gov/800-63-4/sp800-63b.html', 'Today’s official password advice: length over complexity, no forced expiry without cause.'],
  nist('SpecialPublications/NIST.SP.800-88r2', 'SP 800-88 Rev. 2: Guidelines for Media Sanitization', 'Clear, purge or destroy: the standard behind data destruction.'),
])}`,
  },
  {
    id: 'c2-software',
    title: 'Core 2 · 3.0 Software troubleshooting (23%)',
    html: `${meta(['Core 2', '23% of the exam', '4 objectives'])}
${map([
  ['Windows problems', 'BSOD, slow performance, boot failures, frequent shutdowns, services not starting, crashing apps, low memory, USB resource warnings, instability, “no OS found”, slow profile loads, time drift. Tools: Event Viewer, Safe Mode, System Restore, sfc, chkdsk, startup repair, rolling back updates or drivers.'],
  ['Mobile OS and apps', 'apps that won’t launch, close, update or install; slow; OS update fails; battery; random reboots; Bluetooth/Wi-Fi/NFC; no autorotate.'],
  ['Mobile security', 'unofficial app stores, developer mode, root/jailbreak, malicious or spoofed apps; symptoms: high data use, pop-ups, fake warnings, leaked data, odd app behaviour.'],
  ['PC security symptoms', 'no network access, fake antivirus alerts, changed or missing files, unwanted notifications, failed updates; browser pop-ups, certificate warnings, redirects.'],
])}
${res([
  messer(1202, 'troubleshooting-windows', 'Troubleshooting Windows'),
  messer(1202, 'troubleshooting-mobile-devices', 'Troubleshooting mobile devices'),
  messer(1202, 'troubleshooting-security-issues', 'Troubleshooting security issues'),
  ms('troubleshoot/windows-client/performance/stop-error-or-blue-screen-error-troubleshooting', 'Troubleshoot blue screen (stop) errors'),
])}`,
  },
  {
    id: 'c2-ops',
    title: 'Core 2 · 4.0 Operational procedures (21%)',
    html: `${meta(['Core 2', '21% of the exam', '10 objectives'])}
${map([
  ['Documentation', 'tickets (user, device, description, category, severity, escalation, clear notes), asset inventory and CMDB, SOPs, onboarding and offboarding checklists, SLAs, knowledge base.'],
  ['Change management', 'request, purpose, scope, risk, rollback plan, sandbox test, approval board, maintenance window, peer review, user acceptance.'],
  ['Backups', 'full, incremental, differential, synthetic full; restore in place or elsewhere; test them; 3-2-1; grandfather-father-son rotation; onsite and offsite.'],
  ['Safety and environment', 'ESD straps and mats, unplug first, lift with your legs, fire safety, eye and dust protection; SDS sheets, battery and toner disposal, temperature and humidity, UPS and surge protection.'],
  ['Policy, privacy, licensing', 'incident response (chain of custody, order of volatility), licences (perpetual, subscription, open source, personal vs corporate), DRM, EULA, regulated data (PII, card data, health data), retention, AUP, NDA.'],
  ['Professionalism', 'appearance, plain language, listening, punctuality, no distractions, calm with difficult customers, setting expectations, follow-up, confidentiality.'],
  ['Scripting', '.bat, .ps1, .vbs, .sh, .js, .py; for automation (restarts, drive mapping, installs, backups, updates); risks: malware, broken settings, runaway resources.'],
  ['Remote access and AI', 'RDP, VPN, VNC, SSH, RMM, WinRM, SPICE and third-party tools, each with its security trade-offs; AI: policy, bias, hallucination, accuracy, private vs public data.'],
])}
${res([
  messer(1202, 'ticketing-systems', 'Ticketing systems'),
  messer(1202, 'change-management', 'Change management'),
  messer(1202, 'managing-backups', 'Managing backups'),
  messer(1202, 'scripting-languages', 'Scripting languages'),
  messer(1202, 'managing-ai', 'Managing AI'),
  ['Read', 'What is the 3-2-1 backup strategy?', 'Backblaze', 'https://www.backblaze.com/blog/the-3-2-1-backup-strategy/', ''],
  nist('SpecialPublications/NIST.SP.800-61r3', 'SP 800-61 Rev. 3: Incident Response Recommendations', 'The source of the incident-response steps; read the summary only.'),
])}`,
  },
];

module.exports = {
  key: 'map',
  title: 'Syllabus map',
  subtitle: 'Both exams on one page: every domain in its bare components, and where to go deeper',
  intro: '<p>Start here to see the whole of A+ at once. Then work through the readings in order.</p>',
  sections,
  linksTitle: 'The exams themselves',
  linksIntro: 'Official pages, from CompTIA and its test provider.',
  links: [
    { title: 'CompTIA A+', url: 'https://www.comptia.org/en-us/certifications/a/', by: 'CompTIA', about: 'The certification, the exam objectives to download, and how to buy a voucher.' },
    { title: 'Free CompTIA A+ 220-1201 training course', url: 'https://www.professormesser.com/free-a-plus-training/220-1201/220-1201-video/220-1201-training-course/', by: 'Professor Messer', about: 'Every Core 1 video, in exam objective order.' },
    { title: 'Free CompTIA A+ 220-1202 training course', url: 'https://www.professormesser.com/free-a-plus-training/220-1202/220-1202-video/220-1202-training-course/', by: 'Professor Messer', about: 'Every Core 2 video, in exam objective order.' },
    { title: 'CompTIA exams at Pearson VUE', url: 'https://home.pearsonvue.com/comptia', by: 'Pearson VUE', about: 'Where you book the exams, at a test centre or online at home.' },
  ],
};
