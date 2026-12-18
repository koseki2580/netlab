import { useState } from 'react';
import {
  LESSON_CARD,
  LESSON_LABEL,
  LESSON_TEAL_BUTTON,
  LESSON_TEAL_BUTTON_DISABLED,
  lessonChoice,
  predictionMark,
} from '../components/lessonStyles';
import { LessonChallenges } from '../components/LessonChallenges';
import { RuleBreak } from '../components/RuleBreak';
import { PredictAndSend } from './PredictAndSend';
import DemoShell from '../DemoShell';
import { useT } from '../localeContext';
import {
  ATTEMPT_DELAY_MS,
  NAIVE_TIMEOUT_MS,
  RTT,
  SCENARIOS,
  connectionAttempts,
  happyEyeballs,
  nat64Questions,
  oneAtATime,
  synthesize,
  translate,
  type Outcome,
  type Scenario,
} from './happyEyeballs';
import { DELAY_RANGE_MS, happyEyeballsChallenges } from './happyEyeballsChallenges';
import { happyEyeballsRuleBreak } from './happyEyeballsRuleBreak';

type Answer = 'v6-fast' | 'v4-fast' | 'v4-slow' | 'never';
const ANSWERS: readonly Answer[] = ['v6-fast', 'v4-fast', 'v4-slow', 'never'];

const SITES = ['192.0.2.33', '198.51.100.7', '203.0.113.200'] as const;

const cell: React.CSSProperties = {
  padding: 4,
  borderBottom: '1px solid var(--netlab-border)',
  fontSize: 13,
};

/** Which answer an outcome matches. */
function answerOf(outcome: Outcome): Answer {
  if (outcome.family === 'IPv6') return 'v6-fast';
  return outcome.connectedMs < 1000 ? 'v4-fast' : 'v4-slow';
}

const seconds = (ms: number) => (ms >= 1000 ? `${(ms / 1000).toFixed(2)} s` : `${ms} ms`);

/** The lesson, inside DemoShell so it reads the page's language (L023). */
function HappyEyeballsLesson() {
  const t = useT();
  const [guess, setGuess] = useState<Answer | null>(null);
  const [revealed, setRevealed] = useState(false);
  const [site, setSite] = useState<(typeof SITES)[number]>(SITES[0]);
  // REQ-718: the addresses show once both NAT64 questions are answered for this site.
  const [nat64Shown, setNat64Shown] = useState(false);
  const [delayMs, setDelayMs] = useState(ATTEMPT_DELAY_MS);
  // REQ-451: with the rule off, IPv6 and IPv4 start together (no Connection Attempt Delay).
  const [ruleBroken, setRuleBroken] = useState(false);
  const effectiveDelayMs = ruleBroken ? 0 : delayMs;
  const broken = happyEyeballs('v6-broken');
  const truth = answerOf(broken);
  const scenarioName = (scenario: Scenario) =>
    ({
      'v6-ok': t('IPv6 works', 'IPv6 が正常'),
      'v6-broken': t('IPv6 silently broken', 'IPv6 が黙って届かない'),
      'v6-slow': t('IPv6 slow (300 ms)', 'IPv6 が遅い（300 ms）'),
    })[scenario];
  const answerName = (answer: Answer) =>
    ({
      'v6-fast': t('Over IPv6, in about 20 ms', 'IPv6 で、約 20 ms'),
      'v4-fast': t('Over IPv4, in well under a second', 'IPv4 で、1 秒もかからずに'),
      'v4-slow': t('Over IPv4, after about 20 seconds', 'IPv4 で、約 20 秒後に'),
      never: t('It never connects', 'つながらない'),
    })[answer];
  const packet = translate(site);
  const nat64 = nat64Questions(site);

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
        <div style={LESSON_LABEL}>{t('Happy Eyeballs', 'Happy Eyeballs')}</div>
        <p style={{ margin: 0, lineHeight: 1.7 }}>
          {t(
            'A laptop has both IPv6 and IPv4. It looks up a site and gets both an IPv6 address (AAAA) and an IPv4 one (A). It prefers IPv6. But somewhere on the way, IPv6 packets are being dropped without any error coming back.',
            'ノート PC には IPv6 と IPv4 の両方があります。サイトを引くと、IPv6 のアドレス（AAAA）と IPv4 のアドレス（A）の両方が返ります。PC は IPv6 を優先します。ところが途中のどこかで、IPv6 のパケットがエラーも返さずに捨てられています。',
          )}
        </p>
      </div>

      <div style={LESSON_CARD} data-testid="he-predict">
        <div style={LESSON_LABEL}>{t('Predict first', 'まず予想')}</div>
        <p style={{ margin: '0 0 8px', lineHeight: 1.7 }}>
          {t(
            'A browser that follows Happy Eyeballs v2 opens the site. How does it connect?',
            'Happy Eyeballs v2 に従うブラウザがサイトを開きます。どうつながる？',
          )}
        </p>
        <div
          role="radiogroup"
          aria-label={t('Your prediction', '予想')}
          style={{ display: 'grid', gap: 6 }}
        >
          {ANSWERS.map((answer) => (
            <button
              key={answer}
              type="button"
              role="radio"
              aria-checked={guess === answer}
              data-testid={`he-guess-${answer}`}
              disabled={revealed}
              onClick={() => setGuess(answer)}
              style={{ ...lessonChoice(guess === answer), textAlign: 'left' }}
            >
              {predictionMark(answer, guess, truth, revealed)}
              {answerName(answer)}
            </button>
          ))}
        </div>
        {revealed ? (
          <p
            data-testid="he-reveal"
            data-right={String(guess === truth)}
            role="status"
            style={{ margin: '8px 0 0', lineHeight: 1.7 }}
          >
            <strong>
              {guess === truth
                ? t('As you predicted. ', '予想どおりです。')
                : t('Not what you predicted. ', '予想とちがいました。')}
            </strong>
            {t(
              `Over ${broken.family}, after ${seconds(broken.connectedMs)}. Happy Eyeballs (RFC 8305) starts IPv6 first, and if it has not connected within ${ATTEMPT_DELAY_MS} ms it starts IPv4 alongside; whichever connects first is used. A browser that tried one address at a time would wait for IPv6 to time out — about ${NAIVE_TIMEOUT_MS / 1000} s with Windows’ default (longer on Linux) — before trying IPv4.`,
              `${broken.family} で、${seconds(broken.connectedMs)} 後につながります。Happy Eyeballs（RFC 8305）はまず IPv6 を試し、${ATTEMPT_DELAY_MS} ms 以内につながらなければ IPv4 も並べて試し、先につながった方を使います。1 つずつ順に試すブラウザなら、IPv6 があきらめられるまで（Windows の初期設定で約 ${NAIVE_TIMEOUT_MS / 1000} 秒、Linux ではもっと長い）待ってから IPv4 を試します。`,
            )}
          </p>
        ) : (
          <button
            type="button"
            data-testid="he-reveal-button"
            disabled={!guess}
            style={{ ...(guess ? LESSON_TEAL_BUTTON : LESSON_TEAL_BUTTON_DISABLED), marginTop: 8 }}
            onClick={() => setRevealed(true)}
          >
            {guess
              ? t('See the race', '競争を見る')
              : t('Predict first', '先に予想を選んでください')}
          </button>
        )}
      </div>

      {revealed ? (
        <div style={LESSON_CARD} data-testid="he-table" data-rule={ruleBroken ? 'off' : 'on'}>
          {ruleBroken && (
            <p
              data-testid="he-table-broken-note"
              style={{ margin: '0 0 6px', lineHeight: 1.6, fontSize: 13 }}
            >
              <strong
                style={{
                  display: 'inline-block',
                  padding: '0 6px',
                  marginRight: 6,
                  borderRadius: 4,
                  border: '1px solid var(--netlab-accent-orange)',
                  color: 'var(--netlab-accent-orange)',
                  fontSize: 12,
                }}
              >
                {t('Rule off', '規則なし')}
              </strong>
              {t(
                `The Happy Eyeballs column starts IPv6 and IPv4 together, with no delay, and shows how many connections each opens. The delay slider is held while the rule is off; restoring it brings back your ${delayMs} ms.`,
                `Happy Eyeballs の列は、待たずに IPv6 と IPv4 を同時に始めたときの結果で、開く接続の数も示します。規則を外しているあいだ待ち時間のスライダーは固定され、元に戻すと自分の ${delayMs} ms に戻ります。`,
              )}
            </p>
          )}
          <label
            style={{
              display: 'flex',
              gap: 6,
              alignItems: 'center',
              flexWrap: 'wrap',
              marginBottom: 8,
            }}
          >
            {t('Connection Attempt Delay', '接続試行の待ち時間（Connection Attempt Delay）')}
            <input
              type="range"
              min={DELAY_RANGE_MS.min}
              max={DELAY_RANGE_MS.max}
              step={DELAY_RANGE_MS.step}
              value={delayMs}
              data-testid="he-delay"
              disabled={ruleBroken}
              onChange={(event) => setDelayMs(Number(event.target.value))}
              style={{ minHeight: 44 }}
            />
            <span style={{ fontFamily: 'monospace' }}>{`${effectiveDelayMs} ms`}</span>
          </label>
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead>
                <tr style={{ textAlign: 'left', color: 'var(--netlab-text-secondary)' }}>
                  <th style={cell}>{t('Path', '経路の状態')}</th>
                  <th style={cell}>{t('Round trip', '往復時間')}</th>
                  <th style={cell}>Happy Eyeballs</th>
                  <th style={cell}>{t('One at a time', '1 つずつ順に')}</th>
                </tr>
              </thead>
              <tbody>
                {SCENARIOS.map((scenario) => {
                  const happy = happyEyeballs(scenario, effectiveDelayMs);
                  const naive = oneAtATime(scenario);
                  const { v6, v4 } = RTT[scenario];
                  return (
                    <tr key={scenario}>
                      <td style={cell}>{scenarioName(scenario)}</td>
                      <td style={{ ...cell, fontFamily: 'monospace', whiteSpace: 'nowrap' }}>
                        {`v6 ${v6 === null ? '—' : `${v6} ms`} / v4 ${v4} ms`}
                      </td>
                      <td
                        style={{ ...cell, fontFamily: 'monospace', whiteSpace: 'nowrap' }}
                        data-testid={`he-happy-${scenario}`}
                        data-family={happy.family}
                        data-ms={happy.connectedMs}
                        data-attempts={connectionAttempts(scenario, effectiveDelayMs)}
                      >
                        {`${happy.family}, ${seconds(happy.connectedMs)}`}
                        {ruleBroken &&
                          t(
                            ` · ${connectionAttempts(scenario, effectiveDelayMs)} connections`,
                            `・接続 ${connectionAttempts(scenario, effectiveDelayMs)} 本`,
                          )}
                      </td>
                      <td
                        style={{ ...cell, fontFamily: 'monospace', whiteSpace: 'nowrap' }}
                        data-testid={`he-naive-${scenario}`}
                        data-family={naive.family}
                        data-ms={naive.connectedMs}
                      >
                        {`${naive.family}, ${seconds(naive.connectedMs)}`}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p style={{ margin: '8px 0 0', fontSize: 13, color: 'var(--netlab-text-secondary)' }}>
            {t(
              'Simplified: both DNS answers arrive together and a connection takes one round trip. Real clients that get the A answer first also wait up to 50 ms for the AAAA answer, and sort several addresses of each family.',
              '簡略化しています。2 つの DNS の答えは同時に届き、接続には 1 往復かかるものとしました。実際のクライアントは、A の答えが先に届いたときは AAAA の答えを最大 50 ms 待ち、各ファミリーの複数のアドレスを並べ替えて試します。',
            )}
          </p>
        </div>
      ) : null}

      {revealed ? (
        <RuleBreak
          {...happyEyeballsRuleBreak()}
          broken={ruleBroken}
          onBreak={setRuleBroken}
          showTestId="he-table"
        />
      ) : null}

      {revealed ? (
        <LessonChallenges lessonId="happy-eyeballs" challenges={happyEyeballsChallenges(delayMs)} />
      ) : null}

      {revealed ? (
        <div style={LESSON_CARD} data-testid="he-nat64">
          <div style={LESSON_LABEL}>
            {t('An IPv6-only network: NAT64 and DNS64', 'IPv6 だけのネットワーク：NAT64 と DNS64')}
          </div>
          <p style={{ margin: '0 0 8px', lineHeight: 1.7 }}>
            {t(
              'Many mobile networks give phones only IPv6. A site with only an IPv4 address is still reachable: the DNS64 resolver makes up an IPv6 address by putting the IPv4 address in the prefix 64:ff9b::/96, and the NAT64 on the way out turns the packet into IPv4.',
              '多くのモバイル網は、スマートフォンに IPv6 しか渡しません。それでも IPv4 のアドレスしかないサイトに届きます。DNS64 のリゾルバが IPv4 アドレスを 64:ff9b::/96 に埋め込んだ IPv6 アドレスを作り、出口の NAT64 がパケットを IPv4 に変えるからです。',
            )}
          </p>
          <div
            role="tablist"
            aria-label={t('The site’s IPv4 address', 'サイトの IPv4 アドレス')}
            style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}
          >
            {SITES.map((ip) => (
              <button
                key={ip}
                type="button"
                role="tab"
                aria-selected={site === ip}
                data-testid={`he-site-${ip}`}
                onClick={() => {
                  setSite(ip);
                  setNat64Shown(false);
                }}
                style={lessonChoice(site === ip)}
              >
                {ip}
              </button>
            ))}
          </div>
          <div style={{ marginTop: 8 }}>
            <PredictAndSend
              key={site}
              prefix="he-nat64"
              questions={[
                {
                  id: 'aaaa',
                  question: {
                    en: `The phone asks DNS64 for the site’s AAAA. Its only address is ${site}. Which IPv6 address comes back?`,
                    ja: `スマートフォンが DNS64 にサイトの AAAA を問い合わせます。サイトのアドレスは ${site} だけです。どの IPv6 アドレスが返るでしょう？`,
                  },
                  options: nat64.aaaa.options,
                  answer: nat64Shown ? nat64.aaaa.answer : undefined,
                },
                {
                  id: 'source',
                  question: {
                    en: 'The NAT64 sends the packet on to the site as IPv4. What is its source address?',
                    ja: 'NAT64 はパケットを IPv4 にしてサイトへ送ります。送り元のアドレスはどれでしょう？',
                  },
                  options: nat64.source.options,
                  answer: nat64Shown ? nat64.source.answer : undefined,
                },
              ]}
              sendLabel={{ en: 'Show the translation', ja: '変換を見る' }}
              onSend={() => setNat64Shown(true)}
              onAgain={() => setNat64Shown(false)}
              revealed={nat64Shown}
              sending={false}
              why={{
                en: `${site} is ${site
                  .split('.')
                  .map((n) => Number(n).toString(16).padStart(2, '0'))
                  .join(
                    ' ',
                  )} in hex; DNS64 puts those 32 bits after 64:ff9b::, as ${synthesize(site)}. Writing the decimal numbers as groups (64:ff9b::${site.split('.').join(':')}) would be a different address. The phone has no IPv4 address and an IPv6 one cannot go in an IPv4 header, so the NAT64 uses one of its own, ${packet.v4.src}, and remembers the mapping to send the reply back.`,
                ja: `${site} は 16 進で ${site
                  .split('.')
                  .map((n) => Number(n).toString(16).padStart(2, '0'))
                  .join(
                    ' ',
                  )} です。DNS64 はこの 32 ビットを 64:ff9b:: のあとに入れ、${synthesize(site)} とします。10 進の数をそのまま区切りに書いた 64:ff9b::${site.split('.').join(':')} は別のアドレスです。スマートフォンには IPv4 アドレスがなく、IPv6 アドレスは IPv4 のヘッダーに入らないので、NAT64 は自分の ${packet.v4.src} を使い、返事を戻せるよう対応を覚えておきます。`,
              }}
            />
          </div>
          {nat64Shown ? (
            <div style={{ overflowX: 'auto', marginTop: 8 }}>
              <table style={{ borderCollapse: 'collapse', fontSize: 13 }}>
                <tbody>
                  <tr>
                    <td style={cell}>{t('DNS64 answers (AAAA)', 'DNS64 の答え（AAAA）')}</td>
                    <td style={{ ...cell, fontFamily: 'monospace' }} data-testid="he-synth">
                      {synthesize(site)}
                    </td>
                  </tr>
                  <tr>
                    <td style={cell}>
                      {t('The phone sends (IPv6)', 'スマートフォンが送る（IPv6）')}
                    </td>
                    <td
                      style={{ ...cell, fontFamily: 'monospace', whiteSpace: 'nowrap' }}
                      data-testid="he-v6"
                    >
                      {`${packet.v6.src} → ${packet.v6.dst}`}
                    </td>
                  </tr>
                  <tr>
                    <td style={cell}>
                      {t('The NAT64 sends on (IPv4)', 'NAT64 が送り出す（IPv4）')}
                    </td>
                    <td
                      style={{ ...cell, fontFamily: 'monospace', whiteSpace: 'nowrap' }}
                      data-testid="he-v4"
                    >
                      {`${packet.v4.src} → ${packet.v4.dst}`}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          ) : null}
          <p style={{ margin: '8px 0 0', fontSize: 13, color: 'var(--netlab-text-secondary)' }}>
            {t(
              'An app that uses IPv4 addresses directly cannot be helped by DNS64; 464XLAT adds a small translator (CLAT) on the phone that turns its IPv4 into IPv6 for the NAT64 to turn back.',
              'IPv4 アドレスを直接使うアプリは DNS64 では助けられません。464XLAT は、スマートフォン上の小さな変換器（CLAT）でその IPv4 を IPv6 に変え、NAT64 で IPv4 に戻します。',
            )}
          </p>
        </div>
      ) : null}
    </div>
  );
}

export default function HappyEyeballsDemo() {
  return (
    <DemoShell
      title="Happy Eyeballs and NAT64"
      desc="Two address families, one connection: which one a client uses, and how IPv6-only networks still reach IPv4"
    >
      <HappyEyeballsLesson />
    </DemoShell>
  );
}
