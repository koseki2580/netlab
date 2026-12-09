# Changelog

All notable changes to `@koseki2580/netlab` are recorded here. Versions follow
[Semantic Versioning](https://semver.org/); while the version is `0.x`, a minor
release may change the public API.

## Unreleased

- A simulation worker that loads but never answers its start (for example on
  a very busy page) is now retried and then replaced by the main thread, as a
  worker that fails to load is; before, every later request failed.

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
