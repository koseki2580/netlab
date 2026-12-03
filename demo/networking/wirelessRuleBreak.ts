/**
 * "What if a rule broke?" for the wireless lesson (REQ-451): physical carrier
 * sense, the "listen before talk" of the 802.11 DCF (IEEE 802.11-2020
 * §10.3.2.1 CS/CCA, §10.3.4 DCF access): a station that hears another station
 * transmitting defers. With it off, two stations that hear each other collide
 * at the AP just as two hidden stations do.
 */
import type { Bilingual } from '../components/LessonChallenges';
import {
  detectHiddenNodeCollision,
  type HiddenNodeTransmission,
} from '../../src/layers/l1-physical/wireless/CsmaCa';

export interface RuleBreakSpec {
  readonly id: string;
  readonly rule: Bilingual;
  readonly question: Bilingual;
  readonly options: readonly { readonly id: string; readonly label: Bilingual }[];
  readonly answer: string;
  readonly withRule: Bilingual;
  readonly withoutRule: Bilingual;
  readonly protects: Bilingual;
}

export type StationLayout = 'heard' | 'hidden';

/** sta-a and sta-b, both in reach of the AP, either hearing each other or not. */
export function stations(layout: StationLayout): HiddenNodeTransmission[] {
  const hears = layout === 'heard';
  return [
    { stationId: 'sta-a', apReachable: true, peerReachableStationIds: hears ? ['sta-b'] : [] },
    { stationId: 'sta-b', apReachable: true, peerReachableStationIds: hears ? ['sta-a'] : [] },
  ];
}

/** The stations whose frames collide at the AP when both have a frame at once. */
export function collided(layout: StationLayout, carrierSense: boolean): string[] {
  return detectHiddenNodeCollision(
    { apId: 'ap-1', transmissions: stations(layout) },
    { carrierSense },
  ).collidedStationIds;
}

/** The stations as the lesson's canvas names them. */
const NAMES: Readonly<Record<string, string>> = { 'sta-a': 'Station A', 'sta-b': 'Station B' };
const list = (ids: readonly string[], none: string) =>
  ids.length ? ids.map((id) => NAMES[id] ?? id).join(', ') : none;

export function wirelessRuleBreak(): RuleBreakSpec {
  const on = { heard: collided('heard', true), hidden: collided('hidden', true) };
  const off = { heard: collided('heard', false), hidden: collided('hidden', false) };
  const answer =
    off.heard.length > 0 ? 'heard-collide' : off.hidden.length === 0 ? 'hidden-fixed' : 'nothing';
  return {
    id: 'wireless-carrier-sense',
    rule: {
      en: 'Before sending, a station listens to the channel, and while it hears another station transmitting it waits (carrier sense, IEEE 802.11 DCF).',
      ja: '端末は送信の前にチャネルを聞き、ほかの端末の送信が聞こえている間は待ちます（キャリアセンス、IEEE 802.11 の DCF）。',
    },
    question: {
      en: 'Station A and Station B both have a frame for the AP at the same moment. If stations stopped listening before they send, what would the CSMA/CA panel show, with and without the hidden-node problem?',
      ja: 'Station A と Station B が同時に AP 宛てのフレームを持っています。端末が送信前にチャネルを聞かなくなったら、隠れ端末問題がある場合とない場合で、CSMA/CA の欄はどう変わるでしょう？',
    },
    options: [
      {
        id: 'nothing',
        label: {
          en: 'Nothing changes: the AP decides which station may send, so the stations never talk over each other.',
          ja: '何も変わらない。どの端末が送るかは AP が決めるので、端末どうしが重なることはない。',
        },
      },
      {
        id: 'heard-collide',
        label: {
          en: 'Stations that hear each other now collide too, exactly like hidden stations.',
          ja: '互いに聞こえる端末どうしも、隠れ端末と同じように衝突するようになる。',
        },
      },
      {
        id: 'hidden-fixed',
        label: {
          en: 'The hidden-node collision goes away, because the stations no longer wait on each other.',
          ja: '端末が互いを待たなくなるので、隠れ端末の衝突が消える。',
        },
      },
    ],
    answer,
    withRule: {
      en: `With carrier sense, stations that hear each other do not collide (collided: ${list(on.heard, 'none')}): one hears the other and waits. Only hidden stations, which cannot hear each other, collide: ${list(on.hidden, 'none')}.`,
      ja: `キャリアセンスがあると、互いに聞こえる端末は衝突しません（衝突：${list(on.heard, 'なし')}）。一方が相手の送信を聞いて待つからです。衝突するのは互いに聞こえない隠れ端末だけで、${list(on.hidden, 'なし')} です。`,
    },
    withoutRule: {
      en: `Without it, stations that hear each other collide too: ${list(off.heard, 'none')}, the same ${off.heard.length} stations as in the hidden layout (${list(off.hidden, 'none')}). Hearing the other station no longer helps, because nobody listens. In 802.11 the AP does not schedule who sends; each station decides for itself.`,
      ja: `キャリアセンスがないと、互いに聞こえる端末どうしも衝突します。衝突は ${list(off.heard, 'なし')} で、隠れ端末の場合（${list(off.hidden, 'なし')}）と同じ ${off.heard.length} 台です。誰も聞いていないので、相手の送信が聞こえても役に立ちません。802.11 では、誰が送るかを AP が割り当てるのではなく、各端末が自分で判断します。`,
    },
    protects: {
      en: `Carrier sense is what keeps stations that share a channel from talking over each other, without any central scheduler. It works only between stations that hear each other, which is exactly why hidden stations still collide (${list(on.hidden, 'none')}) even with the rule on. RTS/CTS is the fix for them: the AP's CTS is heard by both, so the station that did not hear the RTS still waits.`,
      ja: `キャリアセンスは、中央で送信を割り当てる仕組みがなくても、同じチャネルを使う端末どうしが重ならないようにする規則です。ただし効くのは互いに聞こえる端末の間だけです。だから規則があっても、隠れ端末（${list(on.hidden, 'なし')}）は衝突します。その対策が RTS/CTS で、AP が返す CTS は両方の端末に届くので、RTS が聞こえなかった端末も待つようになります。`,
    },
  };
}
