/**
 * "What if a rule broke?" for the real-time web lesson (REQ-451): RFC 9110
 * §9.2.2 — "A client SHOULD NOT automatically retry a request with a
 * non-idempotent method unless it has some means to know that the request
 * semantics are actually idempotent, regardless of the method, or some means
 * to detect that the original request was never applied." A client that
 * resends every request after a dropped connection applies POST and PATCH
 * twice.
 */
import type { Bilingual } from '../components/LessonChallenges';
import { REQUESTS, START, isIdempotent, type ShopRequest, type ShopState } from './websocket';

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

export interface AfterDrop {
  /** The requests the client sent again. */
  readonly resent: readonly ShopRequest['id'][];
  /** What the server holds at the end. */
  readonly state: ShopState;
}

/**
 * Every request reaches the server and the connection drops before each
 * response; the client resends the idempotent ones (the rule) or all of them.
 */
export function afterDrop(resendAll: boolean): AfterDrop {
  let state = START;
  const resent: ShopRequest['id'][] = [];
  for (const request of REQUESTS) {
    state = request.apply(state);
    if (resendAll || isIdempotent(request.method)) {
      resent.push(request.id);
      state = request.apply(state);
    }
  }
  return { resent, state };
}

type Claim = Pick<ShopState, 'orders' | 'points'>;

const methodsOf = (ids: readonly ShopRequest['id'][]) =>
  ids.map((id) => REQUESTS.find((r) => r.id === id)!.method);

export function websocketRuleBreak(): RuleBreakSpec {
  const on = afterDrop(false);
  const off = afterDrop(true);
  const once = on.state;
  const pointsAdded = once.points - START.points;
  const claims: Record<string, Claim> = {
    same: { orders: once.orders, points: once.points },
    'post-only': { orders: off.state.orders, points: once.points },
    doubled: { orders: off.state.orders, points: off.state.points },
  };
  const answer =
    Object.keys(claims).find(
      (id) => claims[id]!.orders === off.state.orders && claims[id]!.points === off.state.points,
    ) ?? 'same';
  const label = (claim: Claim): Bilingual => ({
    en: `${claim.orders} order${claim.orders === 1 ? '' : 's'} and points = ${claim.points}`,
    ja: `注文 ${claim.orders} 件、points = ${claim.points}`,
  });
  const lab = (id: string, en: string, ja: string): Bilingual => {
    const l = label(claims[id]!);
    return { en: `${l.en}: ${en}`, ja: `${l.ja}。${ja}` };
  };
  return {
    id: 'websocket-retry',
    rule: {
      en: 'A client should not automatically resend a request whose method is not idempotent unless it knows the request was never applied (RFC 9110 §9.2.2, “SHOULD NOT”).',
      ja: '冪等でないメソッドのリクエストは、適用されなかったとわかっている場合を除き、クライアントが自動で送り直すべきではありません（RFC 9110 §9.2.2、SHOULD NOT）。',
    },
    question: {
      en: `Each of the ${REQUESTS.length} requests above reached the server, and each time the connection dropped before the response came back. If the client resent every one of them automatically, whatever its method, what would the server hold at the end?`,
      ja: `上の ${REQUESTS.length} つのリクエストはどれもサーバーに届きましたが、毎回応答が返る前に接続が切れました。クライアントがメソッドに関係なく全部を自動で送り直したら、最後にサーバーはどんな状態になるでしょう？`,
    },
    options: [
      {
        id: 'same',
        label: lab(
          'same',
          'the server notices a repeated request and ignores it.',
          'サーバーが同じリクエストの繰り返しに気づいて無視するから。',
        ),
      },
      {
        id: 'post-only',
        label: lab(
          'post-only',
          'only the order repeats; PATCH carries the change itself, so a second copy does nothing.',
          '繰り返されるのは注文だけ。PATCH は変更内容そのものを運ぶので、2 回目は何も起こさないから。',
        ),
      },
      {
        id: 'doubled',
        label: lab(
          'doubled',
          'the order and the points both repeat.',
          '注文もポイントも 2 回適用されるから。',
        ),
      },
    ],
    answer,
    withRule: {
      en: `Resending only the idempotent ones (${methodsOf(on.resent).join(', ')}), the server ends with name = ${once.name}, cart = [${once.cart.join(', ')}], ${once.orders} order and points = ${once.points}: just as if each request had arrived once.`,
      ja: `冪等なもの（${methodsOf(on.resent).join('、')}）だけを送り直すと、サーバーの最後の状態は name = ${once.name}、cart = [${once.cart.join(', ')}]、注文 ${once.orders} 件、points = ${once.points} です。どのリクエストも 1 回届いたときと同じです。`,
    },
    withoutRule: {
      en: `Resending all ${off.resent.length}, the server ends with ${off.state.orders} orders and points = ${off.state.points}: the order is placed twice and the ${pointsAdded} points are added twice. The name and the cart are as after one delivery (${off.state.name}, [${off.state.cart.join(', ')}]), since PUT and DELETE give the same result twice.`,
      ja: `${off.resent.length} つ全部を送り直すと、サーバーの最後の状態は注文 ${off.state.orders} 件、points = ${off.state.points} です。注文が 2 回入り、${pointsAdded} ポイントも 2 回加算されます。PUT と DELETE は 2 回でも結果が同じなので、name と cart は 1 回届いたときと同じ（${off.state.name}、[${off.state.cart.join(', ')}]）です。`,
    },
    protects: {
      en: `The rule keeps a dropped connection from turning into a double order: the user placed ${once.orders} order and was given ${pointsAdded} points, and that is what the server holds. To retry a POST safely, the client needs a way to know whether it was applied, such as an idempotency key.`,
      ja: `この規則があるから、接続が切れても注文が二重になりません。利用者が出した注文は ${once.orders} 件、もらったのは ${pointsAdded} ポイントで、サーバーにもそのとおりに残ります。POST を安全に送り直すには、冪等キーのように、適用済みかどうかを確かめる手段が要ります。`,
    },
  };
}
