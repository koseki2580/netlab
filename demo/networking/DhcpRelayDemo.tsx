import { useEffect, useState } from 'react';
import { LESSON_CARD, LESSON_LABEL, lessonChoice } from '../components/lessonStyles';
import { LessonChallenges } from '../components/LessonChallenges';
import { RuleBreak } from '../components/RuleBreak';
import DemoShell from '../DemoShell';
import { useT } from '../localeContext';
import {
  POOLS,
  RESERVATIONS,
  SCENARIOS,
  journey,
  relay,
  scenario,
  type Leg,
  type RelayResult,
  type ScenarioId,
  type Stop,
} from './dhcpRelay';
import { FlightChain, showDiagram, useFlight } from './lessonFlight';
import { PredictAndSend } from './PredictAndSend';
import { dhcpRelayChallenges } from './dhcpRelayChallenges';
import { dhcpRelayRuleBreak } from './dhcpRelayRuleBreak';

type Answer = 'first-pool' | 'giaddr' | 'mac' | 'none';
/** Display order: deliberate, so the right answers do not sit in one position across lessons. */
const ANSWERS: readonly Answer[] = ['giaddr', 'mac', 'first-pool', 'none'];

const PORTS = ['Gi1/0/5', 'Gi1/0/7'] as const;

const cell: React.CSSProperties = {
  padding: 4,
  borderBottom: '1px solid var(--netlab-border)',
  fontSize: 13,
};
const mono: React.CSSProperties = { ...cell, fontFamily: 'monospace', whiteSpace: 'nowrap' };

/** Which answer a result matches. */
function answerOf(result: RelayResult): Answer {
  if (result.offered === null) return 'none';
  if (result.selectedBy === 'giaddr' && result.offered !== POOLS[0]!.first) return 'giaddr';
  return result.offered === POOLS[0]!.first ? 'first-pool' : 'mac';
}

/** The per-hop trace of one relay result. */
function HopTable({ result, testId }: { result: RelayResult; testId: string }) {
  const t = useT();
  const legName = (leg: Leg) =>
    ({
      'client-to-relay': t('Client → router', 'クライアント → ルータ'),
      'relay-to-server': t('Router (relay) → server', 'ルータ（リレー）→ サーバー'),
      'server-to-relay': t('Server → router (relay)', 'サーバー → ルータ（リレー）'),
      'relay-to-client': t('Router → client', 'ルータ → クライアント'),
    })[leg];
  return (
    <div style={{ overflowX: 'auto' }}>
      <table style={{ width: '100%', borderCollapse: 'collapse' }} data-testid={testId}>
        <thead>
          <tr style={{ textAlign: 'left', color: 'var(--netlab-text-secondary)' }}>
            <th style={cell}>{t('Hop', '区間')}</th>
            <th style={cell}>{t('Message', 'メッセージ')}</th>
            <th style={cell}>{t('Source', '送信元')}</th>
            <th style={cell}>{t('Destination', '宛先')}</th>
            <th style={cell}>giaddr</th>
            <th style={cell}>hops</th>
            <th style={cell}>yiaddr</th>
          </tr>
        </thead>
        <tbody>
          {result.packets.map((packet) => (
            <tr
              key={packet.leg}
              data-testid={`${testId}-${packet.leg}`}
              data-src={packet.src}
              data-dst={packet.dst}
              data-giaddr={packet.giaddr}
              data-hops={packet.hops}
            >
              <td style={cell}>{legName(packet.leg)}</td>
              <td style={mono}>{packet.message}</td>
              <td style={mono}>{`${packet.src}:${packet.srcPort}`}</td>
              <td style={mono}>{`${packet.dst}:${packet.dstPort}`}</td>
              <td style={mono}>{packet.giaddr}</td>
              <td style={mono}>{packet.hops}</td>
              <td style={mono}>{packet.yiaddr}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** The devices of the relay diagram, in the order the packets cross them. */
const STOP_INDEX: Readonly<Record<Stop, number>> = { pc: 0, router: 1, server: 2 };
type End = 'pc' | 'router' | 'server';
const ENDS: readonly End[] = ['router', 'pc', 'server'];

/** Which end a relay result's journey has: the PC got an OFFER, or where the last packet stopped. */
function endOf(result: RelayResult): End {
  const stops = journey(result);
  return stops[stops.length - 1]!;
}

/** The lesson, inside DemoShell so it reads the page's language (L023). */
function DhcpRelayLesson() {
  const t = useT();
  const [run, setRun] = useState<number | null>(null);
  const [unlocked, setUnlocked] = useState(false);
  const [shown, setShown] = useState<ScenarioId>('working');
  const [scenarioRun, setScenarioRun] = useState<number | null>(null);
  const [port, setPort] = useState<(typeof PORTS)[number]>(PORTS[0]);
  const [portRun, setPortRun] = useState<number | null>(null);
  // What the challenges judge: the configuration and port last sent and stopped.
  const [checked, setChecked] = useState<{ shown: ScenarioId; port: string }>({
    shown: 'working',
    port: PORTS[0],
  });
  // REQ-451: the configuration shown before giaddr was turned off; null while it is on.
  const [beforeBreak, setBeforeBreak] = useState<ScenarioId | null>(null);
  const broken = beforeBreak !== null;
  const ruleBreak = dhcpRelayRuleBreak();
  const breakRule = (off: boolean) => {
    if (off) {
      setBeforeBreak(shown);
      setShown('working');
    } else if (beforeBreak) {
      setShown(beforeBreak);
      setBeforeBreak(null);
    }
    setScenarioRun(null);
  };
  const flight = useFlight(run);
  const revealed = run !== null && !flight.moving;
  const scenarioFlight = useFlight(scenarioRun);
  const scenarioShown = broken || (scenarioRun !== null && !scenarioFlight.moving);
  const portFlight = useFlight(portRun);
  const portShown = portRun !== null && !portFlight.moving;
  useEffect(() => {
    if (revealed) setUnlocked(true);
  }, [revealed]);
  useEffect(() => {
    if (scenarioShown && !broken) setChecked((now) => ({ ...now, shown }));
  }, [scenarioShown, broken, shown]);
  useEffect(() => {
    if (portShown) setChecked((now) => ({ ...now, port }));
  }, [portShown, port]);

  const working = scenario('working');
  const asked = relay(working.network, working.clientVlan);
  const truth = answerOf(asked);
  const giaddr = asked.packets[1]!.giaddr;
  const upstream = working.network.upstream;
  const picked = scenario(shown);
  const shownResult = relay(picked.network, picked.clientVlan, { writeGiaddr: !broken });
  const portResult = relay(working.network, working.clientVlan, { circuitId: port });
  const reserved = RESERVATIONS[port];

  const devices = (vlan: number) => [
    { id: 'pc', label: 'PC', note: `VLAN ${vlan}` },
    { id: 'router', label: 'R1', note: `Vlan${vlan}` },
    { id: 'server', label: t('Server', 'サーバー'), note: working.network.server },
  ];
  const pathOf = (result: RelayResult) => journey(result).map((stop) => STOP_INDEX[stop]);

  const answerName = (answer: Answer) =>
    ({
      'first-pool': t(
        'An address from the first pool in its list, which it uses for any relayed request',
        'リレー経由の要求に使う、設定の先頭にあるプールのアドレス',
      ),
      giaddr: t(
        'An address from the pool that matches what the router wrote into the request',
        'ルータがリクエストに書き込んだ情報に合うプールのアドレス',
      ),
      mac: t(
        'An address from the pool it picks by looking up the client’s MAC address',
        'クライアントの MAC アドレスを調べて選んだプールのアドレス',
      ),
      none: t(
        `Nothing: it matches the packet’s source, ${upstream}, and has no pool for that subnet`,
        `何も返さない。送信元 ${upstream} のサブネットで探すが、合うプールがない`,
      ),
    })[answer];
  const endName = (end: End) =>
    ({
      pc: { en: 'An OFFER comes back to the PC', ja: 'OFFER が PC まで返ってくる' },
      router: {
        en: 'The DISCOVER stops at the router',
        ja: 'DISCOVER はルータで止まる',
      },
      server: {
        en: 'The server gets the DISCOVER but does not answer',
        ja: 'サーバーに DISCOVER は届くが、答えない',
      },
    })[end];
  const scenarioName = (id: ScenarioId) =>
    ({
      working: t('Relay on VLAN 20', 'VLAN 20 にリレー'),
      'no-relay': t('No relay', 'リレーなし'),
      'vlan10-only': t('Relay only on VLAN 10', 'VLAN 10 だけにリレー'),
      'no-pool': t('Client in VLAN 30 (no pool)', 'VLAN 30 のクライアント（プールなし）'),
    })[id];
  const outcomeText = (result: RelayResult, vlan: number) => {
    if (result.outcome === 'offered')
      return {
        en: `Offered ${result.offered} from the pool for ${result.pool}/24: R1 wrote giaddr ${result.packets[1]!.giaddr}, the address of the interface the broadcast arrived on, and the server picked the pool containing it (RFC 2131 §4.3.1).`,
        ja: `${result.pool}/24 のプールから ${result.offered} が提示されます。R1 はブロードキャストを受けたインターフェースのアドレス ${result.packets[1]!.giaddr} を giaddr に書き、サーバーはそれを含むプールを選びました（RFC 2131 §4.3.1）。`,
      };
    if (result.outcome === 'no-helper')
      return {
        en: `No OFFER. Interface Vlan${vlan} has no helper address, so the broadcast DISCOVER ends at the router: routers do not forward broadcasts.`,
        ja: `OFFER は来ません。インターフェース Vlan${vlan} に helper address がないので、ブロードキャストの DISCOVER はルータで止まります。ルータはブロードキャストを転送しません。`,
      };
    if (result.packets[1]!.giaddr === '0.0.0.0')
      return {
        en: `No OFFER. The DISCOVER reaches the server with giaddr 0.0.0.0, so the server takes it as coming from its own subnet, ${working.network.server.split('.').slice(0, 3).join('.')}.0/24, has no pool there, and does not answer. The client keeps retrying.`,
        ja: `OFFER は来ません。DISCOVER は giaddr 0.0.0.0 でサーバーに届くので、サーバーはそれを自分のサブネット ${working.network.server.split('.').slice(0, 3).join('.')}.0/24 からの要求とみなし、そこにプールがないので答えません。クライアントは送り直し続けます。`,
      };
    return {
      en: `No OFFER. The DISCOVER reaches the server with giaddr ${result.packets[1]!.giaddr}, but the server has no pool for that subnet, so it does not answer. The client keeps retrying and may fall back to a 169.254.x.x address.`,
      ja: `OFFER は来ません。DISCOVER は giaddr ${result.packets[1]!.giaddr} でサーバーに届きますが、そのサブネットのプールがないのでサーバーは答えません。クライアントは送り直し続け、169.254.x.x のアドレスを自分で付けることもあります。`,
    };
  };
  const portOptions = [
    {
      id: 'circuit-id',
      label: {
        en: reserved
          ? `${reserved}, the address the server keeps for circuit ID ${port}`
          : `An address the server keeps for circuit ID ${port}`,
        ja: reserved
          ? `${reserved}（サーバーが circuit ID ${port} 用に確保したアドレス）`
          : `サーバーが circuit ID ${port} 用に確保したアドレス`,
      },
    },
    {
      id: 'giaddr',
      label: {
        en: `${POOLS[1]!.first}, the next free address of the pool giaddr ${giaddr} points to`,
        ja: `${POOLS[1]!.first}（giaddr ${giaddr} が指すプールの、次に空いているアドレス）`,
      },
    },
  ];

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
        <div style={LESSON_LABEL}>{t('One server, many VLANs', '1 台のサーバーと複数の VLAN')}</div>
        <p style={{ margin: 0, lineHeight: 1.7 }}>
          {t(
            `The DHCP server ${working.network.server} sits in the server VLAN, behind router R1. It has two address pools: ${POOLS.map((pool) => `${pool.subnet}/24`).join(' and ')}, for VLAN 10 and VLAN 20. A PC in VLAN 20 boots with no address and broadcasts a DHCP DISCOVER to 255.255.255.255. A router does not forward broadcasts, so R1’s VLAN 20 interface is set up as a DHCP relay:`,
            `DHCP サーバー ${working.network.server} はサーバー用 VLAN にあり、ルータ R1 の向こう側です。アドレスのプールは ${POOLS.map((pool) => `${pool.subnet}/24`).join(' と ')} の 2 つで、VLAN 10 用と VLAN 20 用です。VLAN 20 の PC はアドレスのないまま起動し、DHCP DISCOVER を 255.255.255.255 へブロードキャストします。ルータはブロードキャストを転送しないので、R1 の VLAN 20 のインターフェースを DHCP リレーとして設定しています。`,
          )}
        </p>
        <pre
          style={{
            margin: '8px 0 0',
            padding: 8,
            overflowX: 'auto',
            fontSize: 13,
            border: '1px solid var(--netlab-border)',
            borderRadius: 6,
          }}
        >
          {`interface Vlan20\n ip address ${giaddr} 255.255.255.0\n ip helper-address ${working.network.server}`}
        </pre>
        <p style={{ margin: '8px 0 0', lineHeight: 1.7 }}>
          {t(
            `R1 now sends the DISCOVER on to the server as an ordinary unicast, from its address ${upstream} on the server VLAN. The PC has no address yet, so nothing in its own packet says which subnet it is on.`,
            `R1 は DISCOVER を、サーバー側の VLAN にある自分のアドレス ${upstream} から、ふつうのユニキャストとしてサーバーへ送ります。PC にはまだアドレスがないので、PC 自身のパケットには自分がどのサブネットにいるかが書かれていません。`,
          )}
        </p>
      </div>

      <PredictAndSend
        prefix="relay"
        questions={[
          {
            id: 'offer',
            question: {
              en: 'What does the server offer the PC?',
              ja: 'サーバーは PC に何を提示する？',
            },
            options: ANSWERS.map((id) => ({
              id,
              label: { en: answerName(id), ja: answerName(id) },
            })),
            answer: revealed ? truth : undefined,
          },
        ]}
        sendLabel={{ en: 'Send the DISCOVER', ja: 'DISCOVER を送る' }}
        onSend={() => {
          setRun((now) => (now ?? 0) + 1);
          showDiagram('relay-flight');
        }}
        onAgain={() => setRun(null)}
        revealed={revealed}
        sending={run !== null && flight.moving}
        why={{
          en: `It offers ${asked.offered}. When R1 relays the DISCOVER it writes the address of the interface the broadcast arrived on, ${giaddr}, into the packet’s giaddr field (“gateway IP address”), and adds 1 to hops. The server picks the pool whose subnet contains giaddr (RFC 2131 §4.3.1), here ${asked.pool}/24. The packet’s source address ${upstream} is not used for this, and neither is the MAC address. The OFFER then goes back to ${giaddr}, not to the PC, and R1 hands it on.`,
          ja: `${asked.offered} を提示します。R1 は DISCOVER を中継するとき、ブロードキャストを受けたインターフェースのアドレス ${giaddr} を、パケットの giaddr フィールド（gateway IP address）に書き込み、hops を 1 増やします。サーバーは giaddr を含むサブネットのプール、ここでは ${asked.pool}/24 を選びます（RFC 2131 §4.3.1）。パケットの送信元 ${upstream} や MAC アドレスは使いません。OFFER は PC ではなく ${giaddr} へ返り、R1 が PC へ渡します。`,
        }}
      />
      <div style={LESSON_CARD} data-testid="relay-journey">
        <FlightChain
          testId="relay-flight"
          nodes={devices(working.clientVlan)}
          path={pathOf(asked)}
          progress={flight.progress}
          moving={flight.moving}
          label={flight.progress < 0.5 ? 'DISCOVER' : 'OFFER'}
        />
        {revealed ? <HopTable result={asked} testId="relay-asked-hops" /> : null}
      </div>

      {unlocked ? (
        <div style={LESSON_CARD} data-testid="relay-trace" data-broken={String(broken)}>
          <div style={LESSON_LABEL}>{t('Change the configuration', '設定を変えてみる')}</div>
          {broken ? (
            <p
              data-testid="relay-rule-off"
              style={{
                margin: '0 0 6px',
                fontSize: 13,
                fontWeight: 700,
                color: 'var(--netlab-accent-red)',
              }}
            >
              {t(
                `Rule off: the relay leaves giaddr ${shownResult.packets[1]!.giaddr} (see the giaddr column). ${shownResult.packets.length} packets, no OFFER. The configurations are locked until the rule is restored.`,
                `規則なし：リレーは giaddr を ${shownResult.packets[1]!.giaddr} のままにします（giaddr の列）。パケットは ${shownResult.packets.length} つで、OFFER はありません。規則を元に戻すまで設定は切り替えられません。`,
              )}
            </p>
          ) : null}
          <div
            role="tablist"
            aria-label={t('Configuration', '設定')}
            style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 8 }}
          >
            {SCENARIOS.map(({ id }) => (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={shown === id}
                data-testid={`relay-scenario-${id}`}
                disabled={broken || (scenarioRun !== null && scenarioFlight.moving)}
                onClick={() => {
                  setShown(id);
                  setScenarioRun(null);
                }}
                style={{ ...lessonChoice(shown === id), minHeight: 44 }}
              >
                {shown === id ? '✓ ' : ''}
                {scenarioName(id)}
              </button>
            ))}
          </div>
          {broken ? null : (
            <PredictAndSend
              key={shown}
              prefix="relay-scenario"
              questions={[
                {
                  id: 'end',
                  question: {
                    en: `${scenarioName(shown)}: where does the PC’s DISCOVER end up?`,
                    ja: `${scenarioName(shown)}：PC の DISCOVER はどうなる？`,
                  },
                  options: ENDS.map((id) => ({ id, label: endName(id) })),
                  answer: scenarioShown ? endOf(shownResult) : undefined,
                },
              ]}
              sendLabel={{ en: 'Send the DISCOVER', ja: 'DISCOVER を送る' }}
              onSend={() => {
                setScenarioRun((now) => (now ?? 0) + 1);
                showDiagram('relay-scenario-flight');
              }}
              onAgain={() => setScenarioRun(null)}
              revealed={scenarioShown}
              sending={scenarioRun !== null && scenarioFlight.moving}
              why={outcomeText(shownResult, picked.clientVlan)}
            />
          )}
          <FlightChain
            testId="relay-scenario-flight"
            nodes={devices(picked.clientVlan)}
            path={pathOf(shownResult)}
            dropped={shownResult.outcome !== 'offered'}
            progress={broken ? 1 : scenarioFlight.progress}
            moving={!broken && scenarioFlight.moving}
            label="DISCOVER"
          />
          {scenarioShown ? (
            <>
              <HopTable result={shownResult} testId="relay-hops" />
              <p
                data-testid="relay-outcome"
                data-outcome={shownResult.outcome}
                data-offered={shownResult.offered ?? ''}
                data-packets={shownResult.packets.length}
                style={{ margin: '8px 0 0', fontWeight: 700, lineHeight: 1.7 }}
              >
                {t(
                  outcomeText(shownResult, picked.clientVlan).en,
                  outcomeText(shownResult, picked.clientVlan).ja,
                )}
              </p>
            </>
          ) : null}
          <p style={{ margin: '8px 0 0', lineHeight: 1.7 }}>
            {t(
              'The relay adds 1 to hops each time it forwards a request, so a server or relay can drop a request that has crossed too many relays; the server’s reply carries hops 0. The server and relay talk on UDP port 67 at both ends; only the last hop goes to the client’s port 68. Here the PC did not set the BROADCAST flag, so R1 sends the OFFER straight to the offered address and the PC’s MAC address; with the flag set it would broadcast it on VLAN 20.',
              'リレーは要求を転送するたびに hops を 1 増やします。そのため、多くのリレーを渡ってきた要求をサーバーやリレーが捨てられます。サーバーの応答の hops は 0 です。サーバーとリレーの間は両端とも UDP 67 番ポートで、クライアントの 68 番ポートへ送るのは最後の区間だけです。この PC は BROADCAST フラグを立てていないので、R1 は OFFER を、提示したアドレスと PC の MAC アドレス宛てに直接送ります。フラグが立っていれば VLAN 20 にブロードキャストします。',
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
          showTestId="relay-trace"
          withRule={ruleBreak.withRule}
          withoutRule={ruleBreak.withoutRule}
          protects={ruleBreak.protects}
        />
      ) : null}

      {unlocked ? (
        <div style={LESSON_CARD} data-testid="relay-option82">
          <div style={LESSON_LABEL}>
            {t('Option 82: choosing by switch port', 'オプション 82：スイッチのポートで選ぶ')}
          </div>
          <p style={{ margin: '0 0 8px', lineHeight: 1.7 }}>
            {t(
              `giaddr tells the server the subnet, not which device. A relay can also add option 82 (relay agent information, RFC 3046); its circuit ID names the port the request came in on. Here the server keeps ${Object.entries(
                RESERVATIONS,
              )
                .map(([id, ip]) => `${ip} for port ${id}`)
                .join(', ')}. Choose the PC’s port.`,
              `giaddr でわかるのはサブネットで、どの機器かまではわかりません。リレーはオプション 82（relay agent information、RFC 3046）を付け加えることもでき、その circuit ID は要求が入ってきたポートを表します。ここではサーバーが ${Object.entries(
                RESERVATIONS,
              )
                .map(([id, ip]) => `ポート ${id} に ${ip}`)
                .join('、')} を確保しています。PC のポートを選んでください。`,
            )}
          </p>
          <div
            role="tablist"
            aria-label={t('Switch port', 'スイッチのポート')}
            style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 8 }}
          >
            {PORTS.map((id) => (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={port === id}
                data-testid={`relay-port-${id.replace(/\//g, '-')}`}
                disabled={portRun !== null && portFlight.moving}
                onClick={() => {
                  setPort(id);
                  setPortRun(null);
                }}
                style={{ ...lessonChoice(port === id), minHeight: 44 }}
              >
                {port === id ? '✓ ' : ''}
                {id}
              </button>
            ))}
          </div>
          <PredictAndSend
            key={port}
            prefix="relay-port"
            questions={[
              {
                id: 'offer',
                question: {
                  en: `The PC is on port ${port}. Which address does the server offer?`,
                  ja: `PC はポート ${port} にいます。サーバーはどのアドレスを提示する？`,
                },
                options: portOptions,
                answer: portShown ? (portResult.selectedBy ?? undefined) : undefined,
              },
            ]}
            sendLabel={{
              en: 'Send the DISCOVER with option 82',
              ja: 'オプション 82 付きで DISCOVER を送る',
            }}
            onSend={() => {
              setPortRun((now) => (now ?? 0) + 1);
              showDiagram('relay-port-flight');
            }}
            onAgain={() => setPortRun(null)}
            revealed={portShown}
            sending={portRun !== null && portFlight.moving}
            why={
              portResult.selectedBy === 'circuit-id'
                ? {
                    en: `Offered ${portResult.offered}: R1 added circuit ID ${port}, and the server has a reservation for it inside the giaddr pool, so the port decides.`,
                    ja: `${portResult.offered} を提示します。R1 が circuit ID ${port} を付け、サーバーには giaddr のプールの中にそのポート用の確保があるので、ポートで決まります。`,
                  }
                : {
                    en: `Offered ${portResult.offered}: R1 added circuit ID ${port}, but the server keeps nothing for that port, so the pool for giaddr decides as before.`,
                    ja: `${portResult.offered} を提示します。R1 は circuit ID ${port} を付けましたが、サーバーにはそのポート用の確保がないので、これまでどおり giaddr のプールで決まります。`,
                  }
            }
          />
          <FlightChain
            testId="relay-port-flight"
            nodes={devices(working.clientVlan).map((node) =>
              node.id === 'pc' ? { ...node, note: port } : node,
            )}
            path={pathOf(portResult)}
            progress={portFlight.progress}
            moving={portFlight.moving}
            label={portFlight.progress < 0.5 ? 'DISCOVER + 82' : 'OFFER'}
          />
          {portShown ? (
            <>
              <p
                data-testid="relay-port-result"
                data-offered={portResult.offered ?? ''}
                data-selected-by={portResult.selectedBy ?? ''}
                style={{ margin: '8px 0 0', fontWeight: 700, lineHeight: 1.7 }}
              >
                {t(`Offered ${portResult.offered}.`, `${portResult.offered} を提示します。`)}
              </p>
              <div style={{ overflowX: 'auto', marginTop: 8 }}>
                <table style={{ borderCollapse: 'collapse' }}>
                  <tbody>
                    {portResult.packets.map((packet) => (
                      <tr key={packet.leg}>
                        <td style={mono}>{`${packet.message} ${packet.src} → ${packet.dst}`}</td>
                        <td style={mono}>
                          {packet.circuitId === null
                            ? t('no option 82', 'オプション 82 なし')
                            : `circuit ID ${packet.circuitId}`}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          ) : null}
          <p style={{ margin: '8px 0 0', fontSize: 13, color: 'var(--netlab-text-secondary)' }}>
            {t(
              'The server echoes option 82 back, and the relay removes it before the OFFER reaches the PC. In many networks the access switch adds option 82 instead of the router, as part of DHCP snooping.',
              'サーバーはオプション 82 をそのまま返し、リレーは OFFER を PC へ渡す前にそれを取り除きます。多くのネットワークでは、ルータではなくアクセススイッチが DHCP スヌーピングの一部としてオプション 82 を付けます。',
            )}
          </p>
        </div>
      ) : null}

      {unlocked ? (
        <LessonChallenges
          lessonId="dhcp-relay"
          challenges={dhcpRelayChallenges(checked)}
          pending={scenarioFlight.moving || portFlight.moving}
        />
      ) : null}

      {unlocked ? (
        <p style={{ margin: 0, fontSize: 13, color: 'var(--netlab-text-secondary)' }}>
          {t(
            'Simplified: only DISCOVER and OFFER are shown (REQUEST and ACK cross the relay the same way); the server offers the first address of a pool; all subnets are /24. Some routers send the relayed request from the giaddr address rather than from their interface towards the server.',
            '簡略化しています。DISCOVER と OFFER だけを示しています（REQUEST と ACK も同じようにリレーを通ります）。サーバーはプールの先頭のアドレスを提示し、サブネットはすべて /24 としました。中継した要求を、サーバー側のインターフェースではなく giaddr のアドレスから送るルータもあります。',
          )}
        </p>
      ) : null}
    </div>
  );
}

export default function DhcpRelayDemo() {
  return (
    <DemoShell
      title="DHCP relay"
      desc="One DHCP server, many VLANs: what a router does with a DHCP broadcast, and what the server reads to choose an address"
    >
      <DhcpRelayLesson />
    </DemoShell>
  );
}
