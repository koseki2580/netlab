import { useState } from 'react';
import { LessonChallenges } from '../components/LessonChallenges';
import { RuleBreak } from '../components/RuleBreak';
import {
  LESSON_CARD,
  LESSON_LABEL,
  LESSON_TEAL_BUTTON,
  LESSON_TEAL_BUTTON_DISABLED,
  lessonChoice,
  predictionMark,
} from '../components/lessonStyles';
import DemoShell from '../DemoShell';
import { useGalleryLocale, useT } from '../localeContext';
import { PERIODS, POLICIES, UPLINKS, choose, meets, misses, type Uplink } from './sdwan';
import {
  LOSS_MAX_PCT,
  LOSS_STEP_PCT,
  VIDEO_LOSS_PCT,
  sdwanChallenges,
  videoPolicy,
} from './sdwanChallenges';
import { RUSH_PERIOD, sdwanRuleBreak } from './sdwanRuleBreak';

const PERIOD_NAMES: readonly (readonly [string, string])[] = [
  ['09:00', '09:00'],
  ['18:00 — evening rush', '18:00（夕方の混雑）'],
  ['20:00', '20:00'],
  ['23:00', '23:00'],
];

const cell: React.CSSProperties = {
  padding: 4,
  borderBottom: '1px solid var(--netlab-border)',
  fontSize: 13,
};

/** The lesson, inside DemoShell so it reads the page's language (L023). */
function SdwanLesson() {
  const t = useT();
  const locale = useGalleryLocale();
  const [period, setPeriod] = useState(0);
  const [guess, setGuess] = useState<Uplink['id'] | null>(null);
  const [videoGuess, setVideoGuess] = useState<Uplink['id'] | null>(null);
  const [revealed, setRevealed] = useState(false);
  const [videoLossPct, setVideoLossPct] = useState(VIDEO_LOSS_PCT);
  const [broken, setBroken] = useState(false);
  const ruleBreak = sdwanRuleBreak();
  // REQ-451: with the SLA check off, the table shows the question's case (the
  // rush, the policies as given); the learner's period and loss limit come back
  // when the rule is restored.
  const shownPeriod = broken ? RUSH_PERIOD : period;
  // After the reveal the learner may change video meetings' loss limit; the reveal itself uses the policies as given.
  const livePolicies = broken
    ? POLICIES
    : POLICIES.map((policy) => (policy.id === 'video' ? videoPolicy(videoLossPct) : policy));
  const voice = POLICIES.find((policy) => policy.id === 'voice')!;
  const voiceInRush = choose(voice, RUSH_PERIOD);
  const video = POLICIES.find((policy) => policy.id === 'video')!;
  const videoInRush = choose(video, RUSH_PERIOD);
  const answered = guess !== null && videoGuess !== null;
  const right = guess === voiceInRush && videoGuess === videoInRush;
  const questions = [
    {
      id: 'voice',
      label: t('Voice calls go over', '音声通話の回線は'),
      chosen: guess,
      choose: setGuess,
      truth: voiceInRush,
      testId: 'sdwan-guess',
    },
    {
      id: 'video',
      label: t('Video meetings go over', 'ビデオ会議の回線は'),
      chosen: videoGuess,
      choose: setVideoGuess,
      truth: videoInRush,
      testId: 'sdwan-guess-video',
    },
  ] as const;
  const linkName = (id: Uplink['id']) => UPLINKS.find((link) => link.id === id)!.name[locale];

  return (
    <div
      style={{
        maxWidth: 820,
        margin: '0 auto',
        padding: 16,
        display: 'grid',
        gridTemplateColumns: 'minmax(0, 1fr)',
        alignContent: 'start',
        gap: 12,
        overflowY: 'auto',
        height: '100%',
        boxSizing: 'border-box',
      }}
    >
      <div style={LESSON_CARD}>
        <div style={LESSON_LABEL}>SD-WAN</div>
        <p style={{ margin: 0, lineHeight: 1.7 }}>
          {t(
            'A branch office has three uplinks. SD-WAN measures each one all the time and, for every kind of traffic, sends it over the cheapest link that meets that traffic’s needs — moving it once a link’s measurements, averaged over a short window, stop meeting them.',
            '支店には 3 本の回線があります。SD-WAN は各回線をいつも測り、通信の種類ごとに、その通信の条件を満たす中でいちばん安い回線を選びます。その回線の、短い時間で平均した測定値が条件を満たさなくなれば、別の回線へ移します。',
          )}
        </p>
        <table
          data-testid="sdwan-policies"
          style={{ width: '100%', borderCollapse: 'collapse', marginTop: 8 }}
        >
          <thead>
            <tr style={{ textAlign: 'left', color: 'var(--netlab-text-secondary)' }}>
              <th style={cell}>{t('Traffic', '通信')}</th>
              <th style={cell}>{t('Needs at most', '許せる上限')}</th>
            </tr>
          </thead>
          <tbody>
            {POLICIES.map((policy) => (
              <tr key={policy.id}>
                <td style={cell}>{policy.name[locale]}</td>
                <td style={{ ...cell, fontFamily: 'monospace' }}>
                  {`${policy.sla.latencyMs} ms / ${policy.sla.jitterMs} ms / ${policy.sla.lossPct} %`}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <p style={{ margin: '4px 0 0', fontSize: 13, color: 'var(--netlab-text-secondary)' }}>
          {t(
            'Latency / jitter / loss. Cost: internet 1, LTE 2, MPLS 3 (lower is cheaper).',
            '遅延／揺らぎ／損失。費用：インターネット 1、LTE 2、MPLS 3（小さいほど安い）。',
          )}
        </p>
      </div>

      <div style={LESSON_CARD} data-testid="sdwan-predict">
        <div style={LESSON_LABEL}>{t('Predict first', 'まず予想')}</div>
        <p style={{ margin: '0 0 8px', lineHeight: 1.7 }}>
          {t(
            'At 18:00 the internet line gets busy. This is what SD-WAN measures on each line; compare it with the limits above. Which line does each kind of traffic use now?',
            '18:00 にインターネット回線が混みます。SD-WAN が測った各回線の値は次のとおりです。上の上限と見比べてください。それぞれの通信は、どの回線を使う？',
          )}
        </p>
        <table
          data-testid="sdwan-rush-measured"
          style={{ width: '100%', borderCollapse: 'collapse', marginBottom: 8 }}
        >
          <thead>
            <tr style={{ textAlign: 'left', color: 'var(--netlab-text-secondary)' }}>
              <th style={cell}>{t('Link at 18:00', '18:00 の回線')}</th>
              <th style={cell}>{t('Measured', '測定値')}</th>
              <th style={cell}>{t('Cost', '費用')}</th>
            </tr>
          </thead>
          <tbody>
            {UPLINKS.map((link) => {
              const sample = link.samples[RUSH_PERIOD]!;
              return (
                <tr key={link.id}>
                  <td style={cell}>{link.name[locale]}</td>
                  <td style={{ ...cell, fontFamily: 'monospace' }}>
                    {`${sample.latencyMs} ms / ${sample.jitterMs} ms / ${sample.lossPct} %`}
                  </td>
                  <td style={{ ...cell, fontFamily: 'monospace' }}>{link.cost}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {questions.map((question) => (
          <div key={question.id} style={{ marginTop: 8 }}>
            <div style={{ fontWeight: 700, marginBottom: 4 }}>{question.label}</div>
            <div
              role="radiogroup"
              aria-label={question.label}
              style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}
            >
              {UPLINKS.map((link) => (
                <button
                  key={link.id}
                  type="button"
                  role="radio"
                  aria-checked={question.chosen === link.id}
                  data-testid={`${question.testId}-${link.id}`}
                  disabled={revealed}
                  onClick={() => question.choose(link.id)}
                  style={lessonChoice(question.chosen === link.id)}
                >
                  {predictionMark(link.id, question.chosen, question.truth, revealed)}
                  {link.name[locale]}
                </button>
              ))}
            </div>
          </div>
        ))}
        {revealed ? (
          <p
            data-testid="sdwan-reveal"
            data-right={String(right)}
            role="status"
            style={{ margin: '8px 0 0', lineHeight: 1.7 }}
          >
            <strong>
              {right
                ? t('As you predicted. ', '予想どおりです。')
                : t('Not what you predicted. ', '予想とちがいました。')}
            </strong>
            {t(
              `The busy internet line misses the limits of both. Voice goes to ${linkName(voiceInRush)}: it meets voice’s needs and costs less than MPLS. Video meetings allow only ${video.sla.lossPct} % loss, so LTE’s 1 % rules it out and they go to ${linkName(videoInRush)}, the dearest line. The same rush, two answers.`,
              `混んだインターネット回線は、どちらの条件も満たしません。音声通話は ${linkName(voiceInRush)}へ移ります。通話の条件を満たし、MPLS より安いからです。ビデオ会議が許す損失は ${video.sla.lossPct} % までなので、1 % 失う LTE は使えず、いちばん高い ${linkName(videoInRush)}へ移ります。同じ混雑でも、答えは通信ごとにちがいます。`,
            )}
          </p>
        ) : (
          <button
            type="button"
            data-testid="sdwan-reveal-button"
            disabled={!answered}
            style={{
              ...(answered ? LESSON_TEAL_BUTTON : LESSON_TEAL_BUTTON_DISABLED),
              marginTop: 8,
            }}
            onClick={() => {
              setRevealed(true);
              setPeriod(RUSH_PERIOD);
            }}
          >
            {answered
              ? t('See what SD-WAN does', 'SD-WAN の判断を見る')
              : t('Predict both first', '先に 2 つとも予想してください')}
          </button>
        )}
      </div>

      {revealed ? (
        <div style={LESSON_CARD} data-testid="sdwan-periods" data-broken={String(broken)}>
          {broken ? (
            <p
              data-testid="sdwan-rule-off"
              style={{
                margin: '0 0 6px',
                fontSize: 13,
                fontWeight: 700,
                color: 'var(--netlab-accent-red)',
              }}
            >
              {t(
                'Rule off: SD-WAN does not compare the measurements and always uses the cheapest link. As in the question, this is 18:00 with the limits as given. The time and the slider are locked until the rule is restored.',
                '規則なし：SD-WAN は測定値を比べず、いつもいちばん安い回線を使っています。問題と同じく 18:00、上限は最初のままです。規則を元に戻すまで時刻とスライダーは変えられません。',
              )}
            </p>
          ) : null}
          <div role="tablist" style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {Array.from({ length: PERIODS }, (_, index) => (
              <button
                key={index}
                type="button"
                role="tab"
                aria-selected={shownPeriod === index}
                data-testid={`sdwan-period-${index}`}
                disabled={broken}
                onClick={() => setPeriod(index)}
                style={lessonChoice(shownPeriod === index)}
              >
                {t(...PERIOD_NAMES[index]!)}
              </button>
            ))}
          </div>
          <label
            style={{
              display: 'flex',
              gap: 6,
              alignItems: 'center',
              marginTop: 8,
              flexWrap: 'wrap',
            }}
          >
            {t('Video meetings may lose at most', 'ビデオ会議が許す損失の上限')}
            <input
              type="range"
              min={0}
              max={LOSS_MAX_PCT}
              step={LOSS_STEP_PCT}
              value={broken ? VIDEO_LOSS_PCT : videoLossPct}
              data-testid="sdwan-video-loss"
              disabled={broken}
              onChange={(event) => setVideoLossPct(Number(event.target.value))}
              style={{ minHeight: 44 }}
            />
            <span style={{ fontFamily: 'monospace' }} data-testid="sdwan-video-loss-value">
              {`${broken ? VIDEO_LOSS_PCT : videoLossPct} %`}
            </span>
          </label>
          <table style={{ width: '100%', borderCollapse: 'collapse', marginTop: 8 }}>
            <thead>
              <tr style={{ textAlign: 'left', color: 'var(--netlab-text-secondary)' }}>
                <th style={cell}>{t('Link', '回線')}</th>
                <th style={cell}>{t('Measured', '測定値')}</th>
                {livePolicies.map((policy) => (
                  <th key={policy.id} style={cell}>
                    {policy.name[locale]}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {UPLINKS.map((link) => {
                const sample = link.samples[shownPeriod]!;
                return (
                  <tr key={link.id}>
                    <td style={cell}>{link.name[locale]}</td>
                    <td
                      style={{ ...cell, fontFamily: 'monospace' }}
                    >{`${sample.latencyMs} / ${sample.jitterMs} / ${sample.lossPct}`}</td>
                    {livePolicies.map((policy) => {
                      const chosen = choose(policy, shownPeriod, !broken) === link.id;
                      const ok = meets(sample, policy);
                      return (
                        <td
                          key={policy.id}
                          data-testid={`sdwan-cell-${link.id}-${policy.id}`}
                          data-chosen={String(chosen)}
                          data-meets={String(ok)}
                          title={ok ? '' : misses(link, policy, shownPeriod).join(', ')}
                          style={{
                            ...cell,
                            whiteSpace: 'nowrap',
                            fontWeight: chosen ? 700 : 400,
                            color: ok ? undefined : 'var(--netlab-text-secondary)',
                          }}
                        >
                          {chosen
                            ? ok
                              ? t('◉ uses it', '◉ 使う')
                              : t('◉ uses it ✕ misses', '◉ 使う ✕ 条件外')
                            : ok
                              ? t('meets', '条件内')
                              : t('✕ misses', '✕ 条件外')}
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
          </table>
          <p style={{ margin: '8px 0 0', fontSize: 13, color: 'var(--netlab-text-secondary)' }}>
            {t(
              'Real SD-WAN measures with probes every few seconds; here four moments of a day stand for that. The rule is the same: the cheapest link that meets the traffic’s needs.',
              '実際の SD-WAN は数秒おきに試験パケットで測ります。ここでは 1 日の 4 つの時点で代わりに見せています。決め方は同じで、条件を満たす中でいちばん安い回線です。',
            )}
          </p>
        </div>
      ) : null}
      {revealed ? (
        <RuleBreak
          id={ruleBreak.id}
          rule={ruleBreak.rule}
          question={ruleBreak.question}
          options={ruleBreak.options}
          answer={ruleBreak.answer}
          broken={broken}
          onBreak={setBroken}
          withRule={ruleBreak.withRule}
          withoutRule={ruleBreak.withoutRule}
          protects={ruleBreak.protects}
          showTestId="sdwan-periods"
        />
      ) : null}
      {revealed ? (
        <LessonChallenges
          lessonId="sd-wan"
          challenges={sdwanChallenges({ period, videoLossPct })}
        />
      ) : null}
    </div>
  );
}

export default function SdwanDemo() {
  return (
    <DemoShell
      title="SD-WAN"
      desc="Each kind of traffic on the cheapest link that meets its needs, moved as the links change"
    >
      <SdwanLesson />
    </DemoShell>
  );
}
