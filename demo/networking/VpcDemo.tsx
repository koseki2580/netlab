import { useMemo, useState } from 'react';
import { NetlabCanvas } from '../../src/components/NetlabCanvas';
import { PacketTimeline } from '../../src/components/simulation/PacketTimeline';
import { useJourneyInFlight } from '../../src/components/simulation/usePacketInFlight';
import { SimulationProvider, useSimulation } from '../../src/simulation/SimulationContext';
import { LessonChallenges } from '../components/LessonChallenges';
import { LessonCanvas, LessonPanel, LessonSplit } from '../components/LessonPanel';
import {
  LESSON_BUTTON,
  LESSON_CARD,
  LESSON_LABEL,
  LESSON_TEAL_BUTTON,
  LESSON_TEAL_BUTTON_DISABLED,
  lessonChoice,
  predictionMark,
} from '../components/lessonStyles';
import { NetlabProvider } from '../components/PhoneNetlabProvider';
import DemoShell from '../DemoShell';
import { useGalleryLocale, useT } from '../localeContext';
import {
  VPC_CASES,
  VPC_FATES,
  VPC_START,
  readVpcTrace,
  sendVpcCase,
  vpcChallenges,
  vpcTopology,
  type VpcCaseId,
  type VpcFate,
  type VpcOutcome,
  type VpcRuns,
  type VpcSettings,
} from './vpcLesson';

const PANEL_STYLE: React.CSSProperties = {
  background: 'var(--netlab-bg-primary)',
  borderLeft: '1px solid var(--netlab-bg-surface)',
  padding: 12,
  display: 'grid',
  gap: 12,
  alignContent: 'start',
};

const TERMS: readonly (readonly [string, string, string])[] = [
  [
    'VPC 10.0.0.0/16',
    'Your private network in the cloud',
    'クラウドの中の、自分だけのネットワーク',
  ],
  [
    'Subnet',
    'A piece of it: public (10.0.1.0/24) or private (10.0.2.0/24)',
    'その一部。公開（10.0.1.0/24）と非公開（10.0.2.0/24）',
  ],
  [
    'Route table',
    'Where each subnet sends what is not local (here, the routes on the gateways)',
    '各サブネットが、外への通信をどこへ送るか（ここではゲートウェイの経路）',
  ],
  [
    'Internet gateway',
    'The way in and out of the internet. It maps public addresses to private ones; here it has one mapping, 198.51.100.1 ↔ web (10.0.1.10)',
    'インターネットとの出入口。公開アドレスとプライベートアドレスを対応づける。ここにある対応は 198.51.100.1 ↔ web（10.0.1.10）だけ',
  ],
  [
    'NAT gateway',
    'Puts its own address on what a private subnet sends out, and remembers whose it was',
    '非公開サブネットから出る通信の送信元を自分のアドレスに書き換え、だれの通信かを覚えておく',
  ],
  [
    'Security group',
    'A stateful filter in front of an instance: rules for what may come in (here one, TCP 80, on the gateway’s outside) and a memory of connections',
    'インスタンスの前のステートフルなフィルタ。受信ルール（ここでは TCP 80 の 1 つだけ、ゲートウェイの外側に置く）と、接続の記憶を持つ',
  ],
];

function useFateName() {
  const t = useT();
  return (fate: VpcFate | undefined) =>
    fate === undefined
      ? t('it is dropped', '捨てられる')
      : {
          arrives: t('It arrives', '届く'),
          filter: t('Stopped: the filter does not let it in', '止まる：フィルタが通さない'),
          'no-mapping': t(
            'Stopped: no private address is mapped to its destination',
            '止まる：宛先に対応するプライベートアドレスがない',
          ),
          'no-route': t('Stopped: a device has no route for it', '止まる：途中の機器に経路がない'),
        }[fate];
}

/** One situation at a time: predict where and why it ends, send, read why (REQ-374, REQ-681). */
function VpcSteps({
  index,
  right,
  onRight,
  onNext,
  onAgain,
}: {
  index: number;
  right: readonly boolean[];
  onRight: (value: boolean) => void;
  onNext: () => void;
  onAgain: () => void;
}) {
  const t = useT();
  const locale = useGalleryLocale();
  const fateName = useFateName();
  const { engine, isRecomputing } = useSimulation();
  const inFlight = useJourneyInFlight();
  const [guess, setGuess] = useState<VpcFate | null>(null);
  const [sent, setSent] = useState<VpcOutcome | null>(null);
  // The result waits until the packet has stopped on the diagram.
  const result = inFlight ? null : sent;
  const step = VPC_CASES[index];

  if (!step) {
    return (
      <div style={LESSON_CARD} data-testid="vpc-summary">
        <div style={LESSON_LABEL}>{t('Your predictions', '予想の結果')}</div>
        <p
          style={{ margin: 0, fontWeight: 700 }}
        >{`${right.filter(Boolean).length} / ${VPC_CASES.length}`}</p>
        <button
          type="button"
          data-testid="vpc-again"
          style={{ ...LESSON_BUTTON, minHeight: 44, marginTop: 8 }}
          onClick={onAgain}
        >
          {t('Start again', 'もう一度')}
        </button>
      </div>
    );
  }

  const send = async () => {
    const trace = await sendVpcCase(engine, step);
    if (!trace) return;
    const seen = readVpcTrace(trace);
    setSent(seen);
    onRight(seen.fate === guess);
  };

  return (
    <div style={LESSON_CARD} data-testid="vpc-step" data-case={step.id}>
      <div style={LESSON_LABEL}>{`${index + 1} / ${VPC_CASES.length}`}</div>
      <p style={{ margin: 0, lineHeight: 1.7, fontWeight: 700 }}>{step.situation[locale]}</p>
      <div
        role="radiogroup"
        aria-label={t('Your prediction', '予想')}
        style={{ display: 'grid', gap: 6, marginTop: 8 }}
      >
        {VPC_FATES.map((value) => (
          <button
            key={value}
            type="button"
            role="radio"
            aria-checked={guess === value}
            data-testid={`vpc-guess-${value}`}
            disabled={sent !== null}
            onClick={() => setGuess(value)}
            style={{ ...lessonChoice(guess === value), textAlign: 'left' }}
          >
            {predictionMark(value, guess, result?.fate, result !== null)}
            {fateName(value)}
          </button>
        ))}
      </div>
      {result === null ? (
        <button
          type="button"
          data-testid="vpc-send"
          disabled={guess === null || isRecomputing || sent !== null}
          style={{
            ...(guess === null ? LESSON_TEAL_BUTTON_DISABLED : LESSON_TEAL_BUTTON),
            marginTop: 10,
          }}
          onClick={() => void send()}
        >
          {sent !== null
            ? t('Sending…', '送信中…')
            : guess === null
              ? t('Predict first', '先に予想を選んでください')
              : t('Send it', '送ってみる')}
        </button>
      ) : (
        <div
          data-testid="vpc-result"
          data-arrived={String(result.arrived)}
          data-right={String(result.fate === guess)}
          data-reason={result.reason ?? undefined}
          role="status"
          style={{ marginTop: 10 }}
        >
          <p style={{ margin: 0, fontWeight: 700 }}>
            {result.fate === guess
              ? t('As you predicted. ', '予想どおりです。')
              : t('Not what you predicted. ', '予想とちがいました。')}
            {result.arrived
              ? t(`It reached ${result.endedAt}.`, `${result.endedAt} に届きました。`)
              : t(`It ended at ${result.endedAt}.`, `${result.endedAt} で止まりました。`)}
          </p>
          {result.rewrites.length > 0 && !result.arrived ? (
            <div style={{ ...LESSON_LABEL, marginTop: 6 }}>
              {t('Rewritten before it was stopped:', '止められる前の書き換え：')}
            </div>
          ) : null}
          {result.rewrites.length > 0 ? (
            <ul
              data-testid="vpc-rewrites"
              style={{ margin: '4px 0', paddingLeft: 20, fontFamily: 'monospace', fontSize: 13 }}
            >
              {result.rewrites.map((rewrite) => (
                <li key={rewrite}>{rewrite}</li>
              ))}
            </ul>
          ) : null}
          <p style={{ margin: '4px 0 0', lineHeight: 1.7 }}>{step.explain[locale]}</p>
          <button
            type="button"
            data-testid="vpc-next"
            style={{ ...LESSON_TEAL_BUTTON, marginTop: 10 }}
            onClick={() => {
              engine.clear();
              setGuess(null);
              setSent(null);
              onNext();
            }}
          >
            {t('Next situation', '次の場面へ')}
          </button>
        </div>
      )}
    </div>
  );
}

/** After the predictions: the same network with the learner's own rules and routes (REQ-681). */
function VpcBuild({
  settings,
  onSettings,
}: {
  settings: VpcSettings;
  onSettings: (next: VpcSettings) => void;
}) {
  const t = useT();
  const fateName = useFateName();
  const { engine } = useSimulation();
  const inFlight = useJourneyInFlight();
  const [chosen, setChosen] = useState<VpcCaseId>('web-in');
  const [last, setLast] = useState<VpcCaseId | null>(null);
  // Remounted with the network, so these belong to the present settings.
  const [runs, setRuns] = useState<VpcRuns>({});
  const names: Readonly<Record<VpcCaseId, string>> = {
    'web-in': t('Internet → web, TCP 80', 'インターネット → web、TCP 80'),
    'ssh-in': t('Internet → web, TCP 22', 'インターネット → web、TCP 22'),
    'db-out': t('db → internet, TCP 443', 'db → インターネット、TCP 443'),
    'reply-in': t('The answer to db', 'db への返事'),
    'db-in': t('Internet → 10.0.2.10', 'インターネット → 10.0.2.10'),
  };
  const choices = [
    {
      id: 'remembers',
      label: t('The filter', 'フィルタ'),
      options: [
        [true, t('Remembers connections (security group)', '接続を覚える（セキュリティグループ）')],
        [
          false,
          t('Remembers nothing (like a network ACL)', '何も覚えない（ネットワーク ACL と同じ）'),
        ],
      ],
    },
    {
      id: 'privateRoute',
      label: t(
        'Private subnet’s default route (0.0.0.0/0)',
        '非公開サブネットのデフォルトルート（0.0.0.0/0）',
      ),
      options: [
        [true, t('To the NAT gateway', 'NAT ゲートウェイへ')],
        [false, t('None', 'なし')],
      ],
    },
  ] as const;

  return (
    <>
      <div style={LESSON_CARD} data-testid="vpc-build">
        <div style={LESSON_LABEL}>{t('Set it up yourself', '自分で設定する')}</div>
        <div style={{ fontWeight: 700, margin: '4px 0' }}>
          {t('Inbound rules: let in', '受信ルール：通すもの')}
        </div>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {[80, 22].map((port) => {
            const on = settings.inbound.includes(port);
            return (
              <button
                key={port}
                type="button"
                aria-pressed={on}
                data-testid={`vpc-rule-${port}`}
                disabled={inFlight}
                style={lessonChoice(on)}
                onClick={() =>
                  onSettings({
                    ...settings,
                    inbound: on
                      ? settings.inbound.filter((other) => other !== port)
                      : [...settings.inbound, port].sort((a, b) => a - b),
                  })
                }
              >
                {`${on ? '✓ ' : ''}TCP ${port}`}
              </button>
            );
          })}
        </div>
        {choices.map((choice) => (
          <div key={choice.id}>
            <div style={{ fontWeight: 700, margin: '10px 0 4px' }}>{choice.label}</div>
            <div
              role="radiogroup"
              aria-label={choice.label}
              style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}
            >
              {choice.options.map(([value, label]) => {
                const on = settings[choice.id] === value;
                return (
                  <button
                    key={String(value)}
                    type="button"
                    role="radio"
                    aria-checked={on}
                    data-testid={`vpc-${choice.id}-${value ? 'yes' : 'no'}`}
                    disabled={inFlight}
                    style={{ ...lessonChoice(on), textAlign: 'left' }}
                    onClick={() => onSettings({ ...settings, [choice.id]: value })}
                  >
                    {`${on ? '✓ ' : ''}${label}`}
                  </button>
                );
              })}
            </div>
          </div>
        ))}
        <label style={{ display: 'block', marginTop: 10, fontWeight: 700 }}>
          {t('Connection', '接続')}
          <select
            data-testid="vpc-connection"
            value={chosen}
            onChange={(event) => setChosen(event.target.value as VpcCaseId)}
            style={{ display: 'block', minHeight: 44, width: '100%', marginTop: 4, fontSize: 14 }}
          >
            {VPC_CASES.map(({ id }) => (
              <option key={id} value={id}>
                {names[id]}
              </option>
            ))}
          </select>
        </label>
        <button
          type="button"
          data-testid="vpc-build-send"
          disabled={inFlight}
          style={{
            ...(inFlight ? LESSON_TEAL_BUTTON_DISABLED : LESSON_TEAL_BUTTON),
            marginTop: 10,
          }}
          onClick={() => {
            const situation = VPC_CASES.find((candidate) => candidate.id === chosen)!;
            void sendVpcCase(engine, situation).then((trace) => {
              if (!trace) return;
              setRuns((before) => ({ ...before, [chosen]: readVpcTrace(trace) }));
              setLast(chosen);
            });
          }}
        >
          {inFlight ? t('Sending…', '送信中…') : t('Send it', '送ってみる')}
        </button>
        <p role="status" style={{ margin: '8px 0 0', fontSize: 13 }}>
          {t(
            'Results under these settings (a change clears them):',
            'この設定での結果（設定を変えると消えます）：',
          )}
        </p>
        <ul data-testid="vpc-runs" style={{ margin: '4px 0 0', paddingLeft: 20, lineHeight: 1.7 }}>
          {VPC_CASES.map(({ id }) => {
            const run = runs[id];
            if (!run || (inFlight && id === last)) return null;
            return (
              <li key={id} data-testid={`vpc-run-${id}`} data-fate={run.fate}>
                {`${names[id]}${t(': ', '：')}${fateName(run.fate)}`}
                {run.arrived ? '' : t(` (at ${run.endedAt})`, `（${run.endedAt}）`)}
              </li>
            );
          })}
        </ul>
      </div>
      <LessonChallenges
        lessonId="vpc"
        challenges={vpcChallenges(settings, runs)}
        pending={inFlight}
      />
    </>
  );
}

/** The packet's steps, once it has stopped: they name the outcome. */
function VpcTimeline() {
  return useJourneyInFlight() ? null : <PacketTimeline />;
}

/** The lesson, inside DemoShell so it reads the page's language (L023). */
function VpcLesson() {
  const t = useT();
  const locale = useGalleryLocale();
  // Kept above the provider: each new setting builds the network, and what is below, again.
  const [settings, setSettings] = useState<VpcSettings>(VPC_START);
  const [index, setIndex] = useState(0);
  const [right, setRight] = useState<readonly boolean[]>([]);
  const topology = useMemo(() => vpcTopology(locale, settings), [locale, settings]);
  return (
    <NetlabProvider key={JSON.stringify(settings)} topology={topology}>
      <SimulationProvider useMainThread>
        <LessonSplit pinned>
          {/* Three rows of devices: at the usual share their names were under 9px. */}
          <LessonCanvas canvas={<NetlabCanvas />} pinnedShare={0.46} />
          <LessonPanel defaultWidth={480} maxWidth={760} style={PANEL_STYLE}>
            <div style={LESSON_CARD}>
              <div style={LESSON_LABEL}>
                {t('A cloud network, as devices', 'クラウドのネットワークを機器で見る')}
              </div>
              <p style={{ margin: '0 0 8px', lineHeight: 1.7 }}>
                {t(
                  'A cloud provider builds your network from software, but it behaves like routers, NAT and a firewall. Each cloud term below is drawn here as the device that does its job.',
                  'クラウドのネットワークはソフトウェアで作られていますが、ふるまいはルータ・NAT・ファイアウォールと同じです。下のクラウドの用語は、それぞれの仕事をする機器として図に描いてあります。',
                )}
              </p>
              <table
                data-testid="vpc-terms"
                style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}
              >
                <tbody>
                  {TERMS.map(([term, en, ja]) => (
                    <tr key={term}>
                      <td
                        style={{
                          padding: 4,
                          fontWeight: 700,
                          whiteSpace: 'nowrap',
                          verticalAlign: 'top',
                        }}
                      >
                        {term}
                      </td>
                      <td style={{ padding: 4 }}>{t(en, ja)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <VpcSteps
              index={index}
              right={right}
              onRight={(value) => setRight((before) => [...before, value])}
              onNext={() => setIndex((before) => before + 1)}
              onAgain={() => {
                setIndex(0);
                setRight([]);
                setSettings(VPC_START);
              }}
            />
            {index >= VPC_CASES.length ? (
              <VpcBuild settings={settings} onSettings={setSettings} />
            ) : null}
            <VpcTimeline />
          </LessonPanel>
        </LessonSplit>
      </SimulationProvider>
    </NetlabProvider>
  );
}

export default function VpcDemo() {
  return (
    <DemoShell
      title="Cloud networks (VPC)"
      desc="Subnets, gateways and a security group, as the devices that do their jobs"
    >
      <VpcLesson />
    </DemoShell>
  );
}
