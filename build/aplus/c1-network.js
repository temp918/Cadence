// A+ Core 1 · 2.0 Networking (23%): objectives 2.1–2.8.
'use strict';
const { table, key, warn, tip, check, steps, ul, meta, res, demo } = require('../study/html');
const { messer, cf, wiki, rfc } = require('./common');
const D = require('./diagrams');

const sections = [
  {
    id: 'ports',
    title: '2.1 Ports, protocols, TCP and UDP',
    html: `${meta(['Compare and contrast', 'Objective 2.1', 'Memorize this table'])}
<p>An IP address gets data to the right computer; a <b>port number</b> gets it to the right program on that computer. A web server listens on port 443, a mail server on 25, and so on. Each service also uses one of two transport protocols:</p>
${table(['', 'TCP (Transmission Control Protocol)', 'UDP (User Datagram Protocol)'], [
  ['Connection', 'Sets up a connection first (the three-way handshake)', 'None: just sends'],
  ['Reliability', 'Every segment is numbered and acknowledged; lost ones are re-sent; arrives in order', 'Best effort: no acknowledgements, no re-sending, no ordering'],
  ['Overhead', 'More (bigger headers, more back and forth)', 'Less: faster, lighter'],
  ['Good for', 'Web pages, email, file transfers, remote logins: anything that must arrive complete', 'DNS lookups, DHCP, streaming, voice and video calls, games: where speed matters more than a lost packet'],
])}
${demo(D.tcp, '<b>TCP’s three-way handshake</b> (SYN, SYN-ACK, ACK) opens the connection before any data moves, and every piece of data after it is acknowledged. UDP skips all of this and just sends.')}
${table(['Port', 'Protocol', 'TCP/UDP', 'What it does'], [
  ['20, 21', 'FTP (File Transfer Protocol)', 'TCP', 'Transfers files; 21 carries commands, 20 data (active mode). Sends passwords in clear text. Secure alternatives: SFTP (over SSH, port 22) or FTPS.'],
  ['22', 'SSH (Secure Shell)', 'TCP', 'Encrypted remote command line; also carries SFTP and SCP file transfers.'],
  ['23', 'Telnet', 'TCP', 'Old remote command line, <b>unencrypted</b>: replaced by SSH.'],
  ['25', 'SMTP (Simple Mail Transfer Protocol)', 'TCP', '<b>Sends</b> mail: from mail servers to mail servers (clients usually submit on 587 with encryption).'],
  ['53', 'DNS (Domain Name System)', 'UDP and TCP', 'Turns names into IP addresses. Lookups use UDP; zone transfers and large answers use TCP.'],
  ['67, 68', 'DHCP (Dynamic Host Configuration Protocol)', 'UDP', 'Hands out IP addresses: the server listens on 67, the client on 68.'],
  ['80', 'HTTP (Hypertext Transfer Protocol)', 'TCP', 'Web pages, unencrypted.'],
  ['110', 'POP3 (Post Office Protocol 3)', 'TCP', '<b>Downloads</b> mail to one device, usually removing it from the server. Secure version: 995.'],
  ['137–139', 'NetBIOS / NetBIOS over TCP/IP (NetBT)', 'UDP 137, 138; TCP 139', 'Old Windows name service (137), datagrams (138) and sessions (139), from before SMB ran straight over TCP.'],
  ['143', 'IMAP (Internet Message Access Protocol)', 'TCP', '<b>Reads</b> mail kept on the server, synced across devices. Secure version: 993.'],
  ['389', 'LDAP (Lightweight Directory Access Protocol)', 'TCP (and UDP)', 'Queries a directory such as Active Directory: users, groups, computers. Secure LDAPS: 636.'],
  ['443', 'HTTPS (HTTP Secure)', 'TCP (and UDP for HTTP/3)', 'Encrypted web traffic (TLS).'],
  ['445', 'SMB (Server Message Block) / CIFS', 'TCP', 'Windows file and printer sharing (\\\\server\\share).'],
  ['3389', 'RDP (Remote Desktop Protocol)', 'TCP (and UDP)', 'Remote Desktop: see and control a Windows desktop.'],
])}
${tip('Ways to remember', `${ul(['<b>Mail in pairs</b>: SMTP 25 sends; POP3 110 downloads; IMAP 143 syncs.', '<b>2x for remote access</b>: SSH 22 is the safe one, Telnet 23 the unsafe one.', '<b>The 4s</b>: 443 is secure web, 445 is SMB.', '<b>DHCP 67/68</b>: server 67, client 68 (the client is the one after).'])}`)}
${check([
  ['A user can browse the web but no longer receives new mail in a client set up with IMAP. Which port must be open to the server?', '143 (or 993 for IMAP over TLS).'],
  ['Which two protocols send passwords in clear text and should be replaced, and by what?', 'Telnet (23), replaced by SSH (22), and FTP (20/21), replaced by SFTP or FTPS. (HTTP on 80 too, by HTTPS on 443.)'],
  ['Why does DNS mostly use UDP?', 'A lookup is one small question and one small answer: setting up a TCP connection would take longer than the lookup. If no answer comes, the client simply asks again.'],
  ['Which port does Remote Desktop use?', '3389.'],
])}
${res([messer(1201, 'introduction-to-ip', 'Introduction to IP'), messer(1201, 'network-services', 'Network services'), cf('ddos/glossary/tcp-ip', 'What is TCP/IP?')])}`,
  },
  {
    id: 'wireless',
    title: '2.2 Wireless networking',
    html: `${meta(['Explain', 'Objective 2.2'])}
<h3>Frequency bands</h3>
${table(['Band', 'Range and walls', 'Channels', 'Notes'], [
  ['2.4 GHz', 'Longest range, best through walls', 'Few: only 3 that don’t overlap (1, 6, 11 in the US)', 'Crowded: neighbours, Bluetooth, microwaves, baby monitors all share it'],
  ['5 GHz', 'Shorter range', 'Many more', 'Faster and less crowded; some channels (DFS) must give way to radar'],
  ['6 GHz', 'Shortest range', 'The most, and the widest', 'Wi-Fi 6E and Wi-Fi 7 only; very little interference'],
])}
${demo(D.wifi24, '<b>Why 1, 6 and 11?</b> 2.4 GHz channels are numbered 5 MHz apart but each signal is about 20 MHz wide, so neighbours overlap and interfere. Only 1, 6 and 11 don’t. Pick whichever of them is least used nearby.', true)}
<p><b>Channel width</b>: bonding channels together (20, 40, 80, 160, and 320 MHz with Wi-Fi 7) carries more data but uses more of the band and is more prone to interference; 20 MHz is best on crowded 2.4 GHz. <b>Regulations</b>: each country decides which channels and how much power are allowed, so an access point must be set to the right country.</p>
<h3>The 802.11 standards</h3>
${table(['Standard', 'Name', 'Band', 'Top speed (theoretical)'], [
  ['802.11a', '', '5 GHz', '54 Mbps'],
  ['802.11b', '', '2.4 GHz', '11 Mbps'],
  ['802.11g', '', '2.4 GHz', '54 Mbps'],
  ['802.11n', 'Wi-Fi 4', '2.4 and 5 GHz', '600 Mbps (MIMO: several antennas at once)'],
  ['802.11ac', 'Wi-Fi 5', '5 GHz', 'About 6.9 Gbps (MU-MIMO: several devices at once)'],
  ['802.11ax', 'Wi-Fi 6 / 6E', '2.4 and 5 GHz (6E adds 6 GHz)', 'About 9.6 Gbps (OFDMA: shares each channel efficiently)'],
  ['802.11be', 'Wi-Fi 7', '2.4, 5 and 6 GHz', 'About 46 Gbps (320 MHz channels, multi-link)'],
])}
<p>Real speeds are a fraction of these. Devices fall back to the oldest standard both sides support.</p>
<h3>Other wireless</h3>
${ul([
  '<b>Bluetooth</b>: 2.4 GHz, short range, for a personal area network (PAN) of headsets, keyboards and the like.',
  '<b>NFC</b>: 13.56 MHz, a few centimetres; payments, badges, pairing.',
  '<b>RFID</b> (radio-frequency identification): a reader powers and reads small tags (most have no battery): stock tracking, toll tags, pet chips, access badges.',
])}
${check([
  ['A user on 2.4 GHz has a weak, slow connection in a busy apartment block. What two things might help?', 'Move to 5 or 6 GHz if the devices support it (less crowded), or pick the least used of channels 1, 6 and 11; a Wi-Fi analyzer shows which.'],
  ['Which Wi-Fi standards can use the 6 GHz band?', 'Wi-Fi 6E (802.11ax) and Wi-Fi 7 (802.11be).'],
  ['Which wireless technology tracks stock in a warehouse with small battery-less tags?', 'RFID.'],
])}
${res([messer(1201, 'wireless-network-technologies', 'Wireless network technologies'), wiki('IEEE_802.11', 'IEEE 802.11'), wiki('List_of_WLAN_channels', 'List of WLAN channels')])}`,
  },
  {
    id: 'services',
    title: '2.3 Services on the network',
    html: `${meta(['Summarize', 'Objective 2.3'])}
${table(['Server role', 'What it does'], [
  ['DNS server', 'Answers “what’s the IP address of this name?” (see 2.4).'],
  ['DHCP server', 'Hands out IP addresses and settings automatically.'],
  ['File share', 'Central storage for shared files (SMB on Windows, NFS on Linux).'],
  ['Print server', 'Holds the print queue and drivers for shared printers.'],
  ['Mail server', 'Sends (SMTP) and stores mail for users to fetch (IMAP, POP3).'],
  ['Syslog server', 'Collects log messages from many devices (routers, switches, servers) in one place, so problems and attacks can be spotted.'],
  ['Web server', 'Serves websites and web apps over HTTP and HTTPS.'],
  ['AAA server', '<b>Authentication</b> (who are you?), <b>authorization</b> (what may you do?) and <b>accounting</b> (what did you do?), usually with RADIUS or TACACS+.'],
  ['Database server', 'Stores and serves structured data for applications (SQL).'],
  ['NTP server', 'Network Time Protocol (UDP 123): keeps every device’s clock right, which logins (Kerberos), logs and certificates depend on.'],
])}
<h3>Internet appliances</h3>
${ul([
  '<b>Spam gateway</b>: filters incoming mail for spam, phishing and malware before it reaches the mail server.',
  '<b>UTM (unified threat management)</b>: one box that does firewall, intrusion prevention, antivirus, content filtering, VPN and more.',
  '<b>Load balancer</b>: spreads requests across several servers so none is overloaded, and steers around failed ones.',
  '<b>Proxy server</b>: makes requests on clients’ behalf: it can cache, filter content and hide the clients’ addresses.',
])}
<h3>Legacy, embedded and IoT</h3>
<p><b>SCADA</b> (supervisory control and data acquisition) systems run industrial equipment: power grids, water plants, factories. They’re often old, hard to patch and critical, so they’re kept on isolated networks. <b>IoT</b> devices (smart speakers, cameras, thermostats, bulbs) are convenient but often poorly secured: put them on their own network segment, change default passwords and keep their firmware updated.</p>
${check([
  ['Logins start failing across a domain and certificates show as invalid. Which service would you check?', 'NTP: when clocks drift too far apart, Kerberos logins and certificate checks fail.'],
  ['What does the second A in AAA stand for, and what does it decide?', 'Authorization: what an authenticated user is allowed to do.'],
  ['Which appliance spreads web traffic across several servers?', 'A load balancer.'],
])}
${res([messer(1201, 'network-services', 'Network services')])}`,
  },
  {
    id: 'config',
    title: '2.4 DNS, email security, DHCP, VLANs and VPNs',
    html: `${meta(['Explain', 'Objective 2.4'])}
<h3>How DNS works</h3>
${demo(D.dns, '<b>A DNS lookup.</b> Your PC asks one resolver; the resolver works down the tree, from the root servers to the .com servers to the domain’s own (authoritative) server, then answers and caches the result. (Addresses here are documentation examples.)')}
${table(['Record', 'Means', 'Example'], [
  ['A', 'Name → IPv4 address', '<code>www.example.com → 203.0.113.80</code>'],
  ['AAAA', 'Name → IPv6 address', '<code>www.example.com → 2001:db8::80</code>'],
  ['CNAME', 'Canonical name: this name is an alias of another name', '<code>shop.example.com → www.example.com</code>'],
  ['MX', 'Mail exchanger: which server takes this domain’s email (with a priority number; lowest tried first)', '<code>example.com MX 10 mail.example.com</code>'],
  ['TXT', 'Free text: used to prove domain ownership and to publish SPF, DKIM and DMARC', '<code>"v=spf1 include:_spf.example.net -all"</code>'],
])}
<h3>Stopping spoofed email: SPF, DKIM, DMARC</h3>
<p>Anyone can put any “From” address on an email. Three DNS records (all TXT records) let receiving servers check:</p>
${table(['', 'What it does', 'How'], [
  ['<b>SPF</b> (Sender Policy Framework)', 'Lists the servers allowed to send mail for the domain', 'The receiver checks the sending server’s IP against the list'],
  ['<b>DKIM</b> (DomainKeys Identified Mail)', 'Proves the message really came from the domain and wasn’t altered', 'The sending server signs each message; the public key to check it is in DNS'],
  ['<b>DMARC</b> (Domain-based Message Authentication, Reporting and Conformance)', 'Says what to do when SPF/DKIM fail, and asks for reports', 'Policy <code>p=none</code> (just report), <code>quarantine</code> (spam folder) or <code>reject</code>'],
])}
<h3>DHCP</h3>
${demo(D.dhcp, '<b>DHCP’s four steps, “DORA”</b>: Discover, Offer, Request, Acknowledge. The client has no address yet, so it starts by broadcasting.')}
${ul([
  '<b>Scope</b>: the range of addresses the server may hand out on a network (say 192.168.1.100–199), with the options that go with them: subnet mask, gateway, DNS servers.',
  '<b>Lease</b>: how long the client may keep the address. It tries to renew at half the lease time.',
  '<b>Reservation</b>: always give the same address to one device, identified by its MAC address (good for printers).',
  '<b>Exclusion</b>: addresses inside the scope the server must never hand out, because they’re set by hand on servers or routers.',
])}
<h3>VLANs and VPNs</h3>
<p>A <b>VLAN</b> (virtual LAN) splits one physical switch into several separate networks: guests, staff and phones can share the hardware but not see each other’s traffic. Traffic between VLANs has to go through a router or firewall. A <b>VPN</b> (virtual private network) builds an encrypted tunnel across the internet: a <b>remote-access VPN</b> connects one user to the office; a <b>site-to-site VPN</b> joins two offices’ networks.</p>
${check([
  ['Which DNS record tells the world where to deliver a domain’s email?', 'MX (mail exchanger).'],
  ['Mail from your domain is landing in recipients’ spam folders. Which three records should you check?', 'SPF, DKIM and DMARC (all published as TXT records).'],
  ['A network printer keeps changing address. What should you set up?', 'A DHCP reservation for its MAC address (or a static address excluded from the scope).'],
  ['What are the four DHCP messages, in order?', 'Discover, Offer, Request, Acknowledge (DORA).'],
])}
${res([messer(1201, 'dns-configuration', 'DNS configuration'), messer(1201, 'dhcp', 'DHCP'), messer(1201, 'vlans-and-vpns', 'VLANs and VPNs'), cf('dns/dns-records', 'DNS records'), cf('email-security/dmarc-dkim-spf', 'What are DMARC, DKIM and SPF?')])}`,
  },
  {
    id: 'hardware',
    title: '2.5 Networking hardware',
    html: `${meta(['Compare and contrast', 'Objective 2.5'])}
${table(['Device', 'What it does'], [
  ['Router', 'Connects <b>different networks</b> and forwards traffic between them by IP address: your home network to your ISP’s. A home “router” is usually a router, switch, access point, firewall and DHCP server in one box.'],
  ['Switch', 'Connects devices <b>within one network</b>, forwarding frames only to the port the destination MAC address is on. <b>Unmanaged</b>: plug and play, no settings. <b>Managed</b>: configurable: VLANs, port speeds, port security, mirroring, monitoring.'],
  ['Access point', 'Connects wireless devices to the wired network.'],
  ['Patch panel', 'Where the cables from the walls end, punched down at the back; short patch cables connect its front ports to the switch. Makes changes tidy.'],
  ['Firewall', 'Allows or blocks traffic by rules (addresses, ports, applications).'],
  ['Cable modem', 'Connects to the ISP over the coaxial cable-TV line (DOCSIS).'],
  ['DSL modem', 'Connects over a telephone line.'],
  ['ONT (optical network terminal)', 'Where the ISP’s fiber ends at your premises; converts light to Ethernet.'],
  ['NIC (network interface card)', 'The network port or Wi-Fi adapter in a device. Each has a <b>MAC address</b>: 48 bits, written like <code>3C:52:82:1A:9F:04</code>; the first half identifies the maker.'],
])}
<h3>Power over Ethernet (PoE)</h3>
<p>PoE sends power and data down the same network cable, so access points, cameras and phones need no power socket. The power comes from a <b>PoE switch</b>, or from a <b>PoE injector</b> placed between an ordinary switch and the device.</p>
${table(['Standard', 'Name', 'Power at the switch port'], [['802.3af', 'PoE', '15.4 W'], ['802.3at', 'PoE+', '30 W'], ['802.3bt', 'PoE++ (Type 3 / Type 4)', '60 W / 90 W']])}
${check([
  ['Which device forwards traffic between your LAN and the internet?', 'A router.'],
  ['You need VLANs. Will an unmanaged switch do?', 'No: VLANs need a managed switch.'],
  ['A ceiling access point needs power but there’s no socket and the switch isn’t PoE. What do you add?', 'A PoE injector between the switch and the access point.'],
])}
${res([messer(1201, 'network-devices', 'Network devices')])}`,
  },
  {
    id: 'addressing',
    title: '2.6 IP addressing for a small office',
    html: `${meta(['Given a scenario', 'Objective 2.6'])}
<p>Every device on an IP network needs four settings: an <b>IP address</b>, a <b>subnet mask</b>, a <b>default gateway</b> and <b>DNS servers</b>. They come from DHCP (<b>dynamic</b>) or are typed in (<b>static</b>: servers, printers, routers).</p>
<h3>IPv4</h3>
<p>32 bits, written as four numbers from 0 to 255: <code>192.168.1.20</code>. Some ranges are <b>private</b>, for use inside any home or business and never routed on the internet:</p>
${table(['Private range', 'CIDR', 'Typically'], [['10.0.0.0 – 10.255.255.255', '10.0.0.0/8', 'Large companies'], ['172.16.0.0 – 172.31.255.255', '172.16.0.0/12', 'Medium networks'], ['192.168.0.0 – 192.168.255.255', '192.168.0.0/16', 'Homes and small offices']])}
<p>Everything else (apart from a few special ranges) is <b>public</b>. A home gets one public address from its ISP, and the router shares it among all the private ones with NAT:</p>
${demo(D.nat, '<b>NAT (network address translation)</b>: on the way out, the router swaps the laptop’s private address for its own public one and notes the swap; replies come back to the router, which swaps it back.')}
<h3>The subnet mask and the gateway</h3>
<p>The mask says which part of an address is the <b>network</b> and which is the <b>host</b>. With mask <code>255.255.255.0</code> (/24, 24 one-bits), the first three numbers are the network: <code>192.168.1.20</code> and <code>192.168.1.77</code> are on the same network and talk directly; <code>192.168.2.5</code> is on a different one, so traffic for it goes to the <b>default gateway</b> (the router, often <code>192.168.1.1</code>).</p>
${table(['', 'Decimal', 'Binary'], [
  ['Address', '192.168.1.20', '11000000.10101000.00000001.00010100'],
  ['Mask /24', '255.255.255.0', '11111111.11111111.11111111.00000000'],
  ['Network (address AND mask)', '192.168.1.0', '11000000.10101000.00000001.00000000'],
])}
<p>A /24 has 256 addresses, of which 254 can be used (the first is the network itself, the last the broadcast address).</p>
<h3>APIPA</h3>
<p>If a Windows (or Mac) device asks for DHCP and gets no answer, it gives itself an <b>APIPA</b> (automatic private IP addressing) address in <code>169.254.0.0/16</code>. It can talk only to other APIPA devices on the same network, never the internet. <b>169.254.x.x = DHCP failed</b>: check the cable or Wi-Fi connection, then the DHCP server.</p>
<h3>IPv6</h3>
<p>128 bits, written as eight groups of four hex digits: <code>2001:0db8:0000:0000:0000:ff00:0042:8329</code>. Leading zeros in a group can go (<code>db8</code>, <code>0</code>), and one run of all-zero groups can become <code>::</code>, giving <code>2001:db8::ff00:42:8329</code>. Every IPv6 interface also has a <b>link-local</b> address starting <code>fe80::</code> (IPv6’s counterpart of APIPA, but always present). IPv6 has no need for NAT: there are enough addresses for everything. The loopback is <code>::1</code> (IPv4: <code>127.0.0.1</code>).</p>
${check([
  ['A PC shows 169.254.33.7 and can’t reach anything. What happened?', 'It got no answer from a DHCP server and gave itself an APIPA address. Check its connection, then the DHCP server.'],
  ['Is 172.20.5.9 private or public?', 'Private: it’s inside 172.16.0.0–172.31.255.255.'],
  ['A PC can reach printers on its own network but no websites, and ping 8.8.8.8 fails. Which setting is likely wrong?', 'The default gateway (it can’t leave its own network).'],
  ['Shorten 2001:0db8:0000:0000:0000:0000:0000:0001.', '2001:db8::1.'],
])}
${res([messer(1201, 'ipv4-and-ipv6', 'IPv4 and IPv6'), messer(1201, 'assigning-ip-addresses', 'Assigning IP addresses'), cf('network-layer/what-is-a-subnet', 'What is a subnet?'), rfc(1918, 'Address Allocation for Private Internets'), rfc(3927, 'Dynamic Configuration of IPv4 Link-Local Addresses', 'The standard behind APIPA.')])}`,
  },
  {
    id: 'types',
    title: '2.7 Internet connections and network types',
    html: `${meta(['Compare and contrast', 'Objective 2.7'])}
${table(['Connection', 'How it works', 'Strengths and weaknesses'], [
  ['Fiber', 'Light down glass fiber to an ONT', 'Fastest, often the same speed up and down; not available everywhere'],
  ['Cable', 'The cable-TV coax line and a cable modem (DOCSIS)', 'Fast down, slower up; bandwidth is shared with the neighbourhood'],
  ['DSL', 'Over a telephone line', 'Slower, and the further from the exchange, the slower; ADSL is faster down than up'],
  ['Satellite', 'A dish to a satellite', 'Works almost anywhere. Geostationary satellites are 36,000 km up: high latency (about 600 ms), bad for calls and games. Low-orbit services (such as Starlink) are far quicker'],
  ['Cellular', '4G/5G from mobile networks, to a phone, hotspot or fixed router', 'Available widely; may have data caps; speed varies with signal'],
  ['WISP (wireless ISP)', 'An antenna on your building aimed at the provider’s tower', 'Common in rural areas; needs line of sight; weather can affect it'],
])}
${table(['Network type', 'Covers'], [
  ['PAN (personal area network)', 'One person’s devices: phone, watch, earbuds (Bluetooth)'],
  ['LAN (local area network)', 'One building or home'],
  ['WLAN (wireless LAN)', 'A LAN over Wi-Fi'],
  ['MAN (metropolitan area network)', 'A city or campus'],
  ['WAN (wide area network)', 'Countries and continents; the internet is the biggest'],
  ['SAN (storage area network)', 'A dedicated network giving servers fast block-level access to shared storage (Fibre Channel, iSCSI)'],
])}
${check([
  ['A remote cabin user complains video calls lag badly on satellite internet. Why?', 'Geostationary satellite has high latency (the signal goes about 36,000 km up and back). A low-orbit service, cellular or a WISP may do better.'],
  ['What’s the difference between a SAN and a NAS?', 'A SAN is a network that gives servers block-level storage (it looks like a local disk); a NAS is a single storage box sharing files over the normal network.'],
])}
${res([messer(1201, 'internet-connection-types', 'Internet connection types'), messer(1201, 'network-types', 'Network types')])}`,
  },
  {
    id: 'tools',
    title: '2.8 Networking tools',
    html: `${meta(['Explain', 'Objective 2.8'])}
${table(['Tool', 'Use it to'], [
  ['Cable stripper', 'Remove the outer jacket of a cable without nicking the wires inside.'],
  ['Crimper', 'Attach an RJ45 (or RJ11) plug to the end of a cable, pressing its pins into the wires.'],
  ['Punchdown tool', 'Push wires into the slots of a patch panel, keystone jack or punchdown block (110 or Krone), trimming the excess.'],
  ['Cable tester', 'Check a cable’s wiring: continuity, the right pin order (wire map), opens, shorts and crossed pairs.'],
  ['Toner probe', 'Find which cable is which: a tone generator on one end, and a probe that beeps near the right cable at the other (in a bundle or at a patch panel).'],
  ['Loopback plug', 'Test a port by wiring its send pins back to its receive pins, so it hears its own signal.'],
  ['Wi-Fi analyzer', 'See nearby networks, their channels and signal strength: to choose a channel and find dead spots and interference.'],
  ['Network tap', 'Copy all traffic on a link to a monitoring device, without disturbing it.'],
])}
${check([
  ['Forty unlabeled cables end at a patch panel. How do you find the one from office 12?', 'Put a tone generator on the cable at office 12 and use the probe at the panel.'],
  ['Which tool do you need to terminate cables on a patch panel?', 'A punchdown tool.'],
])}
${res([messer(1201, 'network-tools', 'Network tools')])}`,
  },
];

module.exports = {
  key: 'c1-network',
  title: 'Core 1 · 2 Networking',
  subtitle: '23% of Core 1: ports and protocols, Wi-Fi, network services, DNS and DHCP, hardware, IP addressing, connection types and tools',
  intro: '<p>Objectives 2.1–2.8 of 220-1201. The matching decks are <b>A+ 1 · Ports and protocols</b> and <b>A+ 4 · Core 1 Networking</b>.</p>',
  sections,
};
