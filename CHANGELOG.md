# Changelog

All notable changes to `@koseki2580/netlab` are recorded here. Versions follow
[Semantic Versioning](https://semver.org/); while the version is `0.x`, a minor
release may change the public API.

## Unreleased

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
