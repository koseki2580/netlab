import type { Catalog } from '../../types';

export const learning: Catalog = {
  // Shared drill chrome
  'learning.drill.loadError.heading': 'This exercise could not be loaded.',
  'learning.drill.loadError.body':
    'The download failed — often a lost connection or a page left open across a deploy.',
  'learning.drill.loadError.retry': 'Try again',
  'learning.drill.correct': '✓ Correct',
  'learning.drill.incorrect': '✗ Not quite — answer: {{expected}}',
  'learning.drill.check': 'Check',
  'learning.drill.next': 'Next question',
  'learning.drill.seeResults': 'See results',
  'learning.drill.practiceAgain': 'Practice again',
  'learning.drill.sessionComplete': 'Session complete',
  'learning.drill.progress': 'Question {{current}} / {{total}}',

  // Subnetting drill
  'learning.subnet.title': 'Subnetting Practice',
  'learning.subnet.primer.title': 'New to subnetting? Start here',
  'learning.subnet.primer.rule24':
    'With /24 (mask 255.255.255.0) the first 3 numbers are the network and the last number is the device. If the network part matches, the addresses are on the same network. For example, 192.168.1.10 and 192.168.1.20 are on the same network; 192.168.2.10 is on a different one.',
  'learning.subnet.primer.rule16':
    'With /16 (mask 255.255.0.0) the first 2 numbers are the network and the last 2 are the device. For example, 10.1.5.7 and 10.1.200.3 are on the same network.',
  'learning.subnet.primer.bitsLead': 'Going further (in bits)',
  'learning.subnet.primer.body':
    'A subnet splits an address into a network part (the prefix, e.g. /24) and a host part. The network address has all host bits 0; the broadcast has them all 1. Usable hosts = 2^(host bits) − 2 (network and broadcast are not assignable). The mask marks the network bits with 1s, so /24 = 255.255.255.0.',
  'learning.subnet.answerLabel': 'Your answer',
  'learning.subnet.mastered': 'Mastered',
  'learning.subnet.review': 'Review these next',
  'learning.subnet.placeholder.prefix': 'e.g. /24',
  'learning.subnet.placeholder.count': 'e.g. 254',
  'learning.subnet.placeholder.address': 'e.g. 192.168.1.0',
  'learning.subnet.placeholder.mask': 'e.g. 255.255.255.0',
  'learning.subnet.kind.networkAddress': 'Network address',
  'learning.subnet.kind.broadcastAddress': 'Broadcast address',
  'learning.subnet.kind.subnetMask': 'Subnet mask',
  'learning.subnet.kind.prefixFromMask': 'Prefix from mask',
  'learning.subnet.kind.usableHostCount': 'Usable host count',
  'learning.subnet.kind.firstUsableHost': 'First usable host',
  'learning.subnet.kind.lastUsableHost': 'Last usable host',
  'learning.subnet.kind.containsHost': 'Host membership',
  'learning.subnet.prompt.networkAddress': 'What is the network address of {{cidr}}?',
  'learning.subnet.prompt.broadcastAddress': 'What is the broadcast address of {{cidr}}?',
  'learning.subnet.prompt.subnetMask':
    'What is the subnet mask (dotted decimal) for a /{{prefix}} network?',
  'learning.subnet.prompt.prefixFromMask':
    'What prefix length (/n) does the subnet mask {{mask}} represent?',
  'learning.subnet.prompt.usableHostCount': 'How many usable hosts are in {{cidr}}?',
  'learning.subnet.prompt.firstUsableHost': 'What is the first usable host of {{cidr}}?',
  'learning.subnet.prompt.lastUsableHost': 'What is the last usable host of {{cidr}}?',
  'learning.subnet.prompt.containsHost': 'Is the host {{probe}} part of the subnet {{cidr}}?',
  'learning.subnet.answer.yes': 'Yes',
  'learning.subnet.answer.no': 'No',
  'learning.subnet.and.title': 'The AND, bit by bit',
  'learning.subnet.and.octet':
    'The mask cuts the {{position}} number. Work it out: write the result row, one bit at a time.',
  'learning.subnet.and.host': 'Host {{value}}',
  'learning.subnet.and.mask': 'Mask {{value}}',
  'learning.subnet.and.column.bit': 'Bit',
  'learning.subnet.and.column.host': 'Host',
  'learning.subnet.and.column.mask': 'Mask',
  'learning.subnet.and.answerRow': 'Your result',
  'learning.subnet.and.cell': 'Bit {{index}} of the result: {{value}}',
  'learning.subnet.and.empty': 'not set',
  'learning.subnet.and.tapHint': 'Tap a cell: 1, tap again: 0.',
  'learning.subnet.and.check': 'Check the bits',
  'learning.subnet.and.result':
    '{{hostValue}} ({{host}}) AND {{maskValue}} ({{mask}}) = {{result}} = {{value}}',
  'learning.subnet.and.rest':
    'Numbers before it are copied (mask 255); numbers after it become 0 (mask 0).',
  'learning.subnet.and.allRight': 'Every bit is right.',
  'learning.subnet.and.someWrong':
    '{{count}} of 8 bits differ. A result bit is 1 only where both bits above it are 1.',
  'learning.subnet.and.position.octet1': 'first',
  'learning.subnet.and.position.octet2': 'second',
  'learning.subnet.and.position.octet3': 'third',
  'learning.subnet.and.position.octet4': 'fourth',
  'learning.subnet.explain.networkAddress':
    'AND the host with the mask {{mask}} to clear the host bits.',
  'learning.subnet.explain.broadcastAddress':
    'Set every host bit: network OR the wildcard {{wildcard}}.',
  'learning.subnet.explain.subnetMask':
    '/{{prefix}} turns on the {{prefix}} highest bits → {{mask}}.',
  'learning.subnet.explain.prefixFromMask':
    '{{mask}} is {{prefix}} contiguous 1-bits, so /{{prefix}}.',
  'learning.subnet.explain.usableHostCount': '2^(32-{{prefix}}) - 2 = {{count}} usable hosts.',
  'learning.subnet.explain.firstUsableHost': 'One above the network {{network}}.',
  'learning.subnet.explain.lastUsableHost': 'One below the broadcast {{broadcast}}.',
  'learning.subnet.explain.containsHostInside': '{{probe}} falls within {{network}}–{{broadcast}}.',
  'learning.subnet.explain.containsHostOutside': '{{probe}} is outside {{network}}–{{broadcast}}.',

  // Subnet visual
  'learning.visual.caption': '{{cidr}} — {{total}} addresses, {{usable}} usable',
  'learning.visual.network': 'network {{address}}',
  'learning.visual.hosts': 'hosts {{first}} – {{last}}',
  'learning.visual.broadcast': 'broadcast {{address}}',

  // Routing drills (text + on-canvas)
  'learning.route.title': 'Routing Decision',
  'learning.route.visualTitle': 'Routing Decision — on the network',
  'learning.route.primer.title': 'New to routing tables? Start here',
  'learning.route.primer.body':
    'A destination can match several routes at once — a default route, a summary prefix, and a specific subnet. The router always forwards via the most specific match: the one with the longest prefix (largest /n). Table order and the other routes do not matter — only which subnet most tightly contains the destination.',
  'learning.route.visualPrimer.title': 'How to answer',
  'learning.route.visualPrimer.body':
    'R1 sits in the middle; each neighbor router is one of its next-hops. Read the routing table, find the most specific route that contains the destination (longest prefix wins), then click that neighbor on the network — or use the answer buttons below the canvas.',
  'learning.route.prompt':
    'A packet is destined for {{dst}}. Which next-hop does the router choose?',
  'learning.route.explain.matched':
    'Which routes contain {{dst}}? {{rows}}. Longest matching prefix: /{{prefix}} — {{destination}} → {{nextHop}}.',
  'learning.route.row.match': '{{destination}} ✓',
  'learning.route.row.miss': '{{destination}} ✗ ({{octet}} {{routeValue}} ≠ {{destinationValue}})',
  'learning.route.row.separator': ', ',
  'learning.route.row.matchCell': '✓ contains it',
  'learning.route.row.missCell': '✗ {{octet}} {{routeValue}} ≠ {{destinationValue}}',
  'learning.route.row.winner': 'longest match',
  'learning.route.octet.first': '1st octet',
  'learning.route.octet.second': '2nd octet',
  'learning.route.octet.third': '3rd octet',
  'learning.route.octet.fourth': '4th octet',
  'learning.route.table.match': 'Contains {{dst}}?',
  'learning.route.explain.dropped': 'No route matches {{dst}}, so the packet is dropped.',
  'learning.route.table.caption': 'Routing table',
  'learning.route.table.destination': 'Destination',
  'learning.route.table.nextHop': 'Next-hop',
  'learning.route.answerLabel': 'Chosen next-hop',
  'learning.route.placeholder': 'next-hop, e.g. 192.0.2.3',
  'learning.route.answerGroup': 'Answer by next-hop',
  'learning.route.summary.lesson':
    'Routers always pick the most specific matching route — the longest prefix — regardless of how the table is ordered.',

  // Packet journey (predict-then-observe)
  'learning.journey.title': 'Packet Journey — predict, then watch',
  'learning.journey.primer.title': 'How this works',
  'learning.journey.primer.body':
    'A real packet is about to cross this network, simulated by the actual netlab engine. At every router you predict where it goes next — click the node on the network or use the buttons — and the engine reveals what really happened and why. Three journeys: a specific route, the default route, and a packet that dies.',
  'learning.journey.label': 'Journey {{current}} / {{total}} — to {{dst}}',
  'learning.journey.prompt': 'The packet is at {{node}}. Where does it forward next?',
  'learning.journey.confirmPrompt':
    'The packet is at {{node}}, which has only one way out — to {{next}}. There is nothing to predict here.',
  'learning.journey.confirm': 'Follow it to {{next}} →',
  'learning.journey.confirmed': 'One way out',
  'learning.journey.outcome.delivered': '📬 Delivered — the packet reached {{dst}}.',
  'learning.journey.outcome.dropped':
    '💀 Dropped — no route matched at the last router (reason: {{reason}}).',
  'learning.journey.engineSays': 'The engine decided: {{explanation}}',
  'learning.journey.originHop':
    'The packet starts at the host, which has a single link — to {{node}} — so every packet it sends begins there.',
  'learning.journey.nextJourney': 'Next journey',
  'learning.journey.summary.lesson':
    'You just watched the real forwarding engine at work: the most specific route wins, the default route catches the rest, and a router with no matching route drops the packet.',

  // Resilience Lab (predict failure outcomes)
  'learning.resilience.title': 'Resilience Lab — predict the failure',
  'learning.resilience.primer.title': 'How this works',
  'learning.resilience.primer.body':
    'Each scenario breaks one part of the network, then runs the real engine. Before you see the result, predict it: does the packet reroute and survive, or get dropped? The network has a redundant R2–R3 link, so the answer is not always the same — that is the whole point of redundancy.',
  'learning.resilience.label': 'Scenario {{current}} / {{total}} — to {{dst}}',
  'learning.resilience.break': '💥 {{what}} fails. Will the packet reach {{dst}}?',
  'learning.resilience.fail.r1r2Link': 'The R1–R2 link',
  'learning.resilience.fail.r2Node': 'Router R2',
  'learning.resilience.fail.r1r3Link': 'The R1–R3 link',
  'learning.resilience.predict.survived': '✅ It reroutes and survives',
  'learning.resilience.predict.dropped': '❌ It gets dropped',
  'learning.resilience.outcome.survived': '✅ Survived — rerouted and reached {{dst}}.',
  'learning.resilience.outcome.dropped': '💀 Dropped at {{node}} — {{reason}}.',
  'learning.resilience.lesson.reroute':
    'The redundant R2–R3 link gave the packet a detour: R1 → R3 → R2 → the server. Redundancy turned a broken link into a longer route, not an outage.',
  'learning.resilience.lesson.lastHop':
    'Server A only attaches to R2. With R2 switched off, R1 asks by ARP for R2’s MAC address and nobody answers, so R1 cannot send the packet on: it stops at R1 and the Client is told the host is unreachable. No redundancy elsewhere reaches Server A — its only router is a single point of failure.',
  'learning.resilience.lesson.uselessBackup':
    'A backup link only helps if a route uses it. R1 has no route to Server B except via R3, so losing that link drops the packet immediately — redundancy in the wrong place is no redundancy.',
  'learning.resilience.next': 'Next scenario',
  'learning.resilience.summary.lesson':
    'Redundancy is about paths AND routes: a spare link saves you only when something can route over it, and a single-attached host is always exposed.',
  'learning.progress.panel.heading': 'Learner progress',
  'learning.progress.panel.disabled': 'Progress persistence is disabled.',
  'learning.progress.panel.completed': 'Completed',
  'learning.progress.panel.none': 'No completed items yet.',
  'learning.progress.panel.column.item': 'Item',
  'learning.progress.panel.column.kind': 'Kind',
  'learning.progress.panel.column.score': 'Score',
  'learning.progress.panel.export': 'Exported progress JSON',
  'learning.progress.panel.import': 'Import progress JSON',
  'learning.progress.panel.confirmLearnerId': 'Confirm learner id',
  'learning.progress.badge.completedScore': 'Completed {{passed}}/{{total}}',
  'learning.progress.badge.completed': 'Completed',
  'learning.progress.badge.pending': 'Pending',
  'learning.progress.panel.exportButton': 'Export JSON',
  'learning.progress.panel.clear': 'Clear progress',
  'learning.progress.panel.complete': 'Complete',
  'learning.progress.panel.imported': 'Imported',
  'learning.progress.panel.importFailed': 'Import failed: {{reason}}',
  'learning.progress.panel.importButton': 'Import JSON',
  'learning.progress.panel.confirmClearLabel': 'Confirm clear progress',
  'learning.progress.panel.confirmClear': 'Confirm clear',
  'learning.progress.panel.cancel': 'Cancel',
} as const;
