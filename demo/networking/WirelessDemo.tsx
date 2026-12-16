import { useMemo, useState } from 'react';
import { NetlabCanvas } from '../../src/components/NetlabCanvas';
import { NetlabProvider } from '../../src/components/NetlabProvider';
import { WirelessLinkController } from '../../src/layers/l1-physical/wireless/WirelessLinkController';
import type { NetworkTopology } from '../../src/types/topology';
import DemoShell from '../DemoShell';
import { useT } from '../localeContext';
import {
  LessonCanvas,
  LessonPanel,
  LessonSplit,
  usePhoneTopology,
} from '../components/LessonPanel';
import { LESSON_PANEL } from '../components/lessonStyles';
import { LessonChallenges } from '../components/LessonChallenges';
import { RuleBreak } from '../components/RuleBreak';
import { DISTANCE_MAX_M, DISTANCE_MIN_M, WIRELESS, wirelessChallenges } from './wirelessChallenges';
import { AirPanel, JoinPanel } from './WirelessAirPanel';
import type { AirSettings } from './wirelessAir';
import { wirelessRuleBreak } from './wirelessRuleBreak';

/** On a phone the AP stands between its stations: from one side a link ran through the other station. */
const PHONE_POSITIONS = {
  'sta-a': { x: 0, y: 0 },
  'ap-1': { x: 125, y: 0 },
  'sta-b': { x: 250, y: 0 },
};
const PHONE_CANVAS_HEIGHT = 240;

function topology(distanceMetersValue: number): NetworkTopology {
  const stationX = 180 + distanceMetersValue * 2;
  return {
    nodes: [
      {
        id: 'ap-1',
        type: 'default',
        position: { x: 160, y: 230 },
        data: {
          label: 'AP',
          role: 'access-point',
          layerId: 'l1',
          wifi: {
            role: 'access-point',
            ssid: WIRELESS.ssid,
            psk: 'correct horse battery staple',
          },
        },
      },
      {
        id: 'sta-a',
        type: 'default',
        position: { x: stationX, y: 130 },
        data: {
          label: 'Station A',
          role: 'station',
          layerId: 'l1',
          ip: '10.10.10.10',
          wifi: {
            role: 'station',
            ssid: WIRELESS.ssid,
            apId: 'ap-1',
          },
        },
      },
      {
        id: 'sta-b',
        type: 'default',
        position: { x: stationX, y: 330 },
        data: {
          label: 'Station B',
          role: 'station',
          layerId: 'l1',
          ip: '10.10.10.11',
          wifi: {
            role: 'station',
            ssid: WIRELESS.ssid,
            apId: 'ap-1',
          },
        },
      },
    ],
    edges: [
      { id: 'wifi-a', source: 'ap-1', target: 'sta-a', data: { wireless: WIRELESS } },
      { id: 'wifi-b', source: 'ap-1', target: 'sta-b', data: { wireless: WIRELESS } },
    ],
    areas: [],
    routeTables: new Map(),
  };
}

// Rendered inside DemoShell so it reads the learner's language; the page
// component itself sits outside the shell's locale provider.
function WirelessControls({
  distance,
  onDistanceChange,
  rssi,
  loss,
  played,
  onPlayed,
  broken,
  onBreak,
}: {
  readonly distance: number;
  readonly onDistanceChange: (distance: number) => void;
  readonly rssi: number;
  readonly loss: number;
  /** The last play of the two stations, once it has ended. */
  readonly played: AirSettings | null;
  readonly onPlayed: (settings: AirSettings | null) => void;
  readonly broken: boolean;
  readonly onBreak: (off: boolean) => void;
}) {
  const t = useT();
  const ruleBreak = wirelessRuleBreak();
  // The rule break speaks of the collision the question asks about.
  const [answered, setAnswered] = useState(false);
  const [draftDistance, setDraftDistance] = useState<string | null>(null);
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12, padding: 12 }}>
      <div style={LESSON_PANEL}>
        <h3 style={{ marginTop: 0 }}>{t('Radio model', '電波のモデル')}</h3>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
            <span>{t('Station distance', 'AP から端末までの距離')}</span>
            <span data-testid="wireless-distance-value" style={{ fontFamily: 'monospace' }}>
              {t(`Distance: ${distance} m`, `距離: ${distance} m`)}
            </span>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <input
              aria-label={t('Station distance', 'AP から端末までの距離')}
              aria-valuetext={`${distance} m`}
              data-testid="wireless-station-distance"
              type="range"
              min={DISTANCE_MIN_M}
              max={DISTANCE_MAX_M}
              step={1}
              value={distance}
              onChange={(event) => onDistanceChange(Number(event.currentTarget.value))}
              style={{ flex: 1, minWidth: 0 }}
            />
            <input
              data-testid="wireless-distance-input"
              aria-label={t('Station distance (m)', 'AP から端末までの距離 (m)')}
              type="number"
              min={DISTANCE_MIN_M}
              max={DISTANCE_MAX_M}
              step={1}
              // The typed text is kept while it is being edited, so a half-typed
              // "2" on the way to "200" is not snapped back to the old distance.
              value={draftDistance ?? String(distance)}
              onChange={(event) => {
                const text = event.currentTarget.value;
                setDraftDistance(text);
                const next = Number(text);
                if (Number.isInteger(next) && next >= DISTANCE_MIN_M && next <= DISTANCE_MAX_M) {
                  onDistanceChange(next);
                }
              }}
              onBlur={() => setDraftDistance(null)}
              style={{ width: 64, fontFamily: 'monospace' }}
            />
            <span aria-hidden="true">m</span>
          </div>
          <div
            aria-hidden="true"
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              fontSize: 11,
              color: 'var(--netlab-text-secondary)',
            }}
          >
            <span>{DISTANCE_MIN_M} m</span>
            <span>{DISTANCE_MAX_M} m</span>
          </div>
        </div>
        <div data-testid="wireless-rssi">RSSI: {rssi.toFixed(1)} dBm</div>
        <div data-testid="wireless-loss">
          {t('Loss: ', '損失率: ')}
          {loss}%
        </div>
        <div
          data-testid="wireless-radio-model-note"
          style={{
            marginTop: 10,
            paddingTop: 8,
            borderTop: '1px solid var(--netlab-border-subtle)',
            fontSize: 12,
            lineHeight: 1.7,
          }}
        >
          <div>
            {t(
              `How this lesson works it out: RSSI = transmit power (${WIRELESS.txPowerDbm} dBm) − free-space path loss at ${WIRELESS.bandMhz} MHz. The signal gets 20 dB weaker for every tenfold distance (about 6 dB for every doubling). Loss is 0% down to −65 dBm, then rises in a straight line, 4 points per dB, to 100% at −90 dBm.`,
              `このレッスンの計算方法：RSSI ＝ 送信電力（${WIRELESS.txPowerDbm} dBm）− ${WIRELESS.bandMhz} MHz での自由空間伝搬損失。電波は距離が 10 倍になるごとに 20 dB 弱くなります（2 倍ごとに約 6 dB）。損失率は −65 dBm までは 0% で、そこから 1 dB につき 4 ポイントずつ直線的に増え、−90 dBm で 100% になります。`,
            )}
          </div>
          <div>
            {t(
              'That loss line is this lesson’s simplification, not a rule of Wi-Fi. On real Wi-Fi, −66 dBm is a healthy signal, and loss depends on noise, interference and the data rate in use.',
              'この損失率の直線は、このレッスンだけの単純化で、Wi-Fi の決まりではありません。実際の Wi-Fi では −66 dBm は十分に強い電波で、損失率はノイズ、干渉、使っているデータレートで決まります。',
            )}
          </div>
          <div>
            {t(
              'The values shown are rounded: RSSI to one decimal place and loss to a whole percent. At 200 m the RSSI is −66.2 dBm, 1.2 dB below −65 dBm, so the rule gives 1.2 × 4 = 4.8%, shown as 5%.',
              '画面の値は丸めて表示しています。RSSI は小数第 1 位まで、損失率は整数のパーセントです。200 m では RSSI が −66.2 dBm で、−65 dBm より 1.2 dB 低いので、規則どおりなら 1.2 × 4 ＝ 4.8% になり、表示は 5% です。',
            )}
          </div>
        </div>
      </div>
      <JoinPanel />
      <AirPanel
        carrierSense={!broken}
        onPlayed={(settings) => {
          onPlayed(settings);
          if (settings) setAnswered(true);
        }}
      />
      {answered ? (
        <RuleBreak
          id={ruleBreak.id}
          rule={ruleBreak.rule}
          question={ruleBreak.question}
          options={ruleBreak.options}
          answer={ruleBreak.answer}
          broken={broken}
          onBreak={onBreak}
          showTestId="wireless-csma"
          withRule={ruleBreak.withRule}
          withoutRule={ruleBreak.withoutRule}
          protects={ruleBreak.protects}
        />
      ) : null}
      <LessonChallenges lessonId="wireless" challenges={wirelessChallenges(distance, played)} />
    </div>
  );
}

export default function WirelessDemo() {
  const [distance, setDistance] = useState(20);
  const [played, setPlayed] = useState<AirSettings | null>(null);
  // REQ-451: carrier sense turned off; stations that hear each other then collide too.
  const [broken, setBroken] = useState(false);
  const currentTopology = useMemo(() => topology(distance), [distance]);
  const controller = useMemo(() => new WirelessLinkController(WIRELESS), []);
  const rssi = controller.rssiForDistance(distance);
  const loss = controller.lossPctForDistance(distance);
  const phone = usePhoneTopology(currentTopology, PHONE_POSITIONS);

  return (
    <DemoShell
      title="Wireless 802.11"
      desc="How a signal fades with distance, how a station joins, and how two stations share one channel."
    >
      <NetlabProvider key={phone.layout} topology={phone.topology}>
        <LessonSplit>
          <LessonCanvas narrowHeight={PHONE_CANVAS_HEIGHT} canvas={<NetlabCanvas />} />
          <LessonPanel
            defaultWidth={440}
            maxWidth={680}
            style={{
              background: 'var(--netlab-bg-panel)',
              borderLeft: '1px solid var(--netlab-border-subtle)',
              color: 'var(--netlab-text-primary)',
            }}
          >
            <WirelessControls
              distance={distance}
              onDistanceChange={setDistance}
              rssi={rssi}
              loss={loss}
              played={played}
              onPlayed={setPlayed}
              broken={broken}
              onBreak={setBroken}
            />
          </LessonPanel>
        </LessonSplit>
      </NetlabProvider>
    </DemoShell>
  );
}
