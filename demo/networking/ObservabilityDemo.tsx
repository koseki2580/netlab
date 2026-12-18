import { useMemo, useRef, useState } from 'react';
import { NetlabCanvas } from '../../src/components/NetlabCanvas';
import { FlowCollectorPanel } from '../../src/components/observability/FlowCollectorPanel';
import { PacketTimeline } from '../../src/components/simulation/PacketTimeline';
import { useJourneyInFlight } from '../../src/components/simulation/usePacketInFlight';
import { SimulationProvider, useSimulation } from '../../src/simulation/SimulationContext';
import { LessonChallenges } from '../components/LessonChallenges';
import { LessonCanvas, LessonPanel, LessonSplit } from '../components/LessonPanel';
import { LESSON_BUTTON, LESSON_CARD, LESSON_LABEL, lessonChoice } from '../components/lessonStyles';
import { NetlabProvider } from '../components/PhoneNetlabProvider';
import DemoShell from '../DemoShell';
import { useT } from '../localeContext';
import {
  OBSERVABILITY_START,
  PACKETS,
  SFLOW_RATES,
  batchOf,
  buildTopology,
  observabilityChallenges,
  observedPacket,
  seenFlows,
  sendBatch,
  type BatchResult,
  type FlowName,
  type ObservabilitySettings,
} from './observabilityLesson';
import { LessonText, PredictAndSend } from './PredictAndSend';

export { buildTopology } from './observabilityLesson';

const cell: React.CSSProperties = {
  padding: 4,
  borderBottom: '1px solid var(--netlab-border)',
  fontSize: 13,
  textAlign: 'left',
};

function Choice<T extends string | number>({
  label,
  testId,
  options,
  value,
  text,
  disabled,
  onChoose,
}: {
  label: string;
  testId: string;
  options: readonly T[];
  value: T;
  text: (option: T) => string;
  disabled: boolean;
  onChoose: (option: T) => void;
}) {
  return (
    <div>
      <div style={{ fontWeight: 700, margin: '8px 0 4px', fontSize: 13 }}>{label}</div>
      <div
        role="radiogroup"
        aria-label={label}
        style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}
      >
        {options.map((option) => (
          <button
            key={option}
            type="button"
            role="radio"
            aria-checked={value === option}
            data-testid={`${testId}-${option}`}
            disabled={disabled}
            style={{ ...lessonChoice(value === option), minWidth: 44 }}
            onClick={() => onChoose(option)}
          >
            {text(option)}
          </button>
        ))}
      </div>
    </div>
  );
}

function ObservabilityLesson({
  settings,
  onSettings,
}: {
  settings: ObservabilitySettings;
  onSettings: (next: ObservabilitySettings) => void;
}) {
  const t = useT();
  const { engine, sendPacket, state } = useSimulation();
  const inFlight = useJourneyInFlight();
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<BatchResult | null>(null);
  const sending = busy || (result !== null && inFlight);
  const revealed = result !== null && !sending;
  // Each single send is another packet of the same flow, so it needs its own id.
  const singles = useRef(0);
  const flowName = (flow: FlowName) => (flow === 'dns' ? 'DNS' : t('video', '動画'));
  const packets = batchOf(settings);
  const copied = new Set(revealed ? result.samples.map((sample) => sample.place) : []);

  const run = async () => {
    setBusy(true);
    try {
      setResult(await sendBatch(engine, settings));
    } finally {
      setBusy(false);
    }
  };
  const change = (next: Partial<ObservabilitySettings>) => {
    engine.clear();
    setResult(null);
    onSettings({ ...settings, ...next });
  };

  return (
    <LessonSplit pinned>
      <LessonCanvas canvas={<NetlabCanvas />} />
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
          <LessonText testId="observability-brief">
            <strong>{t('Two ways to see traffic', '通信を見る 2 つの方法')}</strong>
            <div>
              {t(
                'R1 runs NetFlow (RFC 3954): it keeps one record per flow, that is, per set of addresses, ports and protocol, and adds every packet to its record. SW1 runs sFlow (RFC 3176): it keeps no flows. It copies the start of one packet in N to a collector, which multiplies what it receives by N.',
                'R1 では NetFlow（RFC 3954）が動いています。アドレス・ポート・プロトコルの組が同じ通信を 1 つのフローとし、フローごとに 1 件の記録を持って、通るパケットをすべて数えます。SW1 では sFlow（RFC 3176）が動いています。フローは覚えません。N 個に 1 個のパケットの先頭をコピーして収集サーバへ送り、収集サーバは受け取った数を N 倍します。',
              )}
            </div>
          </LessonText>
          <div style={LESSON_CARD}>
            <div style={LESSON_LABEL}>
              {t('The 8 packets, in the order sent', '送る 8 個のパケット（送る順）')}
            </div>
            <ol
              data-testid="observability-batch"
              style={{
                listStyle: 'none',
                margin: 0,
                padding: 0,
                display: 'grid',
                gridTemplateColumns: 'repeat(4, minmax(0, 1fr))',
                gap: 6,
              }}
            >
              {packets.map(({ place, flow, srcPort, dstPort }) => (
                <li
                  key={place}
                  data-testid={`observability-packet-${place}`}
                  data-copied={String(copied.has(place))}
                  style={{
                    border: `2px solid ${copied.has(place) ? 'var(--netlab-accent-orange)' : 'var(--netlab-border-subtle)'}`,
                    borderRadius: 6,
                    padding: 4,
                    fontSize: 12,
                  }}
                >
                  <strong>{`${place} ${flowName(flow)}`}</strong>
                  <div style={{ fontFamily: 'monospace', fontSize: 11 }}>
                    {`${srcPort}→${dstPort}`}
                  </div>
                  {copied.has(place) ? <div>{t('copied', 'コピー')}</div> : null}
                </li>
              ))}
            </ol>
            <Choice
              label={t('SW1 copies one packet in', 'SW1 がコピーする割合（何個に 1 個か）')}
              testId="observability-rate"
              options={SFLOW_RATES}
              value={settings.rate}
              text={String}
              disabled={sending}
              onChoose={(rate) => change({ rate })}
            />
            <Choice
              label={t('The DNS query is packet', 'DNS の問い合わせは何番目')}
              testId="observability-dns"
              options={packets.map(({ place }) => place)}
              value={settings.dnsAt}
              text={String}
              disabled={sending}
              onChoose={(dnsAt) => change({ dnsAt })}
            />
            <Choice
              label={t('Connections carrying the video', '動画を運ぶ接続の数')}
              testId="observability-connections"
              options={[1, 2] as const}
              value={settings.connections}
              text={String}
              disabled={sending}
              onChoose={(connections) => change({ connections })}
            />
          </div>
          <PredictAndSend
            prefix="observability"
            questions={[
              {
                id: 'records',
                question: {
                  en: 'How many flow records will R1 hold after the 8 packets?',
                  ja: '8 個のパケットのあと、R1 のフローの記録は何件？',
                },
                options: [1, 2, 3, PACKETS].map((count) => ({
                  id: String(count),
                  label: { en: String(count), ja: `${count} 件` },
                })),
                answer: result ? String(result.records.length) : undefined,
              },
              {
                id: 'seen',
                question: {
                  en: `SW1 copies every ${settings.rate === 1 ? 'packet' : `${settings.rate}th packet`}. Which traffic will the sFlow collector know about?`,
                  ja: `SW1 は ${settings.rate === 1 ? 'すべてのパケット' : `${settings.rate} 個目ごと`}にコピーします。sFlow の収集サーバに見える通信は？`,
                },
                options: [
                  { id: 'video', label: { en: 'The video only', ja: '動画だけ' } },
                  { id: 'dns', label: { en: 'The DNS query only', ja: 'DNS の問い合わせだけ' } },
                  { id: 'both', label: { en: 'Both', ja: '両方' } },
                ],
                answer: result ? seenFlows(result) : undefined,
              },
            ]}
            sendLabel={{ en: 'Send the 8 packets', ja: '8 個のパケットを送る' }}
            onSend={() => void run()}
            onAgain={() => {
              engine.clear();
              setResult(null);
            }}
            revealed={revealed}
            sending={sending}
            why={
              result
                ? {
                    en: `Packets with the same addresses, ports and protocol share a record, so R1 has ${result.records.length}, holding ${result.records.map((r) => r.packets).join(' + ')} = ${PACKETS} packets. SW1 copied ${result.samples.length === PACKETS ? 'every packet' : `only packet${result.samples.length > 1 ? 's' : ''} ${result.samples.map((s) => s.place).join(', ')}`}; the collector knows nothing of a flow none of whose packets was copied.`,
                    ja: `アドレス・ポート・プロトコルが同じパケットは同じ記録に入るので、R1 の記録は ${result.records.length} 件、中身は ${result.records.map((r) => r.packets).join(' + ')} = ${PACKETS} 個です。SW1 がコピーしたのは${result.samples.length === PACKETS ? 'すべてのパケット' : ` ${result.samples.map((s) => s.place).join('・')} 番目だけ`}です。1 個もコピーされなかったフローを、収集サーバは知りません。`,
                  }
                : undefined
            }
          />
          {revealed ? (
            <div style={LESSON_CARD} data-testid="observability-result">
              <div style={LESSON_LABEL}>{t('R1’s NetFlow records', 'R1 の NetFlow の記録')}</div>
              <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                <thead>
                  <tr>
                    <th style={cell}>{t('Flow (UDP ports)', 'フロー（UDP ポート）')}</th>
                    <th style={cell}>{t('Packets', 'パケット')}</th>
                    <th style={cell}>{t('Bytes', 'バイト')}</th>
                  </tr>
                </thead>
                <tbody>
                  {result.records.map((record) => (
                    <tr key={record.srcPort} data-testid="observability-record">
                      <td style={cell}>
                        {`${flowName(record.flow)} ${record.srcPort}→${record.dstPort}`}
                      </td>
                      <td style={cell}>{record.packets}</td>
                      <td style={cell}>{record.bytes}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <div style={{ ...LESSON_LABEL, marginTop: 10, textTransform: 'none' }}>
                {t('What the sFlow collector estimates', 'sFlow の収集サーバの見積もり')}
              </div>
              <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                <thead>
                  <tr>
                    <th style={cell} />
                    <th style={cell}>{t('Samples × N', 'サンプル数 × N')}</th>
                    <th style={cell}>{t('Really sent', '実際に送った数')}</th>
                  </tr>
                </thead>
                <tbody>
                  {(['video', 'dns'] as const).map((flow) => (
                    <tr
                      key={flow}
                      data-testid={`observability-estimate-${flow}`}
                      data-estimate={result.estimate[flow]}
                    >
                      <td style={cell}>{flowName(flow)}</td>
                      <td style={cell}>
                        {`${result.samples.filter((s) => s.flow === flow).length} × ${result.settings.rate} = ${result.estimate[flow]}`}
                      </td>
                      <td style={cell}>{result.packets.filter((p) => p.flow === flow).length}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p style={{ margin: '8px 0 0', fontSize: 13, lineHeight: 1.7 }}>
                {t(
                  'Simplified: SW1 copies exactly every Nth packet so that you can work it out. Real sFlow picks at random, one in N on average, so that regular traffic cannot hide between the samples. A real router sends a record to its collector when the flow ends or a timer runs out. NetFlow’s cost grows with the number of flows it must remember; sFlow’s does not, which is why fast switches sample.',
                  '簡略化：計算で確かめられるように、SW1 はちょうど N 個目ごとにコピーします。実際の sFlow は、規則的な通信がサンプルの間に隠れないように、平均して N 個に 1 個を無作為に選びます。実際のルータは、フローが終わるかタイマーが切れたときに記録を収集サーバへ送ります。NetFlow は覚えるフローの数だけ負担が増えますが、sFlow は増えません。高速なスイッチがサンプリングを使うのはこのためです。',
                )}
              </p>
            </div>
          ) : null}
          <LessonChallenges
            lessonId="observability"
            challenges={observabilityChallenges(result)}
            pending={sending}
          />
          <div style={LESSON_CARD}>
            <div style={LESSON_LABEL}>{t('One packet at a time', '1 個ずつ送って見る')}</div>
            <p style={{ margin: '0 0 8px', fontSize: 13, lineHeight: 1.7 }}>
              {t(
                'Each press sends one DNS query. Follow how R1’s record grows, and on which press SW1 copies one.',
                '押すたびに DNS の問い合わせを 1 個送ります。R1 の記録が増えていく様子と、何回目で SW1 がコピーするかを追えます。',
              )}
            </p>
            <button
              type="button"
              data-testid="observability-send-flow"
              disabled={sending}
              onClick={() => {
                if (result) {
                  engine.clear();
                  setResult(null);
                }
                singles.current += 1;
                void sendPacket(
                  observedPacket(53000, 53, 'dns query', `observability-udp-${singles.current}`),
                );
              }}
              style={{ ...LESSON_BUTTON, minHeight: 44 }}
            >
              {t('Send one DNS query', 'DNS の問い合わせを 1 個送る')}
            </button>
            <div style={{ marginTop: 12 }}>
              <FlowCollectorPanel traces={inFlight || busy ? [] : state.traces} />
            </div>
            {inFlight || busy ? null : (
              <div style={{ marginTop: 12 }}>
                <PacketTimeline holdUnreached />
              </div>
            )}
          </div>
        </div>
      </LessonPanel>
    </LessonSplit>
  );
}

export default function ObservabilityDemo() {
  const [settings, setSettings] = useState<ObservabilitySettings>(OBSERVABILITY_START);
  // SW1 samples at the learner's N, so a new N is a new network (REQ-680).
  const topology = useMemo(() => buildTopology(settings.rate), [settings.rate]);

  return (
    <DemoShell
      title="Flow Observability"
      desc="A router that counts every packet and a switch that copies one in N: what each can tell you."
    >
      <NetlabProvider topology={topology}>
        <SimulationProvider>
          <ObservabilityLesson settings={settings} onSettings={setSettings} />
        </SimulationProvider>
      </NetlabProvider>
    </DemoShell>
  );
}
