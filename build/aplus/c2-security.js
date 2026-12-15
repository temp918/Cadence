// A+ Core 2 · 2.0 Security (28%): objectives 2.1–2.11.
'use strict';
const { table, key, warn, tip, check, steps, ul, meta, res } = require('../study/html');
const { messer, cf, ms, nist } = require('./common');

const sections = [
  {
    id: 'measures',
    title: '2.1 Security measures',
    html: `${meta(['Summarize', 'Objective 2.1'])}
<h3>Physical security</h3>
${table(['Measure', 'What it does'], [
  ['Bollards', 'Short posts that stop vehicles reaching a building'],
  ['Access control vestibule', 'Two doors with a small room between; the second opens only after the first closes, so people can’t tailgate (once called a mantrap)'],
  ['Badge reader', 'Opens a door for an authorized ID badge, and logs it'],
  ['Video surveillance', 'Cameras deter and record'],
  ['Alarm systems, motion sensors', 'Detect and alert on intrusion'],
  ['Door locks, equipment locks', 'Keep rooms and devices (cable locks on laptops) secure'],
  ['Security guards', 'People who verify, watch and respond'],
  ['Fences, lighting', 'Keep people out; remove hiding places'],
  ['Magnetometers', 'Metal detectors at entrances'],
])}
<p><b>Physical access</b> uses <b>key fobs</b> (proximity tokens), <b>smart cards</b> (a chip with a certificate, often with a PIN), <b>mobile digital keys</b> on a phone, and plain <b>keys</b> (which need careful key management). <b>Biometrics</b> check something you are: retina, fingerprint, palm print, face (facial recognition technology), voice.</p>
<h3>Logical security</h3>
${table(['Concept', 'Means'], [
  ['Principle of least privilege', 'Give each user only the access they need for their job, nothing more'],
  ['Zero Trust', '“Never trust, always verify”: no device or user is trusted for being inside the network; every request is checked'],
  ['Access control lists (ACLs)', 'Lists of who (or what traffic) is allowed or denied: on files, folders, routers and firewalls'],
  ['Multifactor authentication (MFA)', 'Two or more <b>different kinds</b> of factor: something you know (password, PIN), have (phone, token, smart card), are (biometric). A password and a PIN are both “know”: that’s not MFA'],
  ['MFA methods', 'Email codes; a hardware token; an authenticator app; SMS and voice-call codes (weakest: SIM swapping); <b>TOTP</b> (time-based one-time password: a new 6-digit code every 30 seconds); <b>OTP</b> (one-time passcode)'],
  ['SAML (Security Assertion Markup Language)', 'A standard that lets an identity provider vouch for a user to other services: the basis of much single sign-on'],
  ['Single sign-on (SSO)', 'Sign in once, reach many apps'],
  ['Just-in-time access', 'Admin rights granted only when needed, for a limited time, then taken away'],
  ['Privileged access management (PAM)', 'Controls, vaults and monitors admin accounts and their use'],
  ['Mobile device management (MDM)', 'Centrally enforce policies on phones and tablets (passcodes, encryption, apps, remote wipe)'],
  ['Data loss prevention (DLP)', 'Detects and blocks sensitive data (card numbers, health records) leaving by email, USB or upload'],
  ['Identity and access management (IAM)', 'The processes and tools that create, manage and remove identities and their access'],
  ['Directory services', 'The central database of users, groups and computers (Active Directory)'],
])}
${check([
  ['A user signs in with a password and then a code from an app. Which factors are used?', 'Something you know (password) and something you have (the phone with the authenticator app).'],
  ['Which physical control stops someone following an employee through a door?', 'An access control vestibule (and security guards; training against tailgating).'],
  ['What does least privilege mean?', 'Users get only the access they need to do their job.'],
])}
${res([messer(1202, 'physical-security', 'Physical security'), messer(1202, 'physical-access-security', 'Physical access security'), messer(1202, 'logical-security', 'Logical security'), cf('security/glossary/what-is-zero-trust', 'What is Zero Trust?'), nist('SpecialPublications/NIST.SP.800-63-4', 'SP 800-63-4: Digital Identity Guidelines', 'Today’s US guidance on passwords and MFA.')])}`,
  },
  {
    id: 'windows',
    title: '2.2 Windows security settings',
    html: `${meta(['Given a scenario', 'Objective 2.2'])}
<h3>Defender and the firewall</h3>
<p><b>Microsoft Defender Antivirus</b> is built in. In Windows Security you can turn real-time protection off and on (it turns itself back on), and <b>update definitions</b> (Windows Update does it automatically). It steps aside when another antivirus is installed. <b>Windows Defender Firewall</b> can be turned on or off for each network profile, and set to allow or block specific apps (<b>application security</b>) and ports (<b>port security</b>).</p>
<h3>Users and groups</h3>
${table(['Account', 'Can'], [
  ['Administrator', 'Everything: install software, change settings, manage users'],
  ['Standard user', 'Use apps and change their own settings; needs admin credentials for system changes'],
  ['Guest', 'Very limited temporary use; disabled by default (and it should stay so)'],
  ['Power Users (group)', 'A legacy group from older Windows, between standard and admin; kept only for compatibility'],
])}
<p>A <b>local account</b> exists only on that PC; a <b>Microsoft account</b> signs in with an email address and syncs settings, OneDrive and the Store across devices.</p>
<p><b>Sign-in options</b>: username and password, PIN (tied to that device, so a stolen PIN is useless elsewhere), fingerprint, facial recognition, single sign-on, and <b>passwordless / Windows Hello</b>.</p>
<h3>NTFS vs share permissions</h3>
${table(['', 'NTFS permissions', 'Share permissions'], [
  ['Apply to', 'Everyone: at the keyboard or over the network', 'Only access over the network'],
  ['Levels', 'Full control, Modify, Read &amp; execute, List folder contents, Read, Write', 'Full control, Change, Read'],
  ['Where', 'Security tab', 'Sharing tab → Advanced Sharing → Permissions'],
])}
${key('Working out the result', `${ul(['Over the network, the user gets the <b>most restrictive</b> of the two (share and NTFS).', 'Within each kind, permissions from several groups add up, but an explicit <b>Deny</b> beats any Allow.', '<b>Inheritance</b>: a folder’s files and subfolders inherit its permissions unless inheritance is turned off.', '<b>Moving</b> a file within the same NTFS volume keeps its permissions; <b>copying</b> it, or moving it to another volume, gives it the permissions of the new folder.'])}`)}
<p><b>File and folder attributes</b>: read-only, hidden, archive (changed since the last backup), system, plus encrypted and compressed on NTFS.</p>
<h3>Admin rights and UAC</h3>
<p><b>Run as administrator</b> gives one program full rights. <b>User Account Control</b> (UAC) asks before anything makes system changes, even for administrators: a standard user must type an admin password; an admin just clicks Yes. Don’t turn it off.</p>
<h3>Encryption</h3>
${table(['Tool', 'Encrypts', 'Edition'], [
  ['BitLocker', 'A whole drive (uses the TPM); recovery key needed if the hardware changes', 'Pro and up'],
  ['BitLocker To Go', 'Removable drives', 'Pro and up to create'],
  ['EFS (Encrypting File System)', 'Individual files and folders, tied to the user account', 'Pro and up, NTFS only'],
])}
<h3>Active Directory</h3>
${ul([
  '<b>Joining a domain</b>: Settings → System → About → Domain or workgroup (needs Pro or above and domain admin credentials).',
  '<b>Login script</b>: a script assigned to a user (or by Group Policy) that runs at sign-in, for example to map drives.',
  '<b>Organizational units</b> (OUs): folders that group users and computers; moving an object into another OU changes which policies apply.',
  '<b>Home folders</b>: each user gets a personal folder on a server, assigned in their account.',
  '<b>Group Policy</b>: settings applied to everyone in a site, domain or OU.',
  '<b>Security groups</b>: give access to groups, not individuals; a user gains access by being added.',
  '<b>Folder redirection</b>: keep Documents, Desktop and others on a server, so they follow the user to any PC and are backed up.',
])}
${check([
  ['Share permission is Full Control, NTFS is Read. What can a network user do?', 'Read only: the most restrictive applies over the network.'],
  ['A user is in two groups: one allowed Modify, one denied Write. Result?', 'They can’t write: an explicit Deny beats Allow.'],
  ['Which tool encrypts a whole laptop drive?', 'BitLocker.'],
  ['A user needs a drive mapped at every sign-in for everyone in Sales. Two ways?', 'A login script, or a Group Policy drive map applied to the Sales OU or group.'],
])}
${res([messer(1202, 'defender-antivirus', 'Defender Antivirus'), messer(1202, 'configuring-windows-firewall', 'Configuring Windows Firewall'), messer(1202, 'windows-security-settings', 'Windows security settings'), messer(1202, 'active-directory', 'Active Directory'), ms('windows/security/operating-system-security/data-protection/bitlocker/', 'BitLocker overview')])}`,
  },
  {
    id: 'wireless',
    title: '2.3 Wireless security and authentication',
    html: `${meta(['Compare and contrast', 'Objective 2.3'])}
${table(['Protocol', 'Encryption', 'Status'], [
  ['WPA2 (Wi-Fi Protected Access 2)', '<b>AES</b> (Advanced Encryption Standard) with CCMP; old WPA2 setups also allowed <b>TKIP</b>', 'Still common and acceptable with AES and a strong passphrase'],
  ['WPA3', 'AES (GCMP-256 in Enterprise 192-bit mode), and <b>SAE</b> (simultaneous authentication of equals) replaces the shared-key handshake, so captured traffic can’t be cracked offline', 'The best choice: use it where every device supports it'],
  ['TKIP (Temporal Key Integrity Protocol)', 'A stopgap from the original WPA, built on old WEP hardware', '<b>Deprecated</b>: don’t use'],
])}
<p>Each comes as <b>Personal</b> (one passphrase for everyone: homes) or <b>Enterprise</b> (each user signs in with their own credentials, checked by an authentication server: businesses).</p>
<h3>Authentication servers</h3>
${table(['Protocol', 'What to know'], [
  ['RADIUS (Remote Authentication Dial-In User Service)', 'The common AAA server for Wi-Fi (WPA2/WPA3-Enterprise), VPNs and switches; uses UDP; encrypts only the password'],
  ['TACACS+ (Terminal Access Controller Access-Control System Plus)', 'Cisco-designed, mostly for admins logging in to network devices; uses TCP; encrypts the whole exchange and separates authentication, authorization and accounting'],
  ['Kerberos', 'Windows domain sign-in: the domain controller issues time-limited tickets, so the password isn’t sent around. Needs clocks in sync (within 5 minutes by default)'],
  ['Multifactor', 'Adding a second factor on top of any of these'],
])}
${check([
  ['Which wireless security should a new office use?', 'WPA3 (Enterprise with RADIUS if each user should have their own sign-in).'],
  ['What replaced the pre-shared-key handshake in WPA3 Personal?', 'SAE (simultaneous authentication of equals).'],
  ['Which authentication server is used for WPA2-Enterprise Wi-Fi?', 'RADIUS.'],
  ['Domain logins fail on one PC whose clock is 20 minutes off. Why?', 'Kerberos tickets are time-stamped; too large a clock difference makes them fail.'],
])}
${res([messer(1202, 'wireless-encryption', 'Wireless encryption'), messer(1202, 'authentication-methods', 'Authentication methods')])}`,
  },
  {
    id: 'malware',
    title: '2.4 Malware and how to fight it',
    html: `${meta(['Summarize', 'Objective 2.4'])}
${table(['Malware', 'What it does'], [
  ['Virus', 'Attaches to files or programs and spreads when they’re run or shared'],
  ['Boot sector virus', 'Infects the boot sector so it loads before the OS (Secure Boot helps stop it)'],
  ['Trojan', 'Pretends to be useful software but carries something harmful'],
  ['Rootkit', 'Hides deep in the OS (or firmware) with high privileges, concealing itself and other malware from antivirus'],
  ['Spyware', 'Secretly gathers your activity and data'],
  ['Keylogger', 'Records keystrokes, catching passwords'],
  ['Ransomware', 'Encrypts your files and demands payment, often also threatening to leak them'],
  ['Cryptominer', 'Uses your CPU/GPU to mine cryptocurrency: slow, hot, noisy machine'],
  ['Stalkerware', 'Spy apps secretly installed on someone’s phone to track their messages and location'],
  ['Fileless', 'Runs only in memory using legitimate tools like PowerShell, leaving few files for antivirus to find'],
  ['Adware', 'Floods you with ads'],
  ['PUP (potentially unwanted program)', 'Software bundled with installers: toolbars, “cleaners”: not quite malware, but unwanted'],
])}
<h3>Tools and methods</h3>
${table(['Tool', 'Does'], [
  ['Recovery console / Windows Recovery Environment', 'Repair startup, restore, or open a command prompt outside the infected OS'],
  ['Antivirus, anti-malware', 'Scan for known malware (signatures) and suspicious behaviour'],
  ['EDR (endpoint detection and response)', 'Watches each device’s behaviour, detects attacks and can isolate the device automatically'],
  ['MDR (managed detection and response)', 'An outside team that runs the detection and response for you, around the clock'],
  ['XDR (extended detection and response)', 'Like EDR, but joining up signals from devices, email, network, cloud and identity'],
  ['Email security gateway', 'Filters mail for phishing, malware and spam before it arrives'],
  ['Software firewalls', 'Block unwanted connections on each device'],
  ['User education', 'Anti-phishing training: the people are the most attacked part'],
  ['OS reinstallation', 'The surest way to remove deep infections such as rootkits'],
])}
${check([
  ['Files are renamed with a new extension and a note demands Bitcoin. What is it?', 'Ransomware.'],
  ['A PC runs hot and slow even when idle; Task Manager shows a strange process using 100% GPU. Likely?', 'A cryptominer.'],
  ['Antivirus can’t see anything, but the system misbehaves and its own tools give odd results. What kind of malware hides like that, and what fixes it?', 'A rootkit; scan from outside the OS (boot media) or, more reliably, reinstall.'],
])}
${res([messer(1202, 'malware', 'Malware'), messer(1202, 'anti-malware-tools', 'Anti-malware tools'), cf('ddos/glossary/malware', 'What is malware?')])}`,
  },
  {
    id: 'attacks',
    title: '2.5 Social engineering, threats and vulnerabilities',
    html: `${meta(['Compare and contrast', 'Objective 2.5'])}
<h3>Social engineering: attacking people</h3>
${table(['Attack', 'How it works'], [
  ['Phishing', 'Fake emails that look real, to get you to click, log in or open an attachment'],
  ['Vishing', 'Voice phishing: by phone call'],
  ['Smishing', 'SMS phishing: by text message'],
  ['QR code phishing', 'A QR code (on a poster, parking meter or email) that leads to a fake login page'],
  ['Spear phishing', 'Phishing aimed at one particular person, researched to be convincing'],
  ['Whaling', 'Spear phishing aimed at executives'],
  ['Shoulder surfing', 'Watching someone type a PIN or password (privacy screens help)'],
  ['Tailgating', 'Following someone through a secure door (piggybacking when they let you)'],
  ['Impersonation', 'Pretending to be IT, a delivery driver or a boss'],
  ['Dumpster diving', 'Searching the rubbish for useful papers or devices (shred them)'],
])}
<h3>Threats</h3>
${table(['Threat', 'What it is'], [
  ['DoS / DDoS', 'Flooding a service until it can’t answer; distributed means from thousands of machines (a botnet)'],
  ['Evil twin', 'A fake Wi-Fi access point with a real network’s name, to intercept traffic'],
  ['Zero-day attack', 'Exploiting a flaw the vendor doesn’t know about yet, so no patch exists'],
  ['Spoofing', 'Faking an identity: an email sender, an IP or MAC address, a caller ID'],
  ['On-path attack', 'Secretly relaying and possibly altering traffic between two parties (formerly man-in-the-middle)'],
  ['Brute-force attack', 'Trying every possible password (lockouts and long passwords stop it)'],
  ['Dictionary attack', 'Trying common words and leaked passwords'],
  ['Insider threat', 'Harm from employees or contractors, deliberate or careless'],
  ['SQL injection', 'Typing database commands into a website’s form so the database runs them'],
  ['Cross-site scripting (XSS)', 'Planting a script in a trusted website that then runs in visitors’ browsers'],
  ['Business email compromise (BEC)', 'Taking over or faking a business email account to trick staff into paying fake invoices or sending data'],
  ['Supply chain / pipeline attack', 'Compromising a supplier or software update so the malware reaches its customers'],
])}
<h3>Vulnerabilities</h3>
<p><b>Non-compliant</b> systems (not meeting the security policy), <b>unpatched</b> systems, <b>unprotected</b> systems (no antivirus or firewall), <b>EOL</b> systems (no more patches) and <b>BYOD</b> (personal devices that IT doesn’t fully control).</p>
${check([
  ['The CFO gets an email that seems to be from the CEO, urgently asking for a wire transfer. Names for this?', 'Whaling, and business email compromise (BEC).'],
  ['A café has two networks called “CafeWiFi”, one fake. Name?', 'An evil twin.'],
  ['A website’s login box accepts <code>\' OR 1=1 --</code> and logs in. Attack?', 'SQL injection.'],
  ['An attack uses a flaw with no patch yet. Name?', 'A zero-day attack.'],
])}
${res([messer(1202, 'social-engineering', 'Social engineering'), messer(1202, 'denial-of-service', 'Denial of service'), messer(1202, 'zero-day-attacks', 'Zero-day attacks'), messer(1202, 'on-path-attacks', 'On-path attacks'), messer(1202, 'password-attacks', 'Password attacks'), messer(1202, 'insider-threats', 'Insider threats'), messer(1202, 'sql-injection-attacks', 'SQL injection attacks'), messer(1202, 'cross-site-scripting', 'Cross-site scripting'), messer(1202, 'business-email-compromise', 'Business email compromise'), messer(1202, 'supply-chain-attacks', 'Supply chain attacks'), messer(1202, 'security-vulnerabilities', 'Security vulnerabilities')])}`,
  },
  {
    id: 'removal',
    title: '2.6 The malware removal procedure',
    html: `${meta(['Given a scenario', 'Objective 2.6', 'Memorize the order'])}
${steps([
  '<b>Investigate and verify</b> malware symptoms: pop-ups, slowness, redirects, disabled antivirus.',
  '<b>Quarantine</b> the infected system: disconnect it from the network so it can’t spread; don’t plug in USB drives.',
  '<b>Disable System Restore</b> (in Windows Home): restore points may contain the malware; disabling deletes them.',
  '<b>Remediate</b> the infected system:',
  '<b>Update</b> the anti-malware software (its definitions)…',
  '…then <b>scan and remove</b>, using safe mode or a preinstallation environment (boot media) so the malware isn’t running.',
  '<b>Reimage / reinstall</b> if it can’t be removed reliably.',
  '<b>Schedule scans and run updates</b> (OS and anti-malware).',
  '<b>Enable System Restore</b> and create a new, clean restore point (Windows Home).',
  '<b>Educate the end user</b> on how it happened and how to avoid it.',
])}
${tip('Mnemonic', '<p>“<b>I Q D R U S R S E E</b>”: Investigate, Quarantine, Disable restore, Remediate (Update, Scan, Reimage), Schedule, Enable restore, Educate. Questions usually ask which step comes next.</p>')}
${check([
  ['You’ve confirmed malware on a PC. What’s the next step?', 'Quarantine it (disconnect from the network).'],
  ['Why disable System Restore before cleaning?', 'Restore points can hold copies of the malware, which could be restored later.'],
  ['What’s the last step?', 'Educate the end user.'],
])}
${res([messer(1202, 'removing-malware', 'Removing malware')])}`,
  },
  {
    id: 'hardening',
    title: '2.7 Hardening a workstation',
    html: `${meta(['Given a scenario', 'Objective 2.7'])}
${ul([
  '<b>Data-at-rest encryption</b>: BitLocker, FileVault, EFS: a stolen drive is unreadable.',
  '<b>Passwords</b>: <b>length</b> matters most; character types and complexity, <b>uniqueness</b> (never reused), and expiration where policy requires it (current NIST advice is to force a change only after a sign of compromise). <b>BIOS/UEFI passwords</b> stop boot order and setting changes.',
  '<b>End-user habits</b>: screensaver locks, log off or lock (<kbd>Win</kbd>+<kbd>L</kbd>) when away, secure laptops physically, protect PII and passwords, use a <b>password manager</b>.',
  '<b>Account management</b>: restrict user permissions, restrict log-in times, <b>disable the guest account</b>, lock out after failed attempts, time-out and screen lock, account expiration dates (contractors).',
  '<b>Change the default administrator</b> account’s name and password (or disable it).',
  '<b>Disable AutoRun / AutoPlay</b> so inserted media can’t run programs by itself.',
  '<b>Disable unused services</b>: fewer services, fewer ways in.',
])}
${check([
  ['A contractor will work for three months. Which account setting fits?', 'An account expiration date.'],
  ['Which setting stops a USB stick launching a program when inserted?', 'Disabling AutoRun/AutoPlay.'],
  ['What makes a password strongest?', 'Length (with uniqueness): a long passphrase beats a short complex password.'],
])}
${res([messer(1202, 'security-best-practices', 'Security best practices'), messer(1202, 'authentication-and-access', 'Authentication and access')])}`,
  },
  {
    id: 'mobile',
    title: '2.8 Securing mobile devices',
    html: `${meta(['Given a scenario', 'Objective 2.8'])}
${ul([
  '<b>Hardening</b>: device encryption (on by default with a passcode on iOS and modern Android); screen locks: facial recognition, PIN, fingerprint, pattern (weak: smudges), swipe (no security); configuration profiles pushed by IT.',
  '<b>Patch management</b>: install OS and app updates.',
  '<b>Endpoint security software</b>: antivirus, anti-malware, content filtering.',
  '<b>Locator apps</b> (Find My, Find My Device) and <b>remote wipe</b> for lost or stolen devices; <b>remote backup</b> (iCloud, Google) so a wipe loses nothing.',
  '<b>Failed log-in restrictions</b>: delays after wrong attempts, or wipe after ten.',
  '<b>Policies and procedures</b>: <b>MDM</b> enforces it all; <b>BYOD</b> (personal devices) vs corporate-owned; work profiles separate company data from personal; <b>profile security requirements</b> such as a minimum passcode.',
])}
${check([
  ['A company phone is stolen. What protects the data?', 'Device encryption with a screen lock, and a remote wipe from MDM or the locator service.'],
  ['Which screen lock gives no security?', 'Swipe.'],
])}
${res([messer(1202, 'mobile-device-security', 'Mobile device security')])}`,
  },
  {
    id: 'destruction',
    title: '2.9 Data destruction and disposal',
    html: `${meta(['Compare and contrast', 'Objective 2.9'])}
${table(['Method', 'How', 'Notes'], [
  ['Drilling', 'Holes through the platters (or SSD chips)', 'Quick, but data on undamaged parts may be recoverable by experts'],
  ['Shredding', 'An industrial shredder grinds the drive to pieces', 'Thorough; works for SSDs if the particles are small enough'],
  ['Degaussing', 'A strong magnetic field scrambles the platters', 'Works on magnetic media (HDDs, tapes) only, <b>not SSDs or flash</b>; destroys the drive'],
  ['Incineration', 'Burning', 'Complete; done by specialists'],
])}
<h3>To reuse or recycle a drive</h3>
${ul([
  '<b>Erasing / wiping</b>: overwrite all data (one pass is enough on modern drives) or use the drive’s built-in secure erase (best for SSDs, which hide spare areas from ordinary overwrites).',
  '<b>Low-level formatting</b>: done at the factory; the term is now used for zero-filling a drive.',
  '<b>Standard formatting</b>: only creates a new empty filesystem: the data stays recoverable. <b>Not</b> safe for disposal (Windows’ full format does write zeros, a quick format doesn’t).',
])}
<p><b>Outsourcing</b>: a <b>third-party vendor</b> can destroy or recycle drives and must provide a <b>certificate of destruction/recycling</b> as proof. Follow <b>regulatory and environmental</b> rules: data protection laws on how long data is kept and how it’s destroyed, and e-waste laws on disposal.</p>
${check([
  ['Will degaussing erase an SSD?', 'No: SSDs store data electrically, not magnetically. Use secure erase or physical destruction.'],
  ['Which proof should you get from a destruction vendor?', 'A certificate of destruction.'],
  ['Is a quick format safe before donating a PC?', 'No: the data can be recovered. Wipe it (overwrite or secure erase).'],
])}
${res([messer(1202, 'data-destruction', 'Data destruction'), nist('SpecialPublications/NIST.SP.800-88r2', 'SP 800-88 Rev. 2: Guidelines for Media Sanitization', 'The reference for clearing, purging and destroying media.')])}`,
  },
  {
    id: 'soho',
    title: '2.10 Securing a SOHO network',
    html: `${meta(['Given a scenario', 'Objective 2.10'])}
${ul([
  '<b>Change default passwords</b> on the router first: defaults are published online.',
  '<b>IP filtering</b>: allow or block traffic by address.',
  '<b>Firmware updates</b>: fix security holes.',
  '<b>Content filtering</b>: block categories of websites.',
  '<b>Physical placement</b>: in a secure place (a locked cabinet), centrally for good coverage.',
  '<b>UPnP</b> (Universal Plug and Play) lets devices open ports on the router by themselves: convenient for games, but malware can use it too. Disable it unless needed.',
  '<b>Screened subnet</b> (formerly DMZ): a separate zone for servers the internet must reach, so if one is hacked the inside network stays protected.',
  '<b>Secure management access</b>: manage the router only over HTTPS, from inside the network; turn off remote (WAN) management.',
  '<b>Wireless</b>: change the SSID from the default (it reveals the router model); disabling SSID broadcast hides it from casual view but not from attackers; use WPA3 or WPA2-AES; set up a separate <b>guest network</b> isolated from the main one.',
  '<b>Firewall</b>: disable unused ports; <b>port forwarding/mapping</b> sends a specific incoming port to one inside device (a game console or camera server): forward only what you need.',
])}
${check([
  ['A user wants to reach their home camera server from outside. What router setting?', 'Port forwarding of the camera’s port to its internal IP address (with a strong password, or better, a VPN).'],
  ['Does hiding the SSID secure a network?', 'Not really: the network is still easy to find with tools. Use strong encryption.'],
  ['Which router feature lets devices open ports automatically, and why disable it?', 'UPnP: malware can use it to open ports too.'],
])}
${res([messer(1202, 'securing-a-soho-network', 'Securing a SOHO network')])}`,
  },
  {
    id: 'browser',
    title: '2.11 Browser security',
    html: `${meta(['Given a scenario', 'Objective 2.11'])}
${ul([
  '<b>Download browsers</b> only from <b>trusted sources</b> (the vendor’s site); check the installer’s <b>hash</b> against the one published to make sure it hasn’t been tampered with.',
  '<b>Browser patching</b>: keep it updated (most update themselves).',
  '<b>Extensions and plug-ins</b>: install only from trusted sources (the official store); an extension can read everything on your pages. Remove the ones you don’t use.',
  '<b>Password managers</b>: built-in or separate, to create and store unique passwords.',
  '<b>Secure connections</b>: HTTPS with a valid certificate (the padlock); a certificate warning means the site may be fake or intercepted.',
  '<b>Settings</b>: pop-up blocker; clearing browsing data and the cache (fixes odd page behaviour); private-browsing mode (doesn’t keep history or cookies locally, but isn’t anonymous); sign-in and data synchronization across devices; ad blockers; proxy; <b>secure DNS</b> (DNS over HTTPS, so lookups can’t be read or altered on the way).',
  '<b>Browser feature management</b>: enable or disable plug-ins, extensions and features centrally (by policy in companies).',
])}
${check([
  ['A website suddenly shows old content after an update. What do you try?', 'Clear the browser cache (or a hard refresh).'],
  ['Does private browsing hide your activity from your employer or ISP?', 'No: it only stops the browser storing history and cookies on the device.'],
  ['How do you confirm a downloaded installer is genuine?', 'Compare its hash with the one the vendor publishes.'],
])}
${res([messer(1202, 'browser-security', 'Browser security')])}`,
  },
];

module.exports = {
  key: 'c2-security',
  title: 'Core 2 · 2 Security',
  subtitle: '28% of Core 2: security measures, Windows security, wireless, malware, attacks, malware removal, hardening, mobile, data destruction, SOHO networks and browsers',
  intro: '<p>Objectives 2.1–2.11 of 220-1202. The matching deck is <b>A+ 9 · Core 2 Security</b>.</p>',
  sections,
};
