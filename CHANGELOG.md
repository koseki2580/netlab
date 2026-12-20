# Changelog

All notable changes to `@koseki2580/netlab` are recorded here. Versions follow
[Semantic Versioning](https://semver.org/); while the version is `0.x`, a minor
release may change the public API.

## Unreleased

- Fix: a router interface's `vrrp` group now owns its `virtualIp` in the engine (RFC 9568). The master,
  elected among the members that are up (node, interface and link) by priority and then real address,
  answers ARP for the virtual address with the virtual router MAC (`00:00:5e:00:01:{VRID}`), and a host's
  frame to the virtual address, or to another network through that gateway, goes to that MAC and is
  taken or routed by the master. The backup answers nothing; when the master is down, the next member
  answers with the same MAC. Before, nobody owned the virtual address and a packet to it was dropped
  with `arp-no-reply`. Both engines alike. The engine does not model the new master's gratuitous ARP.
- Fix: each send elects the VRRP master from its own failure state. Two sends under way at once with
  different failures (one with the master down, one with nothing down) could elect from the other's and
  route through the wrong router or be dropped. Both engines alike.
- Fix: a router reaches an address on a connected network out of the interface on that network. When a
  second router joined both the client LAN and the server LAN, and the LAN link was drawn first, a router
  could send a packet to the server back down the LAN, and it ended as `routing-loop`.

## 0.7.0

- Fix: a device's screen-reader description names its IPv6 address too, as the diagram draws it
  (it named only the IPv4 address, so an IPv6-only host was described without one).
- Feature: `NetlabCanvas` and `NodeDetailPanel` accept `holdUnreached` (default `false`). With it, while
  a sent packet travels on the diagram, a device's detail panel keeps what the device learned (a
  snooping entry, a lease, a DNS cache entry, a UDP binding, a joined group) back until the packet has
  made its last visit of the journey to that device, and says so (`data-testid="node-panel-held"`).
- Fix: with `showNeighborLookups`, an ARP or NDP question or answer to a device the packet does not go to
  next travels along the links through the switches between, not in a straight line across them; a
  second answer to one question (one address on two devices) goes to the device that answers and back.
- Fix: two or more links between the same two devices are drawn side by side, each bent apart, instead
  of on top of each other. A link alone between its devices is drawn as before.
- Fix: the link shaper follows deficit round robin: a class's deficit is 0 as soon as its queue empties,
  so credit left over is no longer kept for a packet that arrives later (before, it was kept until the
  class's next turn found the queue empty). The main-thread and the worker engine share the shaper.
- Fix: a frame to a device joined by two or more up links of one LACP channel (switch ports naming the
  same `lacp.channelId`) leaves on the member `PortChannel.selectMember` picks for its flow, from a host
  and from a switch alike. Before, every flow left on the first link. A MAC learned on any member no
  longer pins a flow to that member, and a flooded frame crosses the channel once. Both engines alike.
- Fix: where two devices are joined by more than one link, the packet's dot on the diagram travels the
  link the trace crossed, not the first one drawn.

## 0.6.0

- Feature: `TopologyEditor` lays itself out for its own width. Below 640px (`layout="auto"`, the
  default) the canvas takes the full width and at least 200px of height, the side panel stands under
  it, the toolbar wraps with 44px-high buttons, and the device list, the minimap and the mouse hint
  are left out; at 640px or wider nothing changes. New optional props: `TopologyEditor` `layout`
  (`'auto' | 'wide' | 'narrow'`), `EditorToolbar` `narrow`, and `GraphEngineProps.minimap` (default
  `true`) for custom engines. The automatic phone arrangement's link-clear search counts its score on
  flat arrays, so it finds the same places faster.
- Fix: `transitionWirelessState` names each phase for what has happened (IEEE 802.11). The probe
  response now leads to the new phase `authenticating` (before, `authenticated`), the
  Authentication response to `authenticated` (before, `associated`), and on a WPA2 network the
  Association response to `associated` and EAPOL message 1 to `4way` (before, the Association
  response went straight to `4way`). `WirelessAssociationPhase` gains `authenticating`: a switch over
  it that lists every phase needs the new case.
- Feature: a host or server with `ipv6` set shows that address on the diagram under its IPv4 address
  (`data-testid="topology-node-ipv6"`), so a dual-stack host shows both.
- Demo: the IPv6 dual-stack lesson shows both addresses and keeps its diagram in view on a phone; the
  HA lesson draws the LACP bundle's two members, the flow on each and the member that fails; the RSTP
  lesson keeps its tree in view on a phone; the load balancer's links no longer run through web2; the
  ECMP, IPv6, multicast, VLAN and VPC lessons show their trace summary and timeline while the packet
  moves (in-progress, the hops reached) instead of hiding them. The Wi-Fi deck gives the join in
  802.11's order.
- Feature: `PacketTimeline`, `TraceSummary` and `HopInspector` accept `holdUnreached` (default
  `false`). While a sent packet still travels on the canvas, the timeline lists only the hops it has
  got to and keeps its step count back, the summary counts those hops and says in-progress, and the
  hop details say the packet is on its way instead of showing the hop before it arrives. The canvas
  packet marker says how far it has got on `data-reached-step` while a journey travels. New i18n key
  `simulation.hop.travelling`.
- Feature: `NetlabCanvas` accepts `pathHighlight`, `'whole'` (default, as before) or `'travelled'`:
  with path highlighting on, only the links the packet has travelled so far are lit, up to a stepped
  or chosen hop, and the whole route once a journey rests.
- Fix: `StepControls` says a drop in the canvas's words ("Dropped here, sender told: no route"), in
  English and Japanese, instead of its code ("no-route").
- Demo: the lessons that show the timeline, the trace summary or the hop details keep them in step
  with the moving packet; Step-by-step and Session light the path travelled instead of only the link
  in use.
- Fix: a switch sampling 1 in N with sFlow now counts the packets it forwards across sends, so
  packets sent one at a time are sampled (the 4th, the 8th, ... at 1 in 4); before, its count
  started afresh for every send and no packet was sampled with N > 1. Clearing the traces starts
  the count again; a precompute is not counted. Both engines.
- Fix: a device that is off no longer answers ARP. The asker's request goes unanswered and the
  packet is dropped at the asker (`arp-no-reply`); a router tells the source host unreachable.
  An address learned before the device went off is still used, and the frame is lost there.
- Fix: `buildPing` throws `NetlabError` `invariant/no-ip` when `to` is not an IPv4 address; a node
  id such as `'server-1'` was turned into a ping that was silently dropped. The message gives the
  node's address.

## 0.5.0

Lessons ask before they show: the canvas can carry a packet's TTL and MAC rewrites, switches
learn IGMP for real, BGP weighs the IGP cost, and `NetlabApp` alone loads 30 kB less.

- Feature: `NetlabCanvas` accepts `showPacketFacts` (default `false`): the moving packet carries
  its TTL (IPv6: Hop Limit), waits at each router where it drops by one and the new frame's MAC
  addresses are said, and each router keeps a note of it once the packet rests. New i18n keys
  `simulation.packetStory.markerAt`, `.newFrame`, `.newPacket`.
- Fix (accessibility): the canvas announces, in a status region, how a packet ended once it rests;
  the packet timeline is one Tab stop walked with the arrow keys, Home and End; a device opened from
  the keyboard moves the focus into its panel and gets it back on close, and says its role, address
  and whether its panel is open; the step history, hop details and packet structure are named regions
  with real tables, a changed field says "changed here", trace chips say which is chosen; the hop
  panels' verdict and drop boxes meet AA contrast in the light theme. New i18n keys
  `simulation.steps.history`, `simulation.steps.column.result`, `simulation.packet.changed`,
  `simulation.packet.column.bytes`.
- Demo: Minimal, Three-Tier, Star, DMZ, Interface-Aware and Failure Injection ask a question before their
  packet goes and answer it from the trace once the packet has stopped; the interface and failure lessons no
  longer send by themselves. The enterprise diagram is no longer folded at 1280×720, UDP keeps its diagram
  pinned on a phone, and UDP, Enterprise and Client–Server say how a send went only after it arrived.
- Fix: an app that renders only `NetlabApp` no longer downloads the sandbox, the
  scenarios and the tutorials up front: 120.9 kB gzip instead of 150.8 kB (Vite,
  React external). The same holds for the README's own layout with `buildPing` and
  `useNetlabHooks` (149.4 → 118.6 kB) and for `TopologyEditor` alone (100.4 →
  22.8 kB). Public names and `exports` are unchanged.
- Feature: in development, `NetlabProvider` warns about a topology that cannot work:
  a link to a device id that does not exist, two devices with one id, a `type` or
  `role` netlab does not know (`'Router'`), a router without `interfaces`, and a
  host `ip` with a prefix length.
- Fix: `NetlabApp` without a topology (or without `nodes`/`edges`) throws a
  `NetlabError` (`config/missing-topology`) instead of a `TypeError`.
- Feature: `useNetlabTheme` and the `NetlabThemeScopeValue` type are exported, as
  the theming docs described.

- Change: `gradeReview` promotes an item on a correct answer only when the item
  is new or due; a correct answer before that returns the state unchanged. Five
  right answers within a minute used to "master" a question. `ConceptCheckPanel`
  explains this and says when the next review opens. New i18n keys
  `learning.concept.review.next.minutes`, `.hours`, `.days` and
  `learning.concept.review.onlyDue`.
- Fix: BGP now compares the IGP cost to the next hop, after eBGP over iBGP and
  before the BGP Identifier (RFC 4271 §9.1.2.2 (e)): the metric of the router's
  own best non-BGP route to the NEXT_HOP, which iBGP passes on unchanged. The
  step is skipped when a route's cost is unknown. A router with two iBGP exits
  now uses the nearer one instead of the one with the lower Identifier, and
  routes share load (`maxEcmpPaths`) only at the same IGP cost.
- Feature: `BgpProtocol.explainDecision(topology, nodeId, destination)` returns
  the routes a router holds and each step of the decision between them.

- Fix: a switch's IGMP snooping table (`getMulticastTableSnapshot`, the node panel's
  multicast list) is filled by the IGMP Reports and Leaves that cross the switch
  (RFC 4541), on both engines. The switch wrote them into a table that was thrown away
  after each hop, so only `addMulticastMembership` ever filled it. A Leave takes one host
  off a port; the port stays while another host that reported the group is behind it.
  Entries added by hand stay until removed by hand. A learned group is also sent out of
  ports that lead to a router.
- Fix: devices on one segment that hold the same IPv4 address all answer an ARP request
  for it, each as its own `arp-reply` hop, and the asker keeps the last answer (RFC 826).
  Only one answered before. The order is fixed (nearest first, then the topology's order),
  an echo request is answered by the device it really reached, and other packets that
  reach the wrong holder are dropped there.

## 0.4.1

0.4.0 was tagged but never published; this is its content.

Learner-facing accuracy: switches in a VLAN learn the way 802.1Q switches do, and the panels
name the fields a hop really recorded.

- Feature: `SubnetDrillPanel` asks "is this host in this subnet?" as Yes / No, and
  after an answer offers the host-AND-mask step bit by bit.
- Feature: the Hop Inspector shows an IPv4 fragment's own header fields —
  Identification, Flags (MF, DF), Fragment Offset (value and byte) and Total
  Length — read from the packet recorded at the hop (RFC 791). New i18n keys
  `simulation.hop.field.identification`, `.flags`, `.fragmentOffset`,
  `.totalLength`, `.flagsValue`, `.mfMore`, `.mfLast`, `.fragmentOffsetValue`,
  `.totalLengthValue`.
- Fix: `StepControls` with `continueAcrossTraces` counts the steps of the message
  on screen and the messages in all ("This message has 3 steps; 4 messages in
  all") instead of "3 steps in all" beside "Message 1 of 4". New i18n key
  `simulation.steps.logLoadedExchange`.
- Fix: `FakeDeterministicProvider.signEd25519` returns a 64-byte signature, the
  size of an Ed25519 signature (RFC 8032); it returned 32 bytes, so the TLS
  model's CertificateVerify was half its real size.

- Fix: `SessionDetail` says the ARP and NDP rows of a session's request and
  response paths in the interface language ("who has {{ip}}?" /
  「{{ip}} を持っているのは誰？」, "{{ip}} is at {{mac}}" / 「{{ip}} は {{mac}} です」);
  they were English in every locale. New i18n keys `simulation.session.whoHas` and
  `simulation.session.isAt`.

- Fix: in a VLAN network the switches now learn from the ARP exchange the way
  802.1D/802.1Q switches do. The question was steered toward the destination of
  the packet waiting behind it, so a host's question to its router-on-a-stick
  gateway was not copied to the other hosts of its VLAN. The answer also carried
  the wrong 802.1Q tag: a host's answer was refused at its access port, and a
  router's was learned in the trunk's native VLAN. As a result, frames the
  switch should have sent out of one port (SW1 → R1, SW1 → B1 in the VLAN
  lesson) were copied to every port of the VLAN. A broadcast now reaches every
  other port of its VLAN (trunks tagged, the native VLAN untagged) and only
  those, and a learned unicast leaves by one port.

## 0.3.0

Next.js App Router pages can render `NetlabApp` without `dynamic(..., { ssr: false })`;
register the layers in a `'use client'` module (README, "Next.js and server rendering").

- Fix: `next build` failed with "document is not defined" when a Next.js App
  Router page rendered `NetlabApp`, and any streaming server render threw the
  same. On a server the canvas now renders its empty box (toolbar and panels
  included) and the diagram is drawn once the page hydrates, with no hydration
  mismatch. `dynamic(..., { ssr: false })` is no longer needed.
- The package entry and the layer entries now start with `'use client'`, so a
  React Server Component can render `NetlabApp`; importing them there failed
  with "createContext is not a function". Register the layers in a
  `'use client'` module: see "Next.js and server rendering" in the README.
- Fix: under CommonJS, requiring a layer before the package left the package
  half-loaded (`useNetlabUI` undefined, with a circular-dependency warning).
  Both orders now work.
- Fix: on the diagram, the reply a source NAT puts back read "Sender
  198.51.100.10 → 198.51.100.10". An address rewrite is now said for the field
  that changed, with ports: "Destination 203.0.113.1:1025 → 192.168.1.20:54322".
- The ICMP error drawn going back names the router with the address it sent
  the error from ("R-2 (172.16.0.2) sent ICMP Time Exceeded back to Client").
- `SimulationControls` and `StepControls` say "Sending…" while the packet marker
  on the diagram is still moving, and how the send ended once it has arrived.
- `PacketTimeline` accepts `showTtl`: each hop shows `TTL n`, `TTL n→m`, or
  `TTL n→0 ✗` where a router drops it for its TTL. The Hop Inspector's TTL Out
  for such a drop is 0.
- A ping's round trip is summed up as "Reached Server; the reply came back to
  Client." instead of "Delivered: it ended at Client."
- In development, `NetlabProvider` warns once when the topology has devices
  whose layer was never imported (they drew as grey boxes and packets dropped
  with "no-route", silently), naming the devices and the import to add.
- `NetlabCanvas` in a parent with no height showed nothing; it now shows 400 px
  high and, in development, warns that the parent needs a height. Outside a
  `NetlabThemeScope` it draws with the dark theme (light with
  `colorMode="light"`) instead of black boxes with invisible icons.
- `NetlabApp` and `NetlabProvider` accept a topology without `areas` and
  `routeTables` (new `NetworkTopologyInput` type), e.g. one read from JSON.
- `SandboxPanel`, `BeforeAfterView`, `DiffTimeline` and `EditPopover` load
  their code on first render, so an app that renders only `NetlabApp` no longer
  downloads the sandbox up front (eager code 157.8 → 147.2 kB gzip). They render
  nothing until it has loaded.
- README: the Language sample now renders (theme scope and a sized box); samples
  say when they need the layer imports; documents `useMainThread`, that the
  canvas fills its parent, and how Send Packet and step/Play relate to the hooks.

## 0.2.0

Upgrade from 0.1.0: the simulation worker did not load in apps that installed
0.1.0 (see the first entry). `packet:forward` handlers now receive the
forwarding device as `fromNodeId`.

- Fix: in an app that installed the package, the simulation worker never
  loaded — 0.1.0 started it from a root-absolute `/assets/worker.entry-*.js`
  that no consumer serves — and it was restarted without end, so every send
  failed with `[netlab] simulation worker crashed`. The worker now ships inside
  the package and starts from a blob URL, with nothing for your bundler or dev
  server to set up (checked with Vite dev and Vite build + preview). A worker
  that cannot start is retried at most three times, then the simulation runs
  on the main thread with one `console.warn`.
- A simulation worker that loads but never answers its start (for example on
  a very busy page) is now retried and then replaced by the main thread, as a
  worker that fails to load is; before, every later request failed.
- New prop `useMainThread` on `NetlabApp` and `TopologyEditor` (it already
  existed on `SimulationProvider`), for pages whose Content-Security-Policy
  blocks `blob:` workers.
- A page that renders only `NetlabProvider` and `NetlabCanvas` downloads
  about 56 kB gzip of netlab up front instead of 131 kB: the sandbox,
  tutorials and assessments load when they are used.
- Fix: the tutorial step panel and the sandbox intro card were drawn dark with
  dark text under the light theme; they now follow the theme.
- `NetlabCanvas`: when a router drops a packet and answers with an ICMP
  error (Time Exceeded, Destination Unreachable, Fragmentation Needed), the
  packet's journey now continues back to the sender with a bubble naming the
  error, instead of stopping at the drop.
- Packet timeline: drop rows give the reason in words (English and Japanese)
  rather than codes such as `ttl-exceeded`.
- `PacketHop.vlanTag` (optional): the 802.1Q VLAN ID a forwarded frame
  carried when it left the device. The hop inspector shows it as an
  "802.1Q tag" row and `PacketTimeline` marks tagged hops.
- New export `buildPing({ topology, from, to, ttl? })` (and its
  `BuildPingOptions` type): an ICMP echo request ready for `sendPacket`, so a
  packet no longer has to be assembled layer by layer. Public API snapshot
  updated.
- Fix: `packet:forward` reported the wrong `fromNodeId` — the device the packet
  came from rather than the one forwarding it. `fromNodeId` → `toNodeId` is now
  the link the packet crosses on that hop.
- Fix: `TopologyEditor` kept no `areas` from `initialTopology`; they are now
  kept through edits, undo and redo, given to the editor's provider, and
  reported in `onTopologyChange` (`EditorTopology.areas`, optional).
- `TopologyEditor`'s `onTopologyChange` is no longer called on mount (it was,
  twice under StrictMode) nor when only the callback changes; it is called once
  per change.
- README: starts with `NetlabApp`, adds sending a packet, language, theme and
  editor sections, says when packet hooks fire (during playback, observe-only)
  and when `protocolRegistry.register` is needed; links that pointed at files
  the package does not ship now go to GitHub. Contributor material moved to
  CONTRIBUTING.md. `docs/core/hooks.md` no longer claims a handler can block a
  packet.

## 0.1.0 — first release

- React components to draw a network topology and simulate it layer by layer:
  `NetlabProvider`, `NetlabCanvas` (drawn with maxGraph), `RouteTable`,
  `AreaLegend`, `NetlabThemeScope` and the higher-level `NetlabApp`.
- OSI layer plugins as subpath imports (`@koseki2580/netlab/layers/l1-physical`
  … `l7-application`) and protocol packs (`protocols/tls`, `protocols/quic`,
  `protocols/http2`, `protocols/http3`).
- Packet forwarding with longest-prefix matching and TTL; static, RIP, OSPF and
  BGP routing; a hook engine (`useNetlabHooks`) to observe or intercept packets.
- English built in, Japanese as `@koseki2580/netlab/locales/ja`.
- `netlab-run`, a CLI that runs a scenario against assertions and reports TAP
  or JSON.
- ES module and CommonJS builds with TypeScript declarations, for
  `moduleResolution` NodeNext, Bundler and Node10.
