# Changelog

All notable changes to `@koseki2580/netlab` are recorded here. Versions follow
[Semantic Versioning](https://semver.org/); while the version is `0.x`, a minor
release may change the public API.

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
