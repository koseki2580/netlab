import { useEffect, useState } from 'react';
import { LESSON_CARD, LESSON_LABEL, lessonChoice } from '../components/lessonStyles';
import { LessonChallenges } from '../components/LessonChallenges';
import { RuleBreak } from '../components/RuleBreak';
import DemoShell from '../DemoShell';
import { useT } from '../localeContext';
import {
  ASM_GROUP,
  DEFAULT_RP,
  LINKS,
  RECEIVERS,
  ROUTERS,
  RP_CHOICES,
  SOURCE_IP,
  SOURCE_ROUTER,
  SSM_GROUP,
  linkKey,
  neighbours,
  pathDelay,
  rpfCheck,
  slowestReceiver,
  ssmTree,
  viaSharedTree,
  viaSourceTree,
  type RouterId,
  type TreeResult,
} from './pim';
import { FlightChain, showDiagram, useFlight } from './lessonFlight';
import { pimChallenges } from './pimChallenges';
import { PredictAndSend } from './PredictAndSend';
import { RULE_BREAK_RP, pimRuleBreak, switchCopies, switchSummary } from './pimRuleBreak';

type Answer = 'all' | 'r6' | 'r5-r7' | 'none';
/** Display order: deliberate, so the right answers do not sit in one position across lessons. */
const ANSWERS: readonly Answer[] = ['all', 'none', 'r6', 'r5-r7'];
type View = 'shared' | 'source' | 'ssm';
const VIEWS: readonly View[] = ['shared', 'source', 'ssm'];

const POS: Record<RouterId, { x: number; y: number }> = {
  R1: { x: 90, y: 170 },
  R2: { x: 190, y: 70 },
  R3: { x: 330, y: 130 },
  R4: { x: 190, y: 280 },
  R5: { x: 470, y: 300 },
  R6: { x: 470, y: 60 },
  R7: { x: 340, y: 240 },
};

const cell: React.CSSProperties = {
  padding: 4,
  borderBottom: '1px solid var(--netlab-border)',
  fontSize: 13,
};
const mono: React.CSSProperties = { ...cell, fontFamily: 'monospace', whiteSpace: 'nowrap' };

/** Which answer a set of receivers still passing the RP matches. */
function answerOf(viaRp: readonly RouterId[]): Answer {
  const key = [...viaRp].sort().join(',');
  if (key === RECEIVERS.join(',')) return 'all';
  if (key === '') return 'none';
  if (key === 'R6') return 'r6';
  return 'r5-r7';
}

/** Where a packet that has travelled `ms` along `path` is: link cost is delay. */
function along(path: readonly RouterId[], ms: number): { x: number; y: number } {
  for (let i = 1; i < path.length; i += 1) {
    const start = pathDelay(path.slice(0, i));
    const end = pathDelay(path.slice(0, i + 1));
    if (ms <= end) {
      const k = (ms - start) / (end - start);
      const a = POS[path[i - 1]!];
      const b = POS[path[i]!];
      return { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k };
    }
  }
  return POS[path[path.length - 1]!];
}

/**
 * The routers and links; the links of `tree` are drawn bold when given. With
 * `flows`, one packet goes along each path, all at the same speed, so the one
 * with the longest delay arrives last (REQ-726).
 */
function Topology({
  rp,
  tree,
  flows,
  progress = 0,
  moving = false,
  testId = 'pim-map',
}: {
  rp: RouterId | null;
  tree: TreeResult | null;
  flows?: readonly (readonly RouterId[])[];
  progress?: number;
  moving?: boolean;
  testId?: string;
}) {
  const t = useT();
  const used = new Set(tree?.links ?? []);
  const longest = flows ? Math.max(...flows.map(pathDelay)) : 0;
  // On a phone the diagram would shrink its labels below ~9 px, so it keeps a
  // minimum width and scrolls sideways inside its card instead
  // (viewBox 560 wide with 11-unit labels: 560 × 9/11 ≈ 460).
  return (
    <div style={{ overflowX: 'auto' }}>
      <svg
        data-testid={testId}
        viewBox="-10 20 560 320"
        style={{ width: '100%', maxWidth: 560, minWidth: 460 }}
        role="img"
        aria-label={t(
          'Seven routers. The source is behind R1; receivers are behind R5, R6 and R7. Each link shows its cost in ms.',
          '7 台のルータ。送信元は R1 の先、受信者は R5・R6・R7 の先にいます。リンクの数字はコスト（ms）です。',
        )}
      >
        {LINKS.map((link) => {
          const a = POS[link.a];
          const b = POS[link.b];
          const on = used.has(linkKey(link.a, link.b));
          return (
            <g key={linkKey(link.a, link.b)}>
              <line
                x1={a.x}
                y1={a.y}
                x2={b.x}
                y2={b.y}
                stroke={on ? 'var(--netlab-accent-cyan)' : 'var(--netlab-border-strong)'}
                strokeWidth={on ? 5 : 2}
              />
              <text
                x={(a.x + b.x) / 2 + 6}
                y={(a.y + b.y) / 2 - 6}
                fontSize={13}
                fill="var(--netlab-text-secondary)"
              >
                {link.cost}
              </text>
            </g>
          );
        })}
        <line
          x1={20}
          y1={170}
          x2={POS.R1.x}
          y2={170}
          stroke="var(--netlab-border-strong)"
          strokeDasharray="4 3"
        />
        <text x={-6} y={160} fontSize={12} fill="var(--netlab-text-primary)">
          {t('Source', '送信元')}
        </text>
        <text x={-6} y={190} fontSize={11} fill="var(--netlab-text-secondary)">
          {SOURCE_IP}
        </text>
        {ROUTERS.map((router) => {
          const p = POS[router];
          const isRp = router === rp;
          return (
            <g key={router}>
              <circle
                cx={p.x}
                cy={p.y}
                r={18}
                fill="var(--netlab-bg-surface)"
                stroke={isRp ? 'var(--netlab-accent-orange)' : 'var(--netlab-border-strong)'}
                strokeWidth={isRp ? 4 : 2}
              />
              <text
                x={p.x}
                y={p.y + 5}
                textAnchor="middle"
                fontSize={13}
                fontWeight={700}
                fill="var(--netlab-text-primary)"
              >
                {router}
              </text>
              {isRp ? (
                <text
                  x={p.x}
                  y={p.y - 24}
                  textAnchor="middle"
                  fontSize={12}
                  fontWeight={700}
                  fill="var(--netlab-accent-orange)"
                >
                  RP
                </text>
              ) : null}
              {RECEIVERS.includes(router) ? (
                // Beside the router, not under it: below R7 it covered the R4–R5 cost.
                <text x={p.x + 22} y={p.y + 16} fontSize={11} fill="var(--netlab-text-secondary)">
                  {t('receiver', '受信者')}
                </text>
              ) : null}
            </g>
          );
        })}
        {flows && progress > 0 ? (
          <g data-testid={`${testId}-packet`} data-moving={String(moving)}>
            {flows.map((path) => {
              const at = along(path, progress * longest);
              return (
                <circle
                  key={path.join('')}
                  cx={at.x}
                  cy={at.y}
                  r={7}
                  fill="var(--netlab-accent-cyan)"
                  stroke="var(--netlab-bg-primary)"
                  strokeWidth={2}
                />
              );
            })}
          </g>
        ) : null}
      </svg>
    </div>
  );
}

/** The lesson, inside DemoShell so it reads the page's language (L023). */
function PimLesson() {
  const t = useT();
  const [run, setRun] = useState<number | null>(null);
  const [unlocked, setUnlocked] = useState(false);
  const flight = useFlight(run, 1800);
  const revealed = run !== null && !flight.moving;
  const [rp, setRp] = useState<RouterId>(DEFAULT_RP);
  const [rpRun, setRpRun] = useState<number | null>(null);
  const rpFlight = useFlight(rpRun, 1800);
  const [rpfRun, setRpfRun] = useState<number | null>(null);
  const rpfFlight = useFlight(rpfRun);
  const [view, setView] = useState<View>('shared');
  const [rpfRouter, setRpfRouter] = useState<RouterId>('R5');
  const [rpfFrom, setRpfFrom] = useState<RouterId>('R3');
  const [rpfTree, setRpfTree] = useState<'shared' | 'source'>('source');
  // REQ-451: the RP chosen before the RPF check was turned off; null while it is on.
  const [beforeBreak, setBeforeBreak] = useState<RouterId | null>(null);
  const broken = beforeBreak !== null;
  const ruleBreak = pimRuleBreak();
  const breakRule = (off: boolean) => {
    if (off) {
      setBeforeBreak(rp);
      setRp(RULE_BREAK_RP);
    } else if (beforeBreak) {
      setRp(beforeBreak);
      setBeforeBreak(null);
    }
    setRpRun(null);
  };
  // The trees and the table for an RP wait for its question (REQ-726), unless the rule break shows them.
  const treesShown = broken || (rpRun !== null && !rpFlight.moving);
  const rpfShown = rpfRun !== null && !rpfFlight.moving;
  // What the challenges judge: the RP and the RPF copy last sent and stopped.
  const [checked, setChecked] = useState<{ rp: RouterId; rpfRouter: RouterId; rpfFrom: RouterId }>({
    rp: DEFAULT_RP,
    rpfRouter: 'R5',
    rpfFrom: 'R3',
  });
  useEffect(() => {
    if (revealed) setUnlocked(true);
  }, [revealed]);
  useEffect(() => {
    if (treesShown && !broken) setChecked((now) => ({ ...now, rp }));
  }, [treesShown, broken, rp]);
  useEffect(() => {
    if (rpfShown) setChecked((now) => ({ ...now, rpfRouter, rpfFrom }));
  }, [rpfShown, rpfRouter, rpfFrom]);
  const copies = switchCopies(rp, !broken);
  const brokenSummary = switchSummary(false);

  const asked = viaSourceTree(DEFAULT_RP);
  const askedViaRp = asked.deliveries.filter((d) => d.viaRp).map((d) => d.receiver);
  const truth = answerOf(askedViaRp);

  const before = viaSharedTree(rp);
  const after = viaSourceTree(rp);
  const ssm = ssmTree();
  const shown = view === 'shared' ? before : view === 'source' ? after : ssm;
  const rpf = rpfCheck(
    rpfRouter,
    rpfFrom,
    rpfTree === 'shared' ? { tree: 'shared', rp } : { tree: 'source' },
  );
  const askedBefore = viaSharedTree(DEFAULT_RP);
  const r5Before = askedBefore.deliveries.find((d) => d.receiver === 'R5')!;
  const r5After = asked.deliveries.find((d) => d.receiver === 'R5')!;

  const answerName = (answer: Answer) =>
    ({
      all: t('All three still pass through the RP', '3 台とも、まだ RP を通る'),
      r6: t('Only R6’s traffic', 'R6 の通信だけ'),
      'r5-r7': t('Only R5’s and R7’s traffic', 'R5 と R7 の通信だけ'),
      none: t(
        'None: the source tree never passes the RP',
        'どれも通らない（送信元ツリーは RP を通らない）',
      ),
    })[answer];
  const viewName = (v: View) =>
    ({
      shared: t('Shared tree (*,G), before', '共有ツリー (*,G)・切り替え前'),
      source: t('Source tree (S,G), after', '送信元ツリー (S,G)・切り替え後'),
      ssm: t('SSM', 'SSM'),
    })[v];
  const route = (path: readonly RouterId[]) => path.join(' → ');

  return (
    <div
      style={{
        maxWidth: 820,
        margin: '0 auto',
        padding: 16,
        display: 'grid',
        gap: 12,
        gridTemplateColumns: 'minmax(0, 1fr)',
        alignContent: 'start',
        overflowY: 'auto',
        height: '100%',
        boxSizing: 'border-box',
      }}
    >
      <div style={LESSON_CARD}>
        <div style={LESSON_LABEL}>
          {t('Multicast across routers', 'ルータをまたぐマルチキャスト')}
        </div>
        <p style={{ margin: 0, lineHeight: 1.7 }}>
          {t(
            `A source sends to the group ${ASM_GROUP}. Hosts behind R5, R6 and R7 joined it with an IGMP report, and their routers want the group's traffic. With PIM sparse mode (PIM-SM) nobody gets multicast unless they ask. The routers do not know where the source is, but they all know one meeting point, the rendezvous point (RP), here on R3. Each last-hop router sends a PIM Join hop by hop towards the RP, building a shared tree, (*,G). The source's router R1 sends the traffic to the RP, and the RP sends it down the shared tree.`,
            `送信元がグループ ${ASM_GROUP} へ送っています。R5・R6・R7 の先のホストが IGMP の Report でこのグループに参加したので、そのルータたちはグループの通信を欲しがっています。PIM スパースモード（PIM-SM）では、求めた先にしかマルチキャストは流れません。ルータは送信元がどこにいるか知りませんが、全員が 1 つの待ち合わせ場所、ランデブーポイント（RP）を知っています。ここでは R3 です。各ラストホップルータは RP に向けて PIM Join をホップごとに送り、共有ツリー (*,G) を作ります。送信元側のルータ R1 は通信を RP へ送り、RP がそれを共有ツリーに流します。`,
          )}
        </p>
        <p style={{ margin: '8px 0 0', lineHeight: 1.7 }}>
          {t(
            'Once a last-hop router gets the first packets, it learns the source address and can switch: it sends an (S,G) Join towards the source itself, along its own shortest path, and then prunes the source off the shared tree.',
            '最初のパケットが届くと、ラストホップルータは送信元のアドレスを知り、切り替えができます。自分から送信元に向けて、自分の最短経路に沿って (S,G) の Join を送り、そのあと共有ツリーからはその送信元を外す（Prune する）のです。',
          )}
        </p>
        <p style={{ margin: 0, fontSize: 13, color: 'var(--netlab-text-secondary)' }}>
          {t(
            'Each link’s cost is also its one-way delay in ms, and unicast routing takes the path with the lowest total cost.',
            'リンクのコストはそのまま片道の遅延（ms）で、ユニキャストの経路はコストの合計が最小の道を選びます。',
          )}
        </p>
      </div>

      <PredictAndSend
        prefix="pim"
        questions={[
          {
            id: 'via-rp',
            question: {
              en: 'R5, R6 and R7 have all switched to the source tree. Whose traffic still passes through the RP router R3?',
              ja: 'R5・R6・R7 がすべて送信元ツリーに切り替えました。まだ RP のルータ R3 を通っているのは、どの受信者の通信？',
            },
            options: ANSWERS.map((id) => ({
              id,
              label: { en: answerName(id), ja: answerName(id) },
            })),
            answer: revealed ? truth : undefined,
          },
        ]}
        sendLabel={{ en: 'Send on the source tree', ja: '送信元ツリーで送る' }}
        onSend={() => {
          setRun((now) => (now ?? 0) + 1);
          showDiagram('pim-flight');
        }}
        onAgain={() => setRun(null)}
        revealed={revealed}
        sending={run !== null && flight.moving}
        why={{
          en: `Only ${askedViaRp.join(', ')}. After the switch each receiver gets the traffic on its own shortest path from the source, and the RP has no special role on that tree. R5’s path is ${route(r5After.path)} (${r5After.delayMs} ms) instead of ${route(r5Before.path)} (${r5Before.delayMs} ms). R6’s shortest path to the source happens to run through R3, so its traffic still crosses that router — now on the (S,G) tree, not because R3 is the RP.`,
          ja: `${askedViaRp.join('、')} だけです。切り替えたあとは、各受信者が送信元からの自分の最短経路で通信を受け取り、そのツリーでは RP に特別な役目はありません。R5 の経路は ${route(r5Before.path)}（${r5Before.delayMs} ms）から ${route(r5After.path)}（${r5After.delayMs} ms）に変わります。R6 は送信元への最短経路がたまたま R3 を通るので、通信はいまも R3 を通ります。ただし R3 が RP だからではなく、(S,G) ツリーの途中にあるからです。`,
        }}
      />
      <div style={LESSON_CARD} data-testid="pim-send-map">
        <Topology
          rp={DEFAULT_RP}
          tree={revealed ? asked : null}
          flows={asked.deliveries.map((d) => d.path)}
          progress={flight.progress}
          moving={flight.moving}
          testId="pim-flight"
        />
      </div>

      {unlocked ? (
        <div style={LESSON_CARD} data-testid="pim-trees" data-broken={String(broken)}>
          <div style={LESSON_LABEL}>{t('Before and after the switch', '切り替えの前と後')}</div>
          {broken ? (
            <p
              data-testid="pim-rule-off"
              style={{
                margin: '0 0 6px',
                fontSize: 13,
                fontWeight: 700,
                color: 'var(--netlab-accent-red)',
              }}
            >
              {t(
                `Rule off: no router makes the RPF check. At the switch both trees still carry the packets, so each packet reaches the hosts ${brokenSummary.total} times: ${brokenSummary.doubled.join(' and ')} take it twice (see the last column). The RP stays on ${RULE_BREAK_RP} until the rule is restored.`,
                `規則なし：どのルータも RPF チェックをしません。切り替えの瞬間は両方のツリーがまだパケットを運ぶので、各パケットはホストに合わせて ${brokenSummary.total} 回届きます。${brokenSummary.doubled.join(' と ')} は 2 回ずつ受け取ります（最後の列）。規則を元に戻すまで RP は ${RULE_BREAK_RP} から動かせません。`,
              )}
            </p>
          ) : null}
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
            <span style={{ fontSize: 13 }}>{t('Put the RP on', 'RP の場所')}</span>
            <div
              role="tablist"
              aria-label={t('Where the RP is', 'RP の場所')}
              style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}
            >
              {RP_CHOICES.map((choice) => (
                <button
                  key={choice}
                  type="button"
                  role="tab"
                  aria-selected={rp === choice}
                  data-testid={`pim-rp-${choice}`}
                  disabled={broken || (rpRun !== null && rpFlight.moving)}
                  onClick={() => {
                    setRp(choice);
                    setRpRun(null);
                  }}
                  style={{ ...lessonChoice(rp === choice), minHeight: 44 }}
                >
                  {rp === choice ? '✓ ' : ''}
                  {choice}
                </button>
              ))}
            </div>
          </div>
          {broken ? null : (
            <div style={{ marginTop: 8 }}>
              <PredictAndSend
                key={rp}
                prefix="pim-slow"
                questions={[
                  {
                    id: 'last',
                    question: {
                      en: `RP on ${rp}, before the switch: every packet goes R1 → ${rp} → down the shared tree. Which receiver gets it last?`,
                      ja: `RP は ${rp}、切り替え前：パケットはすべて R1 → ${rp} → 共有ツリーを下ります。最後に届くのはどの受信者？`,
                    },
                    options: RECEIVERS.map((id) => ({ id, label: { en: id, ja: id } })),
                    answer: treesShown ? slowestReceiver(rp).receiver : undefined,
                  },
                ]}
                sendLabel={{ en: 'Send down the shared tree', ja: '共有ツリーで送る' }}
                onSend={() => {
                  setRpRun((now) => (now ?? 0) + 1);
                  showDiagram('pim-shared-send');
                }}
                onAgain={() => setRpRun(null)}
                revealed={treesShown}
                sending={rpRun !== null && rpFlight.moving}
                why={{
                  en: `${slowestReceiver(rp).receiver}, after ${slowestReceiver(rp).delayMs} ms (${before.deliveries.map((d) => `${d.receiver} ${d.delayMs} ms`).join(', ')}). On the shared tree a packet first goes to the RP and then along each receiver’s join path, so a receiver far from the RP waits even if it is close to the source.`,
                  ja: `${slowestReceiver(rp).receiver} で、${slowestReceiver(rp).delayMs} ms かかります（${before.deliveries.map((d) => `${d.receiver} ${d.delayMs} ms`).join('、')}）。共有ツリーでは、パケットはまず RP へ行き、そこから各受信者の Join の道を下ります。だから送信元に近くても、RP から遠い受信者は待たされます。`,
                }}
              />
            </div>
          )}
          {treesShown ? null : (
            <Topology
              rp={rp}
              tree={null}
              flows={before.deliveries.map((d) => d.path)}
              progress={rpFlight.progress}
              moving={rpFlight.moving}
              testId="pim-shared-send"
            />
          )}
          {treesShown ? (
            <>
              <div
                role="tablist"
                aria-label={t('Tree to draw', '描くツリー')}
                style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 8 }}
              >
                {VIEWS.map((v) => (
                  <button
                    key={v}
                    type="button"
                    role="tab"
                    aria-selected={view === v}
                    data-testid={`pim-view-${v}`}
                    onClick={() => setView(v)}
                    style={{ ...lessonChoice(view === v), minHeight: 44 }}
                  >
                    {view === v ? '✓ ' : ''}
                    {viewName(v)}
                  </button>
                ))}
              </div>
              <Topology rp={view === 'ssm' ? null : rp} tree={shown} />
              <div style={{ overflowX: 'auto' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                  <thead>
                    <tr style={{ textAlign: 'left', color: 'var(--netlab-text-secondary)' }}>
                      <th style={cell}>{t('Receiver', '受信者')}</th>
                      <th style={cell}>{t('Shared tree: path', '共有ツリーの経路')}</th>
                      <th style={cell}>{t('Delay', '遅延')}</th>
                      <th style={cell}>{t('Source tree: path', '送信元ツリーの経路')}</th>
                      <th style={cell}>{t('Delay', '遅延')}</th>
                      {broken ? (
                        <th style={cell}>{t('Copies at the switch', '切り替え時のコピー数')}</th>
                      ) : null}
                    </tr>
                  </thead>
                  <tbody>
                    {RECEIVERS.map((receiver, i) => {
                      const b = before.deliveries[i]!;
                      const a = after.deliveries[i]!;
                      return (
                        <tr
                          key={receiver}
                          data-testid={`pim-row-${receiver}`}
                          data-before={b.delayMs}
                          data-after={a.delayMs}
                          data-via-rp={String(a.viaRp)}
                        >
                          <td style={mono}>{receiver}</td>
                          <td style={mono}>{route(b.path)}</td>
                          <td style={mono}>{`${b.delayMs} ms`}</td>
                          <td style={mono}>{route(a.path)}</td>
                          <td style={mono}>{`${a.delayMs} ms`}</td>
                          {broken ? (
                            <td
                              style={mono}
                              data-testid={`pim-row-${receiver}-copies`}
                              data-copies={copies[i]!.copies}
                            >
                              {t(
                                `${copies[i]!.copies} (from ${copies[i]!.arrivals.join(', ')})`,
                                `${copies[i]!.copies}（${copies[i]!.arrivals.join('・')} から）`,
                              )}
                            </td>
                          ) : null}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <p
                data-testid="pim-links"
                data-before-links={before.links.length}
                data-after-links={after.links.length}
                style={{ margin: '8px 0 0', lineHeight: 1.7 }}
              >
                {t(
                  `Links carrying the group: ${before.links.length} (cost ${before.linkCost}) on the shared tree, ${after.links.length} (cost ${after.linkCost}) on the source tree. Total delay to the three receivers: ${before.deliveries.reduce((s, d) => s + d.delayMs, 0)} ms before, ${after.deliveries.reduce((s, d) => s + d.delayMs, 0)} ms after.`,
                  `グループの通信が流れるリンク：共有ツリーで ${before.links.length} 本（コスト ${before.linkCost}）、送信元ツリーで ${after.links.length} 本（コスト ${after.linkCost}）。3 受信者への遅延の合計：切り替え前 ${before.deliveries.reduce((s, d) => s + d.delayMs, 0)} ms、切り替え後 ${after.deliveries.reduce((s, d) => s + d.delayMs, 0)} ms。`,
                )}
              </p>
            </>
          ) : null}
          <p style={{ margin: '8px 0 0', fontSize: 13, color: 'var(--netlab-text-secondary)' }}>
            {t(
              'Try the RP on R6: while R1 still sends in Register messages, traffic for R5 and R7 climbs up to R6 and comes back down the same link, because the shared tree must pass the RP. An RP placed off the receivers’ paths costs delay until the switch. Many routers switch as soon as the first packet arrives; the switch is the last-hop router’s choice, not a rule of the protocol.',
              'RP を R6 に置いてみてください。R1 がまだ Register で送っている間は、共有ツリーは必ず RP を通るので、R5 と R7 への通信は R6 まで上ってから同じリンクを下りてきます。受信者の経路から外れた場所の RP は、切り替えまで遅延を増やします。多くのルータは最初のパケットが届いた時点で切り替えます。切り替えるかどうかはラストホップルータが決めることで、プロトコルの決まりではありません。',
            )}
          </p>
        </div>
      ) : null}

      {unlocked ? (
        <RuleBreak
          id={ruleBreak.id}
          rule={ruleBreak.rule}
          question={ruleBreak.question}
          options={ruleBreak.options}
          answer={ruleBreak.answer}
          broken={broken}
          onBreak={breakRule}
          showTestId="pim-trees"
          withRule={ruleBreak.withRule}
          withoutRule={ruleBreak.withoutRule}
          protects={ruleBreak.protects}
        />
      ) : null}

      {unlocked ? (
        <div style={LESSON_CARD} data-testid="pim-rpf">
          <div style={LESSON_LABEL}>{t('The RPF check', 'RPF チェック')}</div>
          {broken ? (
            <p
              data-testid="pim-rpf-rule-off"
              style={{
                margin: '0 0 6px',
                fontSize: 13,
                fontWeight: 700,
                color: 'var(--netlab-accent-red)',
              }}
            >
              {t(
                'Rule off: the routers skip this check, so every copy below would be accepted. The result shows what the check decides when it is on.',
                '規則なし：ルータはこのチェックを飛ばすので、下のどのコピーも受け入れられます。結果の表示は、チェックがあるときの判定です。',
              )}
            </p>
          ) : null}
          <p style={{ margin: '0 0 8px', lineHeight: 1.7 }}>
            {t(
              'A multicast packet’s destination is a group, so a router cannot check it against its routes the usual way. Instead it looks back at the source: it accepts the packet only on the interface it would itself use to reach the source (on the shared tree: the RP). That is the reverse path forwarding (RPF) check. Choose a router and where a copy comes from.',
              'マルチキャストの宛先はグループなので、ルータはいつものように宛先で経路を確かめられません。代わりに送信元を振り返り、自分が送信元へ向かうときに使うインタフェース（共有ツリーでは RP へ向かうインタフェース）に届いたパケットだけを受け入れます。これが RPF（逆経路転送）チェックです。ルータと、コピーがどこから届くかを選んでください。',
            )}
          </p>
          <div
            role="tablist"
            aria-label={t('Which tree', 'どのツリー')}
            style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}
          >
            {(['source', 'shared'] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                role="tab"
                aria-selected={rpfTree === mode}
                data-testid={`pim-rpf-tree-${mode}`}
                disabled={rpfRun !== null && rpfFlight.moving}
                onClick={() => {
                  setRpfTree(mode);
                  setRpfRun(null);
                }}
                style={{ ...lessonChoice(rpfTree === mode), minHeight: 44 }}
              >
                {rpfTree === mode ? '✓ ' : ''}
                {mode === 'source'
                  ? t('Source tree: look to the source', '送信元ツリー：送信元を見る')
                  : t(`Shared tree: look to the RP (${rp})`, `共有ツリー：RP（${rp}）を見る`)}
              </button>
            ))}
          </div>
          <div
            role="tablist"
            aria-label={t('Router', 'ルータ')}
            style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 8 }}
          >
            {ROUTERS.filter((r) => r !== SOURCE_ROUTER).map((router) => (
              <button
                key={router}
                type="button"
                role="tab"
                aria-selected={rpfRouter === router}
                data-testid={`pim-rpf-router-${router}`}
                disabled={rpfRun !== null && rpfFlight.moving}
                onClick={() => {
                  setRpfRouter(router);
                  setRpfFrom(neighbours(router)[0]!);
                  setRpfRun(null);
                }}
                style={{ ...lessonChoice(rpfRouter === router), minHeight: 44 }}
              >
                {rpfRouter === router ? '✓ ' : ''}
                {router}
              </button>
            ))}
          </div>
          <div
            role="tablist"
            aria-label={t('Arrives from', '届いた方向')}
            style={{
              display: 'flex',
              gap: 6,
              flexWrap: 'wrap',
              marginTop: 8,
              alignItems: 'center',
            }}
          >
            <span style={{ fontSize: 13 }}>{t('Arrives from', '届いた方向')}</span>
            {neighbours(rpfRouter).map((from) => (
              <button
                key={from}
                type="button"
                role="tab"
                aria-selected={rpfFrom === from}
                data-testid={`pim-rpf-from-${from}`}
                disabled={rpfRun !== null && rpfFlight.moving}
                onClick={() => {
                  setRpfFrom(from);
                  setRpfRun(null);
                }}
                style={{ ...lessonChoice(rpfFrom === from), minHeight: 44 }}
              >
                {rpfFrom === from ? '✓ ' : ''}
                {from}
              </button>
            ))}
          </div>
          {rpf.rpfNeighbour === null ? null : (
            <div style={{ marginTop: 8 }}>
              <PredictAndSend
                key={`${rpfTree}-${rpfRouter}-${rpfFrom}`}
                prefix="pim-rpf"
                questions={[
                  {
                    id: 'copy',
                    question: {
                      en: `A copy reaches ${rpfRouter} from ${rpfFrom}. Does ${rpfRouter} accept it?`,
                      ja: `コピーが ${rpfFrom} から ${rpfRouter} に届きます。${rpfRouter} は受け入れる？`,
                    },
                    options: [
                      {
                        id: 'accepted',
                        label: { en: 'Accepted and forwarded', ja: '受け入れて転送する' },
                      },
                      { id: 'dropped', label: { en: 'Dropped', ja: '捨てる' } },
                    ],
                    answer: rpfShown ? (rpf.accepted ? 'accepted' : 'dropped') : undefined,
                  },
                ]}
                sendLabel={{ en: 'Send the copy', ja: 'コピーを送る' }}
                onSend={() => {
                  setRpfRun((now) => (now ?? 0) + 1);
                  showDiagram('pim-rpf-flight');
                }}
                onAgain={() => setRpfRun(null)}
                revealed={rpfShown}
                sending={rpfRun !== null && rpfFlight.moving}
                why={
                  rpf.accepted
                    ? {
                        en: `Accepted: ${rpfRouter} would itself reach ${rpfTree === 'source' ? 'the source' : `the RP ${rp}`} through ${rpf.rpfNeighbour}, and the copy came from ${rpfFrom}, so it passes the RPF check.`,
                        ja: `受け入れます。${rpfRouter} 自身が${rpfTree === 'source' ? '送信元' : ` RP の ${rp} `}へ向かうときに使う隣は ${rpf.rpfNeighbour} で、コピーも ${rpfFrom} から来たので、RPF チェックに通ります。`,
                      }
                    : {
                        en: `Dropped: ${rpfRouter} would reach ${rpfTree === 'source' ? 'the source' : `the RP ${rp}`} through ${rpf.rpfNeighbour}, not ${rpfFrom}. A copy from any other neighbour fails the RPF check, whatever its group.`,
                        ja: `捨てます。${rpfRouter} が${rpfTree === 'source' ? '送信元' : ` RP の ${rp} `}へ向かう隣は ${rpf.rpfNeighbour} で、${rpfFrom} ではありません。ほかの隣から来たコピーは、どのグループでも RPF チェックに落ちます。`,
                      }
                }
              />
              <FlightChain
                testId="pim-rpf-flight"
                nodes={[
                  { id: rpfFrom, label: rpfFrom },
                  { id: rpfRouter, label: rpfRouter },
                ]}
                path={[0, 1]}
                dropped={!rpf.accepted}
                progress={rpfFlight.progress}
                moving={rpfFlight.moving}
                label={`(${SOURCE_IP}, ${ASM_GROUP})`}
              />
            </div>
          )}
          {rpf.rpfNeighbour === null || rpfShown ? (
            <p
              data-testid="pim-rpf-result"
              data-accepted={String(rpf.accepted)}
              data-rpf={rpf.rpfNeighbour ?? ''}
              style={{ margin: '8px 0 0', fontWeight: 700, lineHeight: 1.7 }}
            >
              {rpf.rpfNeighbour === null
                ? t(
                    `${rpfRouter} is the RP itself: it is the root of the shared tree and gets the source’s traffic from R1 (Register, then an (S,G) branch).`,
                    `${rpfRouter} は RP そのものです。共有ツリーの根で、送信元の通信は R1 から（Register、そのあと (S,G) の枝で）受け取ります。`,
                  )
                : rpf.accepted
                  ? t(
                      `Accepted: ${rpfRouter} reaches ${rpfTree === 'source' ? 'the source' : 'the RP'} through ${rpf.rpfNeighbour}, and the copy came from ${rpfFrom}.`,
                      `受け入れます。${rpfRouter} は ${rpf.rpfNeighbour} を通って${rpfTree === 'source' ? '送信元' : ' RP '}へ向かい、コピーも ${rpfFrom} から届きました。`,
                    )
                  : t(
                      `Dropped: ${rpfRouter} reaches ${rpfTree === 'source' ? 'the source' : 'the RP'} through ${rpf.rpfNeighbour}, but the copy came from ${rpfFrom}.`,
                      `捨てます。${rpfRouter} は ${rpf.rpfNeighbour} を通って${rpfTree === 'source' ? '送信元' : ' RP '}へ向かうのに、コピーは ${rpfFrom} から届きました。`,
                    )}
            </p>
          ) : null}
          <p style={{ margin: '8px 0 0', lineHeight: 1.7 }}>
            {t(
              'This is what stops loops. The links R3–R5–R4–R7–R3 form a ring; if every router forwarded every copy it heard, copies would circle it for ever. With the RPF check each router takes the packet from exactly one neighbour, so the accepted copies form a tree. It also explains the switch: R5 accepts from R3 on the shared tree but from R4 on the source tree, which is why it joins the source tree before pruning the shared one.',
              'これがループを防ぎます。R3–R5–R4–R7–R3 のリンクは輪になっています。もしすべてのルータが聞こえたコピーをすべて転送したら、コピーは輪の中を回り続けます。RPF チェックがあれば、各ルータはちょうど 1 つの隣からだけパケットを受け取るので、受け入れたコピーはツリーになります。切り替えの手順もこれで説明できます。R5 は共有ツリーでは R3 から、送信元ツリーでは R4 から受け入れるので、まず送信元ツリーに参加してから共有ツリーを Prune するのです。',
            )}
          </p>
        </div>
      ) : null}

      {unlocked ? (
        <LessonChallenges
          lessonId="pim"
          challenges={pimChallenges(checked)}
          pending={rpFlight.moving || rpfFlight.moving}
        />
      ) : null}

      {unlocked ? (
        <div
          style={LESSON_CARD}
          data-testid="pim-ssm"
          data-links={ssm.links.length}
          data-same={String(ssm.links.join() === viaSourceTree(rp).links.join())}
        >
          <div style={LESSON_LABEL}>
            {t('Source-specific multicast (SSM)', 'SSM（送信元指定マルチキャスト）')}
          </div>
          <p style={{ margin: 0, lineHeight: 1.7 }}>
            {t(
              `If the receivers already know the source, they can say so: with IGMPv3 (MLDv2 for IPv6) a host asks for (${SOURCE_IP}, ${SSM_GROUP}) — this source, this group. SSM groups use 232.0.0.0/8 (RFC 4607). The last-hop router sends an (S,G) Join straight towards the source, so there is no RP, no Register and no shared tree. The tree is the source tree from the first packet: ${ssm.links.length} links, delays ${ssm.deliveries.map((d) => `${d.receiver} ${d.delayMs} ms`).join(', ')}. Choose “SSM” above to draw it.`,
              `受信者が送信元を最初から知っているなら、それを伝えられます。IGMPv3（IPv6 では MLDv2）で、ホストは (${SOURCE_IP}, ${SSM_GROUP})、つまり「この送信元の、このグループ」を求めます。SSM のグループは 232.0.0.0/8 を使います（RFC 4607）。ラストホップルータは送信元へまっすぐ (S,G) の Join を送るので、RP も Register も共有ツリーもありません。ツリーは最初のパケットから送信元ツリーです。リンク ${ssm.links.length} 本、遅延は ${ssm.deliveries.map((d) => `${d.receiver} ${d.delayMs} ms`).join('、')}。上の「SSM」を選ぶと描けます。`,
            )}
          </p>
          <p style={{ margin: '8px 0 0', fontSize: 13, color: 'var(--netlab-text-secondary)' }}>
            {t(
              'Simplified: link cost equals delay and is the same in both directions; hosts sit on their routers; DR election, Assert, timers, Register-Stop and the (S,G,rpt) prune are left out. After the switch the RP’s own branch to the source is taken as pruned unless a receiver’s source tree runs through it. PIM-SM is RFC 7761.',
              '簡略化しています。リンクのコストは遅延と同じで、向きによらず等しいとしました。ホストはルータの上にいるものとし、DR の選出、Assert、タイマー、Register-Stop、(S,G,rpt) の Prune は省いています。切り替え後、RP から送信元への枝は、受信者の送信元ツリーが通らない限り Prune されたものとしています。PIM-SM は RFC 7761 です。',
            )}
          </p>
        </div>
      ) : null}
    </div>
  );
}

export default function PimDemo() {
  return (
    <DemoShell
      title="PIM multicast routing"
      desc="Shared tree, source tree and SSM: how routers build a multicast tree, and the check that keeps it loop-free"
    >
      <PimLesson />
    </DemoShell>
  );
}
