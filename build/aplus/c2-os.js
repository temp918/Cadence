// A+ Core 2 · 1.0 Operating systems (28%): objectives 1.1–1.11.
'use strict';
const { table, key, warn, tip, check, steps, ul, meta, res } = require('../study/html');
const { messer, ms, wiki } = require('./common');

const sections = [
  {
    id: 'types',
    title: '1.1 Operating system types and filesystems',
    html: `${meta(['Explain', 'Objective 1.1'])}
<p>An operating system manages the hardware, runs programs and gives you a way to work with them. A+ covers four desktop systems (<b>Windows</b>, <b>Linux</b>, <b>macOS</b>, <b>ChromeOS</b>: a light, browser-centred OS from Google for Chromebooks) and three mobile ones (<b>iOS</b>, <b>iPadOS</b>, <b>Android</b>).</p>
${table(['Filesystem', 'Used by', 'Know this'], [
  ['NTFS (New Technology File System)', 'Windows', 'Permissions, encryption (EFS), compression, journaling, huge files and volumes. Read-only on macOS without extra software.'],
  ['ReFS (Resilient File System)', 'Windows Server, some Windows Pro for Workstations', 'Built for data integrity and very large storage; detects and repairs corruption. Not for the boot drive on clients.'],
  ['FAT32 (File Allocation Table 32)', 'Everything', 'Works on almost any device, but <b>no file larger than 4 GB</b> (Windows will only format it up to 32 GB). No permissions.'],
  ['exFAT (Extensible File Allocation Table)', 'Flash drives and SD cards (SDXC)', 'Like FAT32 without the 4 GB limit; read and written by Windows, macOS and most Linux. The best choice to share a big drive between Windows and Mac.'],
  ['ext4 (fourth extended filesystem)', 'Linux', 'The usual Linux default; journaling.'],
  ['XFS', 'Linux (default on Red Hat Enterprise Linux)', 'High-performance journaling filesystem for large files and volumes.'],
  ['APFS (Apple File System)', 'macOS, iOS, iPadOS', 'Apple’s modern filesystem, built for SSDs, with snapshots and built-in encryption.'],
])}
<h3>Vendor life cycle</h3>
<p>Every OS version reaches <b>end of life</b> (EOL): the maker stops security updates. Systems running it stay vulnerable forever after (Windows 10 support ended in October 2025, unless a business pays for Extended Security Updates). Phones stop getting updates when their maker stops supporting the model. Plan replacements before EOL.</p>
<p><b>Compatibility between operating systems</b>: files are mostly portable, but filesystems (NTFS read-only on a Mac), applications (a Windows .exe doesn’t run on macOS) and line endings or permissions can cause trouble.</p>
${check([
  ['A user can’t copy a 6 GB video onto a USB stick. Why, and what fixes it?', 'The stick is formatted FAT32, which can’t hold files over 4 GB. Reformat it as exFAT (or NTFS for Windows only).'],
  ['Which filesystem should a drive use to be read and written by both Windows and macOS?', 'exFAT.'],
  ['What’s the default filesystem on most Linux distributions, and on a Mac?', 'ext4 on Linux (XFS on Red Hat); APFS on a Mac.'],
])}
${res([messer(1202, 'operating-systems-overview', 'Operating systems overview'), messer(1202, 'file-systems', 'File systems')])}`,
  },
  {
    id: 'install',
    title: '1.2 Installing and upgrading an OS',
    html: `${meta(['Given a scenario', 'Objective 1.2'])}
<h3>Where to boot the installer from</h3>
${ul([
  '<b>USB</b> flash drive, <b>external</b> or hot-swappable drive, an <b>SSD/flash</b> drive: the usual way (the Media Creation Tool makes a bootable Windows USB).',
  '<b>Network</b> (PXE, preboot execution environment): the PC boots from a deployment server: good for many machines.',
  '<b>Internet-based</b>: downloaded from the vendor during installation or recovery (macOS Internet Recovery).',
  '<b>Internal hard drive (partition)</b>: an installer or recovery image stored on its own partition.',
  '<b>Multiboot</b>: several operating systems on one PC, chosen at start-up.',
])}
<h3>Types of installation</h3>
${table(['Type', 'What happens'], [
  ['Clean install', 'Wipe the drive (or a partition) and install fresh. Fastest, cleanest result, but apps and files must be reinstalled and restored.'],
  ['Upgrade (in-place)', 'Install the new version over the old one, keeping files, settings and apps.'],
  ['Image deployment', 'Copy a ready-made image (OS, apps, settings) to many PCs.'],
  ['Remote network installation', 'Install over the network from a server.'],
  ['Zero-touch deployment', 'A new PC is shipped straight to the user and sets itself up for the company when it first connects (for example Windows Autopilot with Intune).'],
  ['Recovery partition', 'A hidden partition with the factory image, to reset the PC.'],
  ['Repair installation', 'Reinstall Windows over itself to fix system files while keeping apps and data.'],
])}
<h3>Partitioning: MBR vs GPT</h3>
${table(['', 'MBR (master boot record)', 'GPT (GUID partition table)'], [
  ['Firmware', 'Legacy BIOS', 'UEFI (needed for Secure Boot; Windows 11 requires it)'],
  ['Largest disk', '2 TB', 'Effectively unlimited (zettabytes)'],
  ['Partitions', '4 primary (or 3 primary + 1 extended holding logical drives)', '128 in Windows'],
  ['Resilience', 'One copy of the partition table', 'A backup copy at the end of the disk, plus checksums'],
])}
<p><b>Drive format</b>: then each partition is formatted with a filesystem (NTFS for Windows). A quick format just writes a new empty filesystem; a full format also checks every sector for errors (and on modern Windows writes zeros over it).</p>
<h3>Before an upgrade</h3>
${ul([
  '<b>Back up</b> files and user preferences first.',
  '<b>Application and driver support</b>: will the apps and drivers work on the new version? Backward compatibility isn’t guaranteed.',
  '<b>Hardware compatibility</b>: does it meet the requirements (TPM 2.0 for Windows 11)? Are there <b>third-party drivers</b> needed during setup, such as a storage controller driver so the installer can even see the drive?',
  '<b>Feature updates</b>: Windows gets a new feature version yearly; each has its own support life. Check the <b>product life cycle</b>.',
])}
${check([
  ['A 4 TB disk shows only 2 TB usable. Why?', 'It’s partitioned MBR, which can address 2 TB. Convert it to GPT (backing up first).'],
  ['Windows setup can’t see the drive in a server with a RAID controller. What’s needed?', 'The controller’s storage driver, loaded during setup (a third-party driver).'],
  ['What’s the difference between a clean install and an in-place upgrade?', 'A clean install wipes the drive and starts fresh; an in-place upgrade keeps files, settings and apps.'],
])}
${res([messer(1202, 'installing-operating-systems', 'Installing operating systems'), messer(1202, 'upgrading-windows', 'Upgrading Windows'), wiki('GUID_Partition_Table', 'GUID Partition Table')])}`,
  },
  {
    id: 'editions',
    title: '1.3 Windows editions',
    html: `${meta(['Compare and contrast', 'Objective 1.3'])}
${table(['Feature', 'Home', 'Pro', 'Pro for Workstations', 'Enterprise'], [
  ['Join a domain (Active Directory)', 'No: workgroup only', 'Yes', 'Yes', 'Yes'],
  ['Group Policy Editor (gpedit.msc)', 'No', 'Yes', 'Yes', 'Yes'],
  ['BitLocker', 'No (only the simpler “device encryption” on some PCs)', 'Yes', 'Yes', 'Yes'],
  ['Host Remote Desktop (be connected to)', 'No (can connect out as a client)', 'Yes', 'Yes', 'Yes'],
  ['Most RAM', '128 GB', '2 TB', '6 TB', '6 TB'],
  ['Sold how', 'Retail and new PCs', 'Retail and new PCs', 'High-end workstations (ReFS, more CPUs, persistent memory)', 'Volume licensing for organizations (extra security and management features)'],
])}
<p>Windows 10 had Home, Pro, Pro for Workstations and Enterprise; Windows 11 is covered in Home, Pro and Enterprise. <b>N editions</b> are sold in Europe without built-in media apps (Media Player and related tech) to meet EU competition rules; the Media Feature Pack adds them back.</p>
<p><b>Domain vs workgroup</b>: in a <b>workgroup</b> each PC keeps its own user accounts (fine for a few PCs at home); in a <b>domain</b>, accounts, policies and security are managed centrally by Active Directory domain controllers.</p>
<h3>Windows 11 hardware requirements</h3>
${table(['Part', 'Minimum'], [['CPU', '1 GHz, 2 or more cores, 64-bit, on Microsoft’s supported list'], ['RAM', '4 GB'], ['Storage', '64 GB'], ['Firmware', 'UEFI, Secure Boot capable'], ['TPM', 'Version 2.0'], ['Display', 'Larger than 9 inches, 720p']])}
<p><b>Upgrade paths</b>: an <b>in-place upgrade</b> keeps everything but is only possible between supported editions and versions (Home to Pro: just enter a Pro key). Otherwise, a <b>clean install</b>.</p>
${check([
  ['A small business wants to join its PCs to a domain and use Group Policy. Which edition is the minimum?', 'Pro.'],
  ['A user on Windows 11 Home wants BitLocker. What do you do?', 'Upgrade to Pro (enter a Pro product key: an in-place edition upgrade).'],
  ['A PC fails the Windows 11 check but has a modern CPU. What two firmware settings should you check?', 'That the TPM (firmware TPM: Intel PTT or AMD fTPM) is enabled and that it boots in UEFI mode with Secure Boot capable.'],
])}
${res([messer(1202, 'an-overview-of-windows', 'An overview of Windows'), messer(1202, 'windows-features', 'Windows features'), ms('windows/whats-new/windows-11-requirements', 'Windows 11 requirements')])}`,
  },
  {
    id: 'tools',
    title: '1.4 Windows tools',
    html: `${meta(['Given a scenario', 'Objective 1.4', 'Know the .msc and .exe names'])}
${tip('Try them', '<p>Press <kbd>Win</kbd>+<kbd>R</kbd> and type any of the names below to open the tool. <kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>Esc</kbd> opens Task Manager.</p>')}
<h3>Task Manager</h3>
${table(['Tab', 'Use it to'], [['Processes', 'See what’s using CPU, memory, disk and network; end a frozen app'], ['Performance', 'Live graphs of CPU, memory, disk, network and GPU'], ['Startup apps', 'Stop programs from starting with Windows (speeds up boot)'], ['Users', 'See who’s signed in and what they’re running'], ['Services', 'Start and stop services']])}
<h3>Microsoft Management Console (MMC) snap-ins</h3>
${table(['Tool', 'Command', 'Use it to'], [
  ['Event Viewer', 'eventvwr.msc', 'Read logs: Application, Security, System. First stop for crashes and errors.'],
  ['Disk Management', 'diskmgmt.msc', 'Initialize, partition, format, assign letters, extend and shrink volumes.'],
  ['Task Scheduler', 'taskschd.msc', 'Run programs or scripts at set times or events.'],
  ['Device Manager', 'devmgmt.msc', 'See hardware; update, roll back or disable drivers. A yellow ! means a problem; a down arrow means disabled.'],
  ['Certificate Manager', 'certmgr.msc', 'View and manage the user’s certificates.'],
  ['Local Users and Groups', 'lusrmgr.msc', 'Create users, reset passwords, manage group membership (not in Home).'],
  ['Performance Monitor', 'perfmon.msc', 'Graph and log detailed counters over time, to find bottlenecks.'],
  ['Group Policy Editor', 'gpedit.msc', 'Set local policies: security, restrictions, settings (not in Home).'],
])}
<h3>Additional tools</h3>
${table(['Tool', 'Command', 'Use it to'], [
  ['System Information', 'msinfo32.exe', 'A full report of hardware, components and software.'],
  ['Resource Monitor', 'resmon.exe', 'See exactly which process is using CPU, memory, disk and network, in more detail than Task Manager.'],
  ['System Configuration', 'msconfig.exe', 'Choose the boot type: <b>safe boot</b>, diagnostic start-up; disable services.'],
  ['Disk Cleanup', 'cleanmgr.exe', 'Delete temporary files, old updates and the recycle bin to free space.'],
  ['Defragment and Optimize Drives', 'dfrgui.exe', 'Defragment hard drives; TRIM SSDs (never defragment an SSD).'],
  ['Registry Editor', 'regedit.exe', 'Edit the registry, Windows’ settings database. <b>Back up before changing</b>: mistakes can stop Windows booting.'],
])}
${check([
  ['An app crashed overnight. Where do you look for what happened?', 'Event Viewer (eventvwr.msc), in the Application log.'],
  ['How do you set Windows to start in safe mode at the next reboot?', 'System Configuration (msconfig) → Boot → Safe boot (or Shift+Restart → Troubleshoot → Startup Settings).'],
  ['A device shows a yellow exclamation mark. Which tool, and what might you do?', 'Device Manager: update, roll back or reinstall its driver.'],
  ['Which tool makes a new 1 TB disk usable?', 'Disk Management (diskmgmt.msc): initialize, partition, format.'],
])}
${res([messer(1202, 'task-manager', 'Task Manager'), messer(1202, 'the-microsoft-management-console', 'The Microsoft Management Console'), messer(1202, 'additional-windows-tools', 'Additional Windows tools')])}`,
  },
  {
    id: 'cli',
    title: '1.5 Windows command line',
    html: `${meta(['Given a scenario', 'Objective 1.5', 'Performance-based questions often use these'])}
<p>Open <b>Command Prompt</b> (or Terminal). Some commands need it <b>run as administrator</b>. Add <code>/?</code> to any command for its help: <code>ipconfig /?</code>.</p>
${table(['Command', 'Does', 'Example'], [
  ['cd', 'Change directory; <code>cd ..</code> goes up one level', '<code>cd C:\\Users\\Sam\\Documents</code>'],
  ['dir', 'List files and folders; <code>/a</code> shows hidden ones', '<code>dir /a</code>'],
  ['md', 'Make a directory', '<code>md Reports</code>'],
  ['rmdir', 'Remove a directory; <code>/s</code> with everything in it', '<code>rmdir /s OldStuff</code>'],
  ['robocopy', 'Robust copy: whole folder trees, resumes, keeps permissions, can mirror', '<code>robocopy C:\\Data E:\\Backup /e</code>'],
  ['chkdsk', 'Check a disk for filesystem errors; <code>/f</code> fixes them, <code>/r</code> also finds bad sectors and recovers what it can', '<code>chkdsk C: /f</code>'],
  ['format', 'Format a volume', '<code>format E: /fs:exfat</code>'],
  ['diskpart', 'Full disk partitioning from the command line (list disk, select disk, clean, create partition…)', '<code>diskpart</code>'],
  ['ipconfig', 'Show IP settings; <code>/all</code> everything incl. MAC and DNS; <code>/release</code> and <code>/renew</code> for DHCP; <code>/flushdns</code> clears the DNS cache', '<code>ipconfig /all</code>'],
  ['ping', 'Test whether a host answers, and how fast; <code>-t</code> keeps going', '<code>ping 192.168.1.1</code>'],
  ['tracert', 'List every router (hop) on the way to a host', '<code>tracert example.com</code>'],
  ['pathping', 'tracert plus packet loss at each hop, measured over time', '<code>pathping example.com</code>'],
  ['netstat', 'Show network connections and listening ports; <code>-a</code> all, <code>-n</code> numbers, <code>-b</code> which program', '<code>netstat -an</code>'],
  ['nslookup', 'Query DNS directly', '<code>nslookup example.com</code>'],
  ['net use', 'Map or remove a network drive', '<code>net use Z: \\\\server\\share</code>'],
  ['net user', 'List, create or change local user accounts (<code>/domain</code> for domain ones)', '<code>net user Sam *</code>'],
  ['hostname', 'Show the computer’s name', ''],
  ['whoami', 'Show the signed-in user (and <code>/groups</code>)', ''],
  ['winver', 'Show the Windows version and build in a window', ''],
  ['gpupdate', 'Apply Group Policy now; <code>/force</code> reapplies all', '<code>gpupdate /force</code>'],
  ['gpresult', 'Show which policies apply to the user and PC', '<code>gpresult /r</code>'],
  ['sfc', 'System File Checker: scan and repair protected Windows files', '<code>sfc /scannow</code>'],
])}
${tip('The classic network check', `${steps(['<code>ipconfig</code>: do I have an address? (169.254 = no DHCP)', '<code>ping</code> the default gateway: can I reach my router?', '<code>ping 8.8.8.8</code>: can I reach the internet?', '<code>ping</code> or <code>nslookup</code> a name: does DNS work?', '<code>tracert</code>: where does it stop?'])}`)}
${check([
  ['Which command shows a PC’s MAC address and DNS servers?', '<code>ipconfig /all</code>.'],
  ['Windows system files seem corrupt. Which command repairs them?', '<code>sfc /scannow</code> (run as administrator).'],
  ['You changed a Group Policy and want it applied now. Command?', '<code>gpupdate /force</code>.'],
  ['Which command copies a whole folder tree and can resume or mirror?', '<code>robocopy</code>.'],
  ['Which command shows which ports a PC is listening on?', '<code>netstat -a</code> (or <code>-an</code>).'],
])}
${res([messer(1202, 'windows-command-line-tools', 'Windows command-line tools'), messer(1202, 'the-windows-network-command-line', 'The Windows network command line'), ms('windows-server/administration/windows-commands/windows-commands', 'Windows commands reference')])}`,
  },
  {
    id: 'settings',
    title: '1.6 Windows settings and Control Panel',
    html: `${meta(['Given a scenario', 'Objective 1.6'])}
<p>Windows has two places for settings: the old <b>Control Panel</b> and the newer <b>Settings</b> app. Many things are in both.</p>
${table(['Control Panel applet', 'Use it to'], [
  ['Internet Options', 'Browser and system internet settings: proxy, security zones, certificates'],
  ['Devices and Printers', 'Add and manage printers and devices'],
  ['Programs and Features', 'Uninstall or repair programs; turn Windows features on or off'],
  ['Network and Sharing Center', 'Network status, adapter settings, sharing options'],
  ['System', 'Computer name, domain or workgroup, advanced system settings (performance, virtual memory, environment variables, remote settings)'],
  ['Windows Defender Firewall', 'Allow apps, advanced rules'],
  ['Mail', 'Outlook mail profiles'],
  ['Sound', 'Playback and recording devices'],
  ['User Accounts', 'Change account type and password'],
  ['Device Manager', 'Drivers and hardware'],
  ['Indexing Options', 'Which locations Windows Search indexes; rebuild the index if searches miss files'],
  ['Administrative Tools', 'Shortcuts to the MMC tools (in Windows 11 renamed Windows Tools)'],
  ['File Explorer Options', '<b>View</b>: show hidden files, <b>hide extensions of known file types</b> (turn this off to spot “invoice.pdf.exe”); <b>General</b>: open in one window or new ones, privacy'],
  ['Power Options', 'Power plans (Balanced, Power saver, High performance); <b>sleep</b> (RAM stays powered: quick to wake), <b>hibernate</b> (RAM saved to disk, power off), what closing the lid and the power button do, fast startup, USB selective suspend (powers down idle USB devices)'],
  ['Ease of Access', 'Accessibility: magnifier, narrator, high contrast, keyboard aids'],
])}
${table(['Settings app', 'Use it to'], [
  ['System', 'Display, sound, notifications, power, storage, about'],
  ['Devices / Bluetooth &amp; devices', 'Bluetooth, printers, mouse, USB'],
  ['Network and Internet', 'Wi-Fi, Ethernet, VPN, proxy, metered connection'],
  ['Personalization', 'Background, colours, lock screen, taskbar, Start'],
  ['Apps', 'Uninstall, default apps, startup apps'],
  ['Accounts', 'Microsoft account, sign-in options (Windows Hello), family, work or school access'],
  ['Time and Language', 'Date, time zone, region, language, typing'],
  ['Gaming', 'Game Mode, Game Bar, captures'],
  ['Privacy (Privacy &amp; security)', 'App permissions: location, camera, microphone; diagnostics'],
  ['Update and Security (Windows Update)', 'Updates, recovery, backup; security is in Windows Security'],
])}
${check([
  ['A user received “invoice.pdf” that’s really “invoice.pdf.exe”. Which setting would have shown that?', 'File Explorer Options → View → untick “Hide extensions for known file types”.'],
  ['What’s the difference between sleep and hibernate?', 'Sleep keeps RAM powered for a quick wake; hibernate saves RAM to disk and powers off completely.'],
  ['Windows Search no longer finds recently saved files. Which applet?', 'Indexing Options: check the locations and rebuild the index.'],
])}
${res([messer(1202, 'the-windows-control-panel', 'The Windows Control Panel'), messer(1202, 'windows-settings', 'Windows settings')])}`,
  },
  {
    id: 'networking',
    title: '1.7 Windows networking',
    html: `${meta(['Given a scenario', 'Objective 1.7'])}
${ul([
  '<b>Shared resources</b>: share a folder (right-click → Properties → Sharing) or printer; in a domain, use file servers. Reach a share by its <b>UNC path</b>: <code>\\\\server\\share</code> in File Explorer’s address bar.',
  '<b>Mapped drives</b>: give a share a drive letter (File Explorer → This PC → Map network drive, or <code>net use</code>); “Reconnect at sign-in” keeps it.',
  '<b>Firewall</b>: allow an app through Windows Defender Firewall, or create inbound/outbound rules for ports and programs in Advanced settings.',
  '<b>Client network configuration</b>: automatic (DHCP) or static: IP address, subnet mask, gateway and DNS servers, set in the adapter’s IPv4 properties or Settings.',
  '<b>Connections</b>: wired, wireless, <b>VPN</b> (Settings → Network → VPN: server, type, sign-in), and <b>WWAN/cellular</b> (built-in mobile broadband with a SIM or eSIM).',
  '<b>Proxy settings</b>: a proxy address and port, or an automatic configuration script, in Settings → Network → Proxy.',
  '<b>Public vs private network</b>: <b>public</b> hides the PC from others (for cafés, airports); <b>private</b> allows discovery and sharing (home or work you trust).',
  '<b>Metered connection</b>: tells Windows to limit background data (it holds back many updates and syncing): for mobile hotspots and capped plans.',
])}
${check([
  ['A laptop can’t see shared printers at home but works elsewhere. The network profile is set to Public. Fix?', 'Set the home network to Private, which turns on network discovery and sharing.'],
  ['How do you open a share called Finance on server FS01?', 'Type <code>\\\\FS01\\Finance</code> in File Explorer (or map it to a drive letter).'],
  ['A user on a hotspot used all their data on updates. What setting prevents this?', 'Mark the connection as metered.'],
])}
${res([messer(1202, 'windows-network-technologies', 'Windows network technologies'), messer(1202, 'windows-network-connections', 'Windows network connections'), messer(1202, 'windows-firewall', 'Windows Firewall'), messer(1202, 'windows-ip-address-configuration', 'Windows IP address configuration')])}`,
  },
  {
    id: 'macos',
    title: '1.8 macOS',
    html: `${meta(['Explain', 'Objective 1.8'])}
<h3>Installing and removing apps</h3>
${table(['File', 'What it is'], [['.dmg', 'A disk image: double-click to mount it, then usually drag the app into Applications'], ['.pkg', 'An installer package that runs a step-by-step installer'], ['.app', 'The application itself (really a folder bundle)']])}
<p>Or from the <b>App Store</b>. To uninstall, drag the app from Applications to the Trash (or use its own uninstaller); leftover settings live in the Library folders.</p>
<h3>System folders</h3>
${table(['Folder', 'Holds'], [['/Applications', 'Installed apps'], ['/Users', 'Each user’s home folder'], ['/Library', 'Settings and support files for all users'], ['/System', 'macOS itself (protected)'], ['/Users/<i>name</i>/Library', 'That user’s app settings, caches and support files (hidden by default)']])}
<h3>Features and tools</h3>
${table(['Feature', 'What it does'], [
  ['System Settings (System Preferences)', 'Displays, networks, printers and scanners, privacy, accessibility, Time Machine'],
  ['Time Machine', 'Built-in automatic backups to an external drive or network storage: hourly, daily, weekly'],
  ['Disk Utility', 'Partition, format, erase and repair (First Aid) drives'],
  ['FileVault', 'Full-disk encryption'],
  ['Terminal', 'The command line (zsh)'],
  ['Force Quit', 'End a frozen app: <kbd>⌘</kbd>+<kbd>Option</kbd>+<kbd>Esc</kbd>'],
  ['Mission Control, multiple desktops (Spaces)', 'See all windows; switch between desktops'],
  ['Keychain', 'Stores passwords, keys and certificates'],
  ['Spotlight', 'Search everything: <kbd>⌘</kbd>+<kbd>Space</kbd>'],
  ['iCloud', 'Apple’s cloud: Drive, iMessage, FaceTime, photos, sync across devices'],
  ['Gestures', 'Trackpad swipes and pinches for navigation'],
  ['Finder', 'The file manager'],
  ['Dock', 'The bar of apps and open windows'],
  ['Continuity', 'Work across Apple devices: Handoff, Universal Clipboard, AirDrop, phone calls on the Mac'],
])}
<p><b>Apple ID and corporate restrictions</b>: company Macs may be managed by MDM, limiting App Store use or personal Apple IDs. <b>Best practices</b>: backups (Time Machine), antivirus where policy requires it, installing updates and <b>Rapid Security Response</b> updates (small urgent security fixes Apple delivers between normal updates).</p>
${check([
  ['Which macOS feature encrypts the whole drive?', 'FileVault.'],
  ['A user downloaded a .dmg. What do they do with it?', 'Open it to mount the image, then drag the app into Applications (then eject the image).'],
  ['Which macOS tool makes scheduled backups to an external drive?', 'Time Machine.'],
])}
${res([messer(1202, 'macos-overview', 'macOS overview'), messer(1202, 'macos-system-preferences', 'macOS System Preferences'), messer(1202, 'macos-features', 'macOS features')])}`,
  },
  {
    id: 'linux',
    title: '1.9 Linux',
    html: `${meta(['Identify', 'Objective 1.9'])}
<p>Linux commands are <b>case-sensitive</b>. <code>man <i>command</i></code> shows any command’s manual.</p>
${table(['Command', 'Does', 'Example'], [
  ['ls', 'List files; <code>-l</code> long details, <code>-a</code> hidden too', '<code>ls -la</code>'],
  ['pwd', 'Print working directory: where am I?', ''],
  ['cd', 'Change directory', '<code>cd /var/log</code>'],
  ['mv', 'Move or rename', '<code>mv old.txt new.txt</code>'],
  ['cp', 'Copy; <code>-r</code> for folders', '<code>cp -r docs docs-backup</code>'],
  ['rm', 'Remove; <code>-r</code> folders. No recycle bin!', '<code>rm notes.txt</code>'],
  ['chmod', 'Change permissions (read 4, write 2, execute 1, for owner, group, others)', '<code>chmod 755 script.sh</code>'],
  ['chown', 'Change owner (and group)', '<code>chown sam:staff report.txt</code>'],
  ['grep', 'Find lines matching text', '<code>grep error /var/log/syslog</code>'],
  ['find', 'Find files by name, size, date…', '<code>find /home -name "*.pdf"</code>'],
  ['fsck', 'Check and repair a filesystem (unmounted)', '<code>fsck /dev/sdb1</code>'],
  ['mount', 'Attach a filesystem to a folder', '<code>mount /dev/sdb1 /mnt/usb</code>'],
  ['su', 'Switch user (to root if none given)', '<code>su -</code>'],
  ['sudo', 'Run one command as root (logged, needs your own password and permission)', '<code>sudo apt update</code>'],
  ['apt', 'Package manager on Debian/Ubuntu', '<code>sudo apt install nano</code>'],
  ['dnf', 'Package manager on Red Hat/Fedora', '<code>sudo dnf install nano</code>'],
  ['ip', 'Show and set network interfaces and addresses (replaces ifconfig)', '<code>ip addr</code>'],
  ['ping', 'Test reachability', '<code>ping -c 4 8.8.8.8</code>'],
  ['curl', 'Transfer data from a URL (test web servers, download)', '<code>curl -I https://example.com</code>'],
  ['dig', 'Query DNS', '<code>dig example.com MX</code>'],
  ['traceroute', 'List the hops to a host', '<code>traceroute example.com</code>'],
  ['cat', 'Show a file’s contents', '<code>cat /etc/hosts</code>'],
  ['top', 'Live view of processes and resource use', ''],
  ['ps', 'List processes', '<code>ps aux</code>'],
  ['du', 'Disk space used by files and folders', '<code>du -sh *</code>'],
  ['df', 'Free space on each filesystem', '<code>df -h</code>'],
  ['nano', 'A simple text editor in the terminal', '<code>nano notes.txt</code>'],
])}
${table(['File', 'Holds'], [
  ['/etc/passwd', 'User accounts (names, IDs, home folders, shells); readable by everyone, no passwords'],
  ['/etc/shadow', 'The hashed passwords; readable only by root'],
  ['/etc/hosts', 'Fixed name → IP mappings, checked before DNS'],
  ['/etc/fstab', 'Filesystems to mount at boot'],
  ['/etc/resolv.conf', 'Which DNS servers to use'],
])}
<p><b>OS components</b>: the <b>kernel</b> (the core that manages hardware and processes), the <b>bootloader</b> (usually GRUB) that loads it, and <b>systemd</b>, the first process, which starts and manages services (<code>systemctl</code>). The <b>root</b> account can do anything: use <code>sudo</code> for single tasks instead of logging in as root.</p>
${check([
  ['Which command shows free disk space on each mounted filesystem?', '<code>df -h</code>.'],
  ['Which file holds Linux password hashes?', '/etc/shadow.'],
  ['How do you install a package on Ubuntu?', '<code>sudo apt install <i>package</i></code>.'],
  ['What does <code>chmod 755 file</code> give?', 'Owner read, write and execute (7); group and others read and execute (5).'],
])}
${res([messer(1202, 'linux', 'Linux'), messer(1202, 'linux-commands-part-1', 'Linux commands, part 1'), messer(1202, 'linux-commands-part-2', 'Linux commands, part 2'), ['Practice', 'Linux Journey', 'linuxjourney.com', 'https://linuxjourney.com/', 'Free, gentle lessons with quizzes.']])}`,
  },
  {
    id: 'apps',
    title: '1.10 Installing applications',
    html: `${meta(['Given a scenario', 'Objective 1.10'])}
${table(['Check', 'Why it matters'], [
  ['32-bit vs 64-bit', 'A 64-bit app needs a 64-bit OS and CPU. 64-bit Windows runs 32-bit apps (they go in Program Files (x86)); 32-bit Windows can’t run 64-bit apps.'],
  ['Graphics: dedicated vs integrated', 'Integrated graphics share system RAM; a dedicated card has its own <b>VRAM</b>. CAD, video editing and games may require a dedicated card and a minimum of VRAM.'],
  ['RAM, CPU, storage', 'Meet the minimum (better, the recommended) RAM, CPU speed and cores, and free disk space.'],
  ['External hardware tokens', 'Some licensed software needs a USB key (dongle) plugged in to run.'],
  ['Application to OS compatibility', 'Is it made for this OS and version?'],
])}
<p><b>Distribution methods</b>: physical media (disc), a <b>mountable ISO</b> file (double-click to mount as a virtual drive), a downloadable package (.exe, .msi), or pushed by <b>image deployment</b> and management tools.</p>
<p><b>Impact of a new application</b>: on the <b>device</b> (performance, storage, security), the <b>network</b> (bandwidth, firewall ports), <b>operation</b> (support and training needed) and the <b>business</b> (licensing costs, compliance, downtime during rollout).</p>
${check([
  ['A 64-bit design app won’t install on an older PC. What do you check?', 'Whether the OS is 32-bit (System → About). A 64-bit app needs a 64-bit OS.'],
  ['A video-editing app needs 4 GB of VRAM. What does that imply?', 'A dedicated graphics card with at least 4 GB of its own memory.'],
])}
${res([messer(1202, 'installing-applications', 'Installing applications')])}`,
  },
  {
    id: 'cloud',
    title: '1.11 Cloud productivity tools',
    html: `${meta(['Given a scenario', 'Objective 1.11'])}
<p>Suites like Microsoft 365 and Google Workspace give <b>email</b>, <b>storage</b> (OneDrive, Google Drive: choose which folders sync, and whether files stay online-only or download), and <b>collaboration tools</b>: word processing, spreadsheets, presentations, videoconferencing and instant messaging (Teams, Meet), with several people editing the same file at once.</p>
${ul([
  '<b>Identity synchronization</b>: the company’s on-premises accounts (Active Directory) are synced to the cloud directory (Microsoft Entra ID, formerly Azure AD), so users sign in to cloud apps with the same username and password.',
  '<b>Licensing assignment</b>: each user is assigned a licence that decides which apps and services they get (for example, a Microsoft 365 E3 licence). A new user can’t use Outlook until a licence is assigned; an off-boarded user’s licence is removed and reused.',
])}
${check([
  ['A new hire can sign in to the portal but has no mailbox or Office apps. What’s missing?', 'A licence assigned to their account.'],
  ['What keeps cloud passwords the same as the network sign-in?', 'Identity synchronization between on-premises Active Directory and the cloud directory.'],
])}
${res([messer(1202, 'cloud-productivity-tools', 'Cloud productivity tools')])}`,
  },
];

module.exports = {
  key: 'c2-os',
  title: 'Core 2 · 1 Operating systems',
  subtitle: '28% of Core 2: OS types and filesystems, installing, Windows editions, tools, command line, settings and networking, macOS, Linux, apps and cloud tools',
  intro: '<p>Objectives 1.1–1.11 of 220-1202. The matching decks are <b>A+ 8 · Core 2 Operating systems</b> and <b>A+ 2 · Commands</b>.</p>',
  sections,
};
