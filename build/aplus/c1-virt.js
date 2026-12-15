// A+ Core 1 · 4.0 Virtualization and cloud computing (11%): objectives 4.1–4.2.
'use strict';
const { table, key, warn, check, ul, meta, res, demo } = require('../study/html');
const { messer, nist } = require('./common');
const D = require('./diagrams');

const sections = [
  {
    id: 'virtualization',
    title: '4.1 Virtualization',
    html: `${meta(['Explain', 'Objective 4.1'])}
<p>A <b>virtual machine</b> (VM) is a whole computer simulated in software: it has its own virtual CPU, RAM, disk and network card, and runs its own operating system, while sharing one physical machine with other VMs. The software that creates and runs them is the <b>hypervisor</b>.</p>
${demo(D.hypervisors, '<b>Type 1 and type 2 hypervisors.</b> A type 1 hypervisor is the operating system of the server itself; a type 2 runs as an application on Windows, macOS or Linux.', true)}
<h3>What VMs are for</h3>
${table(['Purpose', 'Example'], [
  ['Sandbox', 'Open a suspicious file or test malware in a VM that can be thrown away, isolated from the real system.'],
  ['Test and development', 'Try an update, a script or new software on a copy before touching real machines; snapshots let you roll back in seconds.'],
  ['Application virtualization', 'Run an app isolated from the OS, or streamed from a server, without installing it normally.'],
  ['Legacy software and OS', 'Keep an old program running on the old OS it needs (say Windows 7), inside a VM.'],
  ['Cross-platform virtualization', 'Run Linux on a Windows PC, or Windows on a Mac.'],
])}
<h3>What VMs need</h3>
${ul([
  '<b>Hardware</b>: a CPU with virtualization support turned on in the UEFI (Intel VT-x or AMD-V), enough RAM and CPU cores for the host and every VM at once.',
  '<b>Storage</b>: each VM’s disk is a file on the host. Thin provisioning grows the file as needed; thick reserves it all up front. Snapshots take extra space.',
  '<b>Network</b>: VMs connect through a virtual switch: <b>bridged</b> (on the real network like any PC), <b>NAT</b> (share the host’s address), or <b>internal / host-only</b> (only each other and the host).',
  '<b>Security</b>: patch the hypervisor and every guest OS like real machines; isolate VMs from each other; watch for “VM sprawl” (forgotten, unpatched VMs); a VM escape attack breaks out of a VM into the host.',
])}
<h3>Desktops and containers</h3>
<p><b>VDI</b> (virtual desktop infrastructure) runs users’ desktops as VMs in a data centre; people connect from any device, and IT manages everything in one place. A <b>container</b> (Docker, for example) packages an application with exactly the libraries it needs, but shares the host’s operating system kernel instead of running its own OS: much lighter than a VM, starting in seconds.</p>
${table(['', 'Virtual machine', 'Container'], [['Contains', 'A whole operating system', 'An app and its dependencies'], ['Size and start-up', 'Gigabytes; boots in tens of seconds', 'Megabytes; starts in about a second'], ['Isolation', 'Strong: separate kernel', 'Lighter: shared kernel'], ['Runs a different OS?', 'Yes', 'No: same kind of kernel as the host']])}
${check([
  ['VirtualBox won’t start any 64-bit VM on a new PC. What do you check first?', 'That virtualization support (VT-x/AMD-V) is enabled in the UEFI/BIOS.'],
  ['Which hypervisor type does a data centre use, and why?', 'Type 1: it runs directly on the hardware with no host OS in the way, so it’s faster and more secure.'],
  ['What’s the main difference between a container and a VM?', 'A container shares the host’s kernel and holds only an app and its dependencies; a VM runs a whole OS of its own.'],
])}
${res([messer(1201, 'virtualization-concepts', 'Virtualization concepts'), messer(1201, 'virtualization-services', 'Virtualization services'), ['Read', 'What is a hypervisor?', 'Red Hat', 'https://www.redhat.com/en/topics/virtualization/what-is-a-hypervisor', ''], ['Read', 'What is a container?', 'Docker', 'https://www.docker.com/resources/what-container/', '']])}`,
  },
  {
    id: 'cloud',
    title: '4.2 Cloud computing',
    html: `${meta(['Summarize', 'Objective 4.2'])}
<h3>Deployment models: whose cloud?</h3>
${table(['Model', 'Means'], [
  ['Public cloud', 'A provider’s shared infrastructure, open to anyone who pays (Microsoft Azure, Amazon Web Services, Google Cloud).'],
  ['Private cloud', 'Cloud-style infrastructure for one organization only, in its own data centre or hosted for it.'],
  ['Hybrid cloud', 'A mix of private and public, working together (say sensitive data private, web front end public).'],
  ['Community cloud', 'Shared by several organizations with the same needs, such as government agencies or hospitals with the same compliance rules.'],
])}
<h3>Service models: who manages what?</h3>
${table(['', 'On-premises', 'IaaS', 'PaaS', 'SaaS'], [
  ['Applications and data', 'You', 'You', 'You', 'Provider (you just use it and own your data)'],
  ['Runtime and middleware', 'You', 'You', 'Provider', 'Provider'],
  ['Operating system', 'You', 'You', 'Provider', 'Provider'],
  ['Virtualization, servers, storage, network', 'You', 'Provider', 'Provider', 'Provider'],
  ['Example', 'Your own server room', 'Azure virtual machines, Amazon EC2', 'Azure App Service, Google App Engine', 'Microsoft 365, Gmail, Salesforce'],
])}
${key('A way to remember', '<p><b>I</b>aaS gives you the <b>infrastructure</b> (a virtual server to build on); <b>P</b>aaS a <b>platform</b> to run your code on; <b>S</b>aaS finished <b>software</b>. The acronym list also names <b>FaaS</b> (function as a service: run single functions on demand, “serverless”) and <b>XaaS</b> (anything as a service).</p>')}
<h3>Cloud characteristics</h3>
${table(['Characteristic', 'Means'], [
  ['Shared vs dedicated resources', 'Most cloud runs many customers on shared hardware; dedicated hosts (at a higher price) give you hardware of your own, for licensing or compliance.'],
  ['Metered utilization', 'You pay for what you use: by the hour, gigabyte or request. That includes <b>ingress and egress</b>: data going in is usually free, data coming out is charged.'],
  ['Elasticity', 'Resources grow and shrink automatically with demand: more servers for a sale, fewer at night.'],
  ['Availability', 'Built in redundancy across zones and regions, promised in an SLA as a percentage (99.99% allows under an hour of downtime a year).'],
  ['File synchronization', 'Files kept the same on every device through cloud storage (OneDrive, Google Drive, iCloud).'],
  ['Multitenancy', 'Many customers (tenants) share the same infrastructure, each kept logically separate from the others.'],
])}
${check([
  ['A company wants to rent virtual servers and manage their operating systems itself. Which service model?', 'IaaS.'],
  ['Which model is Microsoft 365?', 'SaaS.'],
  ['A cloud bill jumps after a large data export to on-premises. Which characteristic explains it?', 'Metered utilization of egress: data leaving the cloud is charged.'],
  ['Several hospitals share a cloud built to the same health-data regulations. Which deployment model?', 'Community cloud.'],
])}
${res([messer(1201, 'cloud-models', 'Cloud models'), messer(1201, 'cloud-characteristics', 'Cloud characteristics'), nist('Legacy/SP/nistspecialpublication800-145', 'SP 800-145: The NIST Definition of Cloud Computing', 'The short paper that defined these models.')])}`,
  },
];

module.exports = {
  key: 'c1-virt',
  title: 'Core 1 · 4 Virtualization and cloud',
  subtitle: '11% of Core 1: virtual machines, hypervisors, containers, and cloud models and characteristics',
  intro: '<p>Objectives 4.1–4.2 of 220-1201. The matching deck is <b>A+ 6 · Core 1 Virtualization and cloud</b>.</p>',
  sections,
};
