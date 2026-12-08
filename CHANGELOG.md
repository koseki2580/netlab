# Changelog

All notable changes to `@koseki2580/netlab` are recorded here. Versions follow
[Semantic Versioning](https://semver.org/); while the version is `0.x`, a minor
release may change the public API.

## Unreleased

- `NetlabCanvas`: when a router drops a packet and answers with an ICMP
  error (Time Exceeded, Destination Unreachable, Fragmentation Needed), the
  packet's journey now continues back to the sender with a bubble naming the
  error, instead of stopping at the drop.
- Packet timeline: drop rows give the reason in words (English and Japanese)
  rather than codes such as `ttl-exceeded`.
- `PacketHop.vlanTag` (optional): the 802.1Q VLAN ID a forwarded frame
  carried when it left the device. The hop inspector shows it as an
  "802.1Q tag" row and `PacketTimeline` marks tagged hops.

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
