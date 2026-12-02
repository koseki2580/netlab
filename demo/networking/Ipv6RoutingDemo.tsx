import { useMemo, useState } from 'react';
import { NetlabCanvas } from '../../src/components/NetlabCanvas';
import { NetlabProvider } from '../components/PhoneNetlabProvider';
import type { RouteEntry } from '../../src/types/routing';
import DemoShell from '../DemoShell';
import { useT } from '../localeContext';
import { LESSON_BUTTON, LESSON_PANEL } from '../components/lessonStyles';
import { LessonChallenges } from '../components/LessonChallenges';
import { ipv6RoutingChallenges, ipv6RoutingTopology } from './ipv6RoutingChallenges';

export { ipv6RoutingTopology };

function RouteRows({ routes }: { routes: readonly RouteEntry[] }) {
  const t = useT();
  return (
    <div data-testid="r1-ipv6-routes" style={{ fontFamily: 'monospace', fontSize: 12 }}>
      {routes.map((route) => (
        <div
          key={`${route.protocol}-${route.destination}-${route.nextHop}`}
          style={{ marginBottom: 6 }}
        >
          <strong>{route.protocol}</strong> {route.destination} {t('via', '→ 次ホップ')}{' '}
          {route.nextHop}
          {route.equalCostNextHops
            ? t(
                ` (${route.equalCostNextHops.length} ECMP next hops)`,
                `（ECMP の次ホップ ${route.equalCostNextHops.length} 個）`,
              )
            : ''}
        </div>
      ))}
    </div>
  );
}

export default function Ipv6RoutingDemo() {
  return (
    <DemoShell
      title="IPv6 Routing Ecosystem"
      desc="Compare OSPFv3 ECMP with MP-BGP IPv6 unicast route exchange."
    >
      <Ipv6RoutingDemoInner />
    </DemoShell>
  );
}

function Ipv6RoutingDemoInner() {
  const t = useT();
  const [linkFailed, setLinkFailed] = useState(false);
  const [r1r3Failed, setR1r3Failed] = useState(false);
  const topology = useMemo(
    () => ipv6RoutingTopology(linkFailed, r1r3Failed),
    [linkFailed, r1r3Failed],
  );
  const r1Routes = topology.routeTables.get('r1') ?? [];
  const bgpRoute = r1Routes.find(
    (route) =>
      route.protocol === 'bgp' && route.af === 'v6' && route.destination === '2001:db8:2::/64',
  );
  const ospfRoute = r1Routes.find(
    (route) => route.protocol === 'ospfv3' && route.destination === '2001:db8:23::/64',
  );
  const activeNextHops = ospfRoute ? (ospfRoute.equalCostNextHops?.length ?? 1) : 0;

  return (
    <NetlabProvider topology={topology}>
      <div
        data-lesson-grid=""
        style={{
          display: 'grid',
          gridTemplateColumns: 'minmax(0, 1fr) 360px',
          gap: 16,
          minHeight: 620,
        }}
      >
        <section style={{ minHeight: 560, border: '1px solid var(--netlab-border-subtle)' }}>
          <NetlabCanvas style={{ height: 560 }} />
        </section>
        <aside style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <button
            type="button"
            data-testid="ospfv3-link-fail"
            style={LESSON_BUTTON}
            onClick={() => setLinkFailed((value) => !value)}
          >
            {linkFailed
              ? t('Restore R1-R2 OSPFv3 Link', 'R1-R2 間の OSPFv3 リンクを戻す')
              : t('Fail R1-R2 OSPFv3 Link', 'R1-R2 間の OSPFv3 リンクを落とす')}
          </button>
          <button
            type="button"
            data-testid="ospfv3-link-fail-r1r3"
            style={LESSON_BUTTON}
            onClick={() => setR1r3Failed((value) => !value)}
          >
            {r1r3Failed
              ? t('Restore R1-R3 OSPFv3 Link', 'R1-R3 間の OSPFv3 リンクを戻す')
              : t('Fail R1-R3 OSPFv3 Link', 'R1-R3 間の OSPFv3 リンクを落とす')}
          </button>
          <div style={LESSON_PANEL}>
            <h3 style={{ marginTop: 0 }}>{t('R1 IPv6 routes', 'R1 の IPv6 経路')}</h3>
            <RouteRows routes={r1Routes} />
          </div>
          <div style={LESSON_PANEL}>
            <h3 style={{ marginTop: 0 }}>OSPFv3 ECMP</h3>
            <div data-testid="ospfv3-ecmp">
              {t(
                `${activeNextHops} active next hop${activeNextHops === 1 ? '' : 's'}`,
                `有効な次ホップ ${activeNextHops} 個`,
              )}
            </div>
          </div>
          <div style={LESSON_PANEL}>
            <h3 style={{ marginTop: 0 }}>MP-BGP IPv6</h3>
            <div data-testid="mp-bgp-route">
              {bgpRoute
                ? t(
                    `${bgpRoute.destination} via ${bgpRoute.nextHop}`,
                    `${bgpRoute.destination} → 次ホップ ${bgpRoute.nextHop}`,
                  )
                : t('No MP-BGP route', 'MP-BGP の経路なし')}
            </div>
          </div>
          <LessonChallenges
            lessonId="ipv6-routing"
            challenges={ipv6RoutingChallenges({ r1r2Failed: linkFailed, r1r3Failed })}
          />
        </aside>
      </div>
    </NetlabProvider>
  );
}
