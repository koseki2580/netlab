import { useMemo, useState } from 'react';
import { NetlabCanvas } from '../../src/components/NetlabCanvas';
import { NetlabProvider } from '../components/PhoneNetlabProvider';
import type { RouteEntry } from '../../src/types/routing';
import DemoShell from '../DemoShell';
import { useT } from '../localeContext';
import { LESSON_BUTTON, LESSON_PANEL } from '../components/lessonStyles';
import { LessonCanvas, LessonPanel, LessonSplit } from '../components/LessonPanel';
import { LessonChallenges } from '../components/LessonChallenges';
import {
  ipv6RoutingChallenges,
  ipv6RoutingQuestion,
  ipv6RoutingTopology,
  ipv6RoutingWhy,
} from './ipv6RoutingChallenges';
import { LessonText, PredictAndSend } from './PredictAndSend';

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
      desc="Fail a link and see which routes OSPFv3 and BGP keep."
    >
      <Ipv6RoutingDemoInner />
    </DemoShell>
  );
}

function Ipv6RoutingDemoInner() {
  const t = useT();
  const [linkFailed, setLinkFailed] = useState(false);
  const [r1r3Failed, setR1r3Failed] = useState(false);
  const [answered, setAnswered] = useState(false);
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
    <LessonSplit pinned>
      {/* The provider reads its topology once: the key draws a failed link as failed. */}
      <LessonCanvas
        canvas={
          <NetlabProvider key={`${linkFailed}-${r1r3Failed}`} topology={topology}>
            <NetlabCanvas />
          </NetlabProvider>
        }
      />
      <LessonPanel
        defaultWidth={440}
        maxWidth={720}
        style={{
          background: 'var(--netlab-bg-primary)',
          borderLeft: '1px solid var(--netlab-bg-surface)',
        }}
      >
        <div
          style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 12, padding: 12 }}
        >
          <LessonText testId="lesson-brief">
            <strong>
              {t('Two protocols, one routing table', '2 つのプロトコル、1 つの経路表')}
            </strong>
            <div>
              {t(
                'R1, R2 and R3 run OSPFv3 (RFC 5340): each floods the links it has, and every router works out the shortest paths from the same map. R1 also has a BGP session with R2, between the addresses of the R1–R2 link (2001:db8:12::1 and ::2). In it R2 advertises its own network 2001:db8:2::/64, as IPv6 routes carried by MP-BGP (RFC 4760). OSPFv3 does not know that network.',
                'R1・R2・R3 は OSPFv3（RFC 5340）を動かしています。それぞれが自分のリンクを全員に知らせ、どのルータも同じ地図から最短の道を計算します。R1 は R2 と BGP のセッションも張っています。使うのは R1–R2 リンクのアドレス（2001:db8:12::1 と ::2）です。R2 はそこで自分のネットワーク 2001:db8:2::/64 を知らせます（IPv6 の経路を運ぶ MP-BGP、RFC 4760）。OSPFv3 はこのネットワークを知りません。',
              )}
            </div>
            <div data-testid="ospfv3-link-local-note" style={{ marginTop: 6 }}>
              {t(
                'On real routers an OSPFv3 next hop is the neighbour’s link-local address (fe80::…, RFC 5340 §4.8.2). The table below shows the link’s global addresses instead, so you can see which link each one is on.',
                '実際のルータでは、OSPFv3 の次ホップは隣のルータのリンクローカルアドレス（fe80::…、RFC 5340 §4.8.2）です。下の表では、どのリンクか分かるように、リンクのグローバルアドレスで表しています。',
              )}
            </div>
          </LessonText>
          <PredictAndSend
            prefix="ipv6-routing"
            questions={[ipv6RoutingQuestion(answered)]}
            sendLabel={{ en: 'Fail the R1–R2 link', ja: 'R1–R2 のリンクを落とす' }}
            onSend={() => {
              setLinkFailed(true);
              setAnswered(true);
            }}
            onAgain={() => {
              setLinkFailed(false);
              setR1r3Failed(false);
              setAnswered(false);
            }}
            revealed={answered}
            sending={false}
            why={ipv6RoutingWhy()}
          />
          <button
            type="button"
            data-testid="ospfv3-link-fail"
            disabled={!answered}
            style={{ ...LESSON_BUTTON, minHeight: 44, ...(answered ? {} : { opacity: 0.5 }) }}
            onClick={() => setLinkFailed((value) => !value)}
          >
            {linkFailed
              ? t('Restore R1-R2 OSPFv3 Link', 'R1-R2 間の OSPFv3 リンクを戻す')
              : t('Fail R1-R2 OSPFv3 Link', 'R1-R2 間の OSPFv3 リンクを落とす')}
          </button>
          <button
            type="button"
            data-testid="ospfv3-link-fail-r1r3"
            disabled={!answered}
            style={{ ...LESSON_BUTTON, minHeight: 44, ...(answered ? {} : { opacity: 0.5 }) }}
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
        </div>
      </LessonPanel>
    </LessonSplit>
  );
}
