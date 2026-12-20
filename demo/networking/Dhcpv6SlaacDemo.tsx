import { useMemo, useState } from 'react';
import { NetlabCanvas } from '../../src/components/NetlabCanvas';
import { NetlabProvider } from '../components/PhoneNetlabProvider';
import type { RouterAdvertisementResult } from '../../src/simulation/icmpv6';
import type { NetworkTopology } from '../../src/types/topology';
import DemoShell from '../DemoShell';
import { useT } from '../localeContext';
import { LESSON_CARD, LESSON_LABEL, lessonChoice } from '../components/lessonStyles';
import { LessonCanvas, LessonPanel, LessonSplit } from '../components/LessonPanel';
import { LessonChallenges } from '../components/LessonChallenges';
import { RuleBreak } from '../components/RuleBreak';
import {
  RA_PREFIX,
  dhcpv6SlaacChallenges,
  resolveSlaacMode,
  type SlaacFlags as Mode,
} from './dhcpv6SlaacChallenges';
import {
  RULE_BREAK_FLAGS,
  dhcpv6SlaacRuleBreak,
  prefixAutonomous,
  resolveIgnoringFlags,
} from './dhcpv6SlaacRuleBreak';
import { HOST_LINK_LOCAL, connectMessages, dhcpv6Questions, dhcpv6Why } from './dhcpv6Messages';
import { LessonText, PredictAndSend } from './PredictAndSend';

/** `hostAddress`: the host's IPv6 address, its link-local one until it has another. */
function buildTopology(hostAddress: string): NetworkTopology {
  return {
    nodes: [
      {
        id: 'router-1',
        type: 'router',
        position: { x: 220, y: 170 },
        data: {
          label: 'Router',
          role: 'router',
          layerId: 'l3',
          interfaces: [
            {
              id: 'eth0',
              name: 'eth0',
              ipAddress: '10.10.0.1',
              prefixLength: 24,
              ipv6Address: '2001:db8:30::1',
              prefixLength6: 64,
              macAddress: '02:00:00:00:30:01',
            },
          ],
        },
      },
      {
        id: 'host-1',
        type: 'client',
        position: { x: 520, y: 170 },
        data: {
          label: 'IPv6 Host',
          role: 'client',
          layerId: 'l7',
          // Drawn under the host: the address this lesson is about. Only as
          // `ipv6`: `ip` is the IPv4 address, and set to the same address it
          // drew the line twice (REQ-797).
          ipv6: hostAddress,
          mac: '02:00:00:00:00:0a',
        },
      },
    ],
    edges: [{ id: 'e-router-host', source: 'router-1', target: 'host-1' }],
    areas: [],
    routeTables: new Map(),
  };
}

/** The mode in words, not the identifier the simulator uses for it. */
function modeName(
  mode: RouterAdvertisementResult['mode'],
  t: (en: string, ja: string) => string,
): string {
  switch (mode) {
    case 'dhcpv6-address':
      return t('DHCPv6 address', 'DHCPv6 でアドレス取得');
    case 'slaac-with-dhcpv6-other':
      return t('SLAAC + stateless DHCPv6 (DNS only)', 'SLAAC ＋ DHCPv6（DNS などだけ）');
    case 'slaac-only':
      return t('SLAAC only', 'SLAAC のみ');
  }
}

const FLAG_BUTTONS: readonly { mode: Mode; testId: string; label: string }[] = [
  { mode: 'managed', testId: 'dhcpv6-flag-m1', label: 'M=1 O=0' },
  { mode: 'other', testId: 'dhcpv6-flag-m0-o1', label: 'M=0 O=1' },
  { mode: 'slaac', testId: 'dhcpv6-flag-m0-o0', label: 'M=0 O=0' },
];

/** The messages of one connection, in order. */
function Messages({ mode }: { mode: Mode }) {
  const t = useT();
  return (
    <div style={LESSON_CARD}>
      <div style={LESSON_LABEL}>
        {t('What was sent on the link, in order', 'リンクに流れたメッセージ（順番どおり）')}
      </div>
      <ol data-testid="dhcpv6-messages" style={{ margin: 0, paddingLeft: 20, lineHeight: 1.6 }}>
        {connectMessages(mode).map((message, index) => (
          <li key={index} style={{ marginBottom: 6 }}>
            <strong>
              {message.from === 'host' ? t('Host', 'ホスト') : t('Router', 'ルータ')}:{' '}
              {message.name}
            </strong>{' '}
            <span style={{ fontFamily: 'monospace', whiteSpace: 'nowrap' }}>→ {message.to}</span>
            <div style={{ overflowWrap: 'anywhere' }}>{t(message.says.en, message.says.ja)}</div>
          </li>
        ))}
      </ol>
      <div style={{ fontSize: 12, lineHeight: 1.6, color: 'var(--netlab-text-secondary)' }}>
        {t(
          'ff02::2 is all routers, ff02::1 all nodes and ff02::1:2 all DHCPv6 servers and relays on the link. The host’s check that nobody else uses its new address (a Neighbor Solicitation for it) is left out.',
          'ff02::2 はリンク上の全ルータ、ff02::1 は全ノード、ff02::1:2 は全 DHCPv6 サーバーとリレーあてです。新しいアドレスをほかのだれも使っていないかを確かめる Neighbor Solicitation は省いています。',
        )}
      </div>
    </div>
  );
}

/** The lesson, inside DemoShell so it reads the page's language (L023). */
function Dhcpv6Lesson() {
  const t = useT();
  const [mode, setMode] = useState<Mode>('managed');
  /** The host has been connected under the flags chosen. */
  const [connected, setConnected] = useState(false);
  // REQ-451: the flags chosen before the host stopped running DHCPv6; null while it runs it.
  const [beforeBreak, setBeforeBreak] = useState<Mode | null>(null);
  const broken = beforeBreak !== null;
  const onBreak = (off: boolean) => {
    if (off) {
      setBeforeBreak(mode);
      setMode(RULE_BREAK_FLAGS);
    } else if (beforeBreak) {
      setMode(beforeBreak);
      setBeforeBreak(null);
    }
  };
  const resolved = useMemo(
    () => (broken ? resolveIgnoringFlags(mode) : resolveSlaacMode(mode)),
    [mode, broken],
  );
  const shown = connected || broken;
  const address = shown && resolved.address !== 'unassigned' ? resolved.address : HOST_LINK_LOCAL;
  const topology = useMemo(() => buildTopology(address), [address]);
  const ruleBreak = dhcpv6SlaacRuleBreak();
  const autonomous = prefixAutonomous(mode);

  return (
    <LessonSplit pinned>
      {/* The provider reads its topology once: the key draws the host's new address. */}
      <LessonCanvas
        canvas={
          <NetlabProvider key={address} topology={topology}>
            <NetlabCanvas />
          </NetlabProvider>
        }
      />
      <LessonPanel
        defaultWidth={460}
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
              {t(
                'Three flags tell a new host what to do',
                '3 つのフラグが、新しいホストにすることを伝える',
              )}
            </strong>
            <div>
              {t(
                'An IPv6 host starts with a link-local address (fe80::…), good only on its own link. To learn more it asks for a router, and the Router Advertisement (RA) that answers carries flags (RFC 4861). M: addresses are available from DHCPv6. O: other settings, such as a DNS server, are. A, on the prefix: hosts may make an address from this prefix.',
                'IPv6 のホストは、最初は自分のリンクの中だけで使えるリンクローカルアドレス（fe80::…）しか持ちません。そこでルータを探し、返ってきたルータ広告（RA）のフラグを読みます（RFC 4861）。M：アドレスは DHCPv6 でもらえる。O：DNS サーバーなど、それ以外の設定は DHCPv6 でもらえる。A（プレフィックスに付く）：このプレフィックスから自分でアドレスを作ってよい。',
              )}
            </div>
          </LessonText>
          <div style={LESSON_CARD}>
            <div style={LESSON_LABEL}>{t('The router’s flags', 'ルータのフラグ')}</div>
            <div role="group" style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
              {FLAG_BUTTONS.map((flag) => (
                <button
                  key={flag.mode}
                  type="button"
                  data-testid={flag.testId}
                  aria-pressed={mode === flag.mode}
                  disabled={broken}
                  style={lessonChoice(mode === flag.mode)}
                  onClick={() => {
                    setMode(flag.mode);
                    setConnected(false);
                  }}
                >
                  {mode === flag.mode ? '✓ ' : ''}
                  {flag.label}
                </button>
              ))}
            </div>
            <div
              data-testid="ra-prefix"
              style={{ marginTop: 8, fontFamily: 'monospace', fontSize: 13 }}
              data-autonomous={String(autonomous)}
            >
              {t(
                `RA prefix: ${RA_PREFIX}, A=${autonomous ? 1 : 0} (${autonomous ? 'hosts may build their own address from it' : 'not for building an address'})`,
                `RA のプレフィックス: ${RA_PREFIX}、A=${autonomous ? 1 : 0}（${autonomous ? 'ホストが自分でアドレスを作れる' : 'アドレスを作るためのものではない'}）`,
              )}
            </div>
          </div>
          {broken ? null : (
            <PredictAndSend
              key={mode}
              prefix="dhcpv6"
              questions={dhcpv6Questions(mode, connected)}
              sendLabel={{ en: 'Connect the host', ja: 'ホストをつなぐ' }}
              onSend={() => setConnected(true)}
              onAgain={() => setConnected(false)}
              revealed={connected}
              sending={false}
              why={dhcpv6Why(mode)}
            />
          )}
          {connected && !broken ? <Messages mode={mode} /> : null}
          {shown ? (
            <div
              data-testid="dhcpv6-readout"
              data-broken={String(broken)}
              style={{
                border: '1px solid var(--netlab-border-subtle)',
                borderRadius: 8,
                padding: 12,
                fontFamily: 'monospace',
                fontSize: 13,
              }}
            >
              {broken ? (
                <p
                  data-testid="dhcpv6-rule-off"
                  style={{
                    margin: '0 0 6px',
                    fontFamily: 'inherit',
                    fontWeight: 700,
                    color: 'var(--netlab-accent-red)',
                  }}
                >
                  {t(
                    `Rule off: this host never runs DHCPv6. With A=0 it builds no address, so it has ${resolved.address === 'unassigned' ? 'no global address' : resolved.address} and ${resolved.dns === 'none' ? 'no DNS server' : `DNS ${resolved.dns}`}. The flags stay at M=1 until the rule is restored.`,
                    `規則なし：このホストは DHCPv6 を使いません。A=0 なので自分でもアドレスを作らず、${resolved.address === 'unassigned' ? 'グローバルアドレスはなく' : `アドレスは ${resolved.address} で`}、${resolved.dns === 'none' ? 'DNS サーバーもありません' : `DNS は ${resolved.dns} です`}。規則を元に戻すまでフラグは M=1 のままです。`,
                  )}
                </p>
              ) : null}
              <div data-testid="slaac-mode">
                {t('Mode: ', 'モード: ')}
                {modeName(resolved.mode, t)}
              </div>
              <div data-testid="host-ipv6">
                {t('Host IPv6: ', 'ホストの IPv6: ')}
                {resolved.address === 'unassigned'
                  ? t('unassigned', '未割り当て')
                  : resolved.address}
              </div>
              <div data-testid="host-dns">
                DNS: {resolved.dns === 'none' ? t('none', 'なし') : resolved.dns}
              </div>
            </div>
          ) : null}
          <p
            data-testid="dhcpv6-lease-note"
            style={{
              margin: 0,
              fontSize: 12,
              lineHeight: 1.6,
              color: 'var(--netlab-text-secondary)',
            }}
          >
            {t(
              'Each connection here is a new host. On a host that already has a DHCPv6 address, changing M from 1 to 0 does not take it away: real hosts keep it until its lease lifetime expires. And many hosts no longer put their MAC in the second half of an address they make: they use a random-looking value instead, stable on each network (RFC 7217, RFC 8064).',
              'ここでは毎回、新しいホストをつなぎます。DHCPv6 のアドレスをすでに持つホストでは、M を 1 から 0 に変えてもアドレスは消えません。実際のホストはリース期間が切れるまで、そのアドレスを使い続けます。また、自分で作るアドレスの後ろ半分に MAC を使わないホストが増えています。代わりに、ネットワークごとに決まる、ばらばらに見える値を使います（RFC 7217、RFC 8064）。',
            )}
          </p>
          <RuleBreak
            id={ruleBreak.id}
            rule={ruleBreak.rule}
            question={ruleBreak.question}
            options={ruleBreak.options}
            answer={ruleBreak.answer}
            broken={broken}
            onBreak={onBreak}
            showTestId="dhcpv6-readout"
            withRule={ruleBreak.withRule}
            withoutRule={ruleBreak.withoutRule}
            protects={ruleBreak.protects}
          />
          <LessonChallenges
            lessonId="dhcpv6"
            challenges={dhcpv6SlaacChallenges(beforeBreak ?? mode)}
            pending={!connected}
          />
        </div>
      </LessonPanel>
    </LessonSplit>
  );
}

export default function Dhcpv6SlaacDemo() {
  return (
    <DemoShell
      title="DHCPv6 And Stateful SLAAC"
      desc="Set the flags in a router’s advertisement, predict what a new host does, then connect it."
    >
      <Dhcpv6Lesson />
    </DemoShell>
  );
}
