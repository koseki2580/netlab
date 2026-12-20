import { withoutLazyChunks } from './scripts/size-gate.mjs';

/**
 * Eager checks: what a consumer downloads up front (docs/dev/size-gate.md).
 * Per-pack checks: one lazily loaded learn chunk, on its own (pure data, no imports).
 */
const eager = (check) => ({ gzip: true, modifyEsbuildConfig: withoutLazyChunks, ...check });
const concept = (locale, chunk, limit) =>
  eager({
    name: `concept:${locale}:${chunk}`,
    path: `dist/concept-${locale}-${chunk}-*.mjs`,
    limit,
  });
/** [chunk, en limit, ja limit]: measured + ~10 % (docs/dev/size-gate.md). */
const CONCEPT_CHUNK_LIMITS = [
  // core: + when the next review opens ("about 10 minutes", REQ-672).
  ['core', '2.2 kB', '2.8 kB'],
  ['fundamentals', '6.5 kB', '7.8 kB'],
  ['l2', '13 kB', '15.7 kB'],
  ['l2infra', '6.9 kB', '8.5 kB'],
  ['l3', '13.9 kB', '16.6 kB'],
  ['l4', '10.7 kB', '13.3 kB'],
  ['l5', '9.5 kB', '11.8 kB'],
  ['l7web', '7.9 kB', '9.8 kB'],
  ['l7apps', '10.8 kB', '13 kB'],
  ['routing', '15.8 kB', '19.3 kB'],
];
const pack = (id, limit) => eager({ name: `pack:${id}`, path: `dist/pack-${id}-*.mjs`, limit });

export default [
  eager({ path: 'dist/netlab.es.js', limit: '220 kB' }),
  // The concept checks' strings, en and ja alike, in chunks loaded only when a view needs them
  // (REQ-365): core (panel strings, deck names), then one chunk per group of decks.
  ...CONCEPT_CHUNK_LIMITS.flatMap(([chunk, en, ja]) => [
    concept('en', chunk, en),
    concept('ja', chunk, ja),
  ]),
  // 26.3 kB once its English strings moved into the concept chunks.
  eager({ name: 'ui:concept-check', path: 'dist/ConceptCheckPanelInner-*.mjs', limit: '29 kB' }),
  // 138.3 kB with the hop inspector's IPv4 fragment fields and their English words (REQ-617).
  eager({ name: 'ui:graph-maxgraph', path: 'dist/MaxGraphEngineInner-*.mjs', limit: '139 kB' }),
  eager({ name: 'ui:drill-kit', path: 'dist/drillKit-*.mjs', limit: '28 kB' }),
  eager({ path: 'dist/layers/l1-physical/index.js', limit: '4 kB' }),
  // REQ-799: a bundle member is chosen by the flow hash (7.65 kB measured).
  eager({ path: 'dist/layers/l2-datalink/index.js', limit: '7.9 kB' }),
  // 20.1 kB with BGP's IGP-cost step and explainDecision (REQ-630..634).
  eager({ path: 'dist/layers/l3-network/index.js', limit: '20.5 kB' }),
  eager({ path: 'dist/layers/l4-transport/index.js', limit: '8 kB' }),
  eager({ path: 'dist/layers/l7-application/index.js', limit: '5 kB' }),
  eager({ path: 'dist/protocols/tls/index.js', limit: '4 kB' }),
  eager({ path: 'dist/protocols/quic/index.js', limit: '3 kB' }),
  eager({ path: 'dist/protocols/http2/index.js', limit: '2 kB' }),
  eager({ path: 'dist/protocols/http3/index.js', limit: '2 kB' }),
  // The simulation worker, inlined with the wire tiers it loads on first use (REQ-540): one chunk the
  // entry imports only when an engine first starts a worker. 46.5 kB as a separate file before.
  // REQ-802/805/806: VRRP virtual gateway, per-send failure view, connected next hop (59.18 kB measured).
  eager({ name: 'worker', path: 'dist/startSimulationWorker.inline-*.mjs', limit: '60 kB' }),
  // 66.2 kB with the copies a switch makes of a VLAN's broadcast (REQ-606).
  // REQ-781/785/799: held device panels, the DRR credit reset and LACP member choice (68.06 kB measured).
  eager({ name: 'ui:simulation-context', path: 'dist/SimulationContext-*.mjs', limit: '69 kB' }),
  // The canvas and what it imports statically: what a static diagram downloads besides the root
  // entry (REQ-550). The sandbox, tutorials and assessments load in other chunks.
  eager({ name: 'ui:canvas', path: 'dist/NetlabCanvas-*.mjs', limit: '48 kB' }),
  eager({ name: 'ui:node-ports', path: 'dist/NodePorts-*.mjs', limit: '3 kB' }),
  // The terminal's commands, loaded when one first runs (REQ-361). 7.5 kB after ss -l/-u/-a
  // (REQ-418) and curl's limits and escaping (REQ-419); still loaded only on the first command.
  eager({ name: 'ui:terminal', path: 'dist/terminalCommands-*.mjs', limit: '8 kB' }),
  // The Japanese words, loaded only for a Japanese page (REQ-356).
  // REQ-742/748/770/776: ARP-to-a-switched-off-device, hop-in-transit and Wi-Fi join wording (25.14 kB measured).
  eager({ name: 'locale:ja', path: 'dist/locales/ja.js', limit: '25.5 kB' }),
  eager({ name: 'ui:scenario-export', path: 'dist/ScenarioExportDialog-*.mjs', limit: '52 kB' }),
  pack('dns', '3.5 kB'),
  pack('gre', '3 kB'),
  pack('ntp', '3 kB'),
  pack('vxlan', '3 kB'),
  pack('mpls', '3 kB'),
  pack('ipv6', '3 kB'),
  pack('icmpv6', '3 kB'),
  pack('nd', '3 kB'),
];
