import type { RouteEntry } from '../../types/routing';
import { isInSubnet, prefixLength } from '../../utils/cidr';
import type { RouteGradeResult, RouteProblem, RouteRowMatch } from './types';

const ORDINAL = ['1st', '2nd', '3rd', '4th'] as const;

function octets(ip: string): number[] {
  return ip.split('.').map(Number);
}

/**
 * Grade every row against `dstIp`, in table order: whether the route contains
 * it and, when not, the first octet (within the prefix) where they differ —
 * the "why" a learner needs to see the longest match, not just its name.
 */
export function routeRowMatches(dstIp: string, routes: readonly RouteEntry[]): RouteRowMatch[] {
  const dst = octets(dstIp);
  return routes.map((route) => {
    if (isInSubnet(dstIp, route.destination)) return { route, matches: true };
    const length = prefixLength(route.destination);
    const network = octets(route.destination.split('/')[0] ?? '');
    for (let index = 0; index < 4; index += 1) {
      const bits = Math.max(0, Math.min(8, length - index * 8));
      const mask = (0xff << (8 - bits)) & 0xff;
      const routeValue = network[index] ?? 0;
      const destinationValue = dst[index] ?? 0;
      if ((routeValue & mask) !== (destinationValue & mask)) {
        return {
          route,
          matches: false,
          mismatch: { octet: (index + 1) as 1 | 2 | 3 | 4, routeValue, destinationValue },
        };
      }
    }
    return { route, matches: false };
  });
}

/** One row's grade in the English explanation: `50.0.0.0/8 ✓` or `… ✗ (3rd octet 164 ≠ 148)`. */
function rowGradeText(row: RouteRowMatch): string {
  if (row.matches) return `${row.route.destination} ✓`;
  const miss = row.mismatch;
  return miss
    ? `${row.route.destination} ✗ (${ORDINAL[miss.octet - 1]} octet ${miss.routeValue} ≠ ${miss.destinationValue})`
    : `${row.route.destination} ✗`;
}

/**
 * Longest-prefix match: the most specific route whose subnet contains `dstIp`.
 * This is the same algorithm the simulation engine uses in `bestRoute`
 * (an equivalence test guards against drift); kept local so the learning
 * module stays decoupled from the simulation pipeline.
 */
export function chosenRoute(dstIp: string, routes: readonly RouteEntry[]): RouteEntry | null {
  return (
    [...routes]
      .sort((a, b) => prefixLength(b.destination) - prefixLength(a.destination))
      .find((route) => isInSubnet(dstIp, route.destination)) ?? null
  );
}

/** The next-hop the router will use, or `'drop'` when no route matches. */
export function expectedNextHop(problem: RouteProblem): string {
  return chosenRoute(problem.dstIp, problem.routes)?.nextHop ?? 'drop';
}

/** Grade a learner's chosen next-hop against the longest-prefix-match winner. */
export function gradeRoute(problem: RouteProblem, answer: string): RouteGradeResult {
  const winner = chosenRoute(problem.dstIp, problem.routes);
  const expected = winner?.nextHop ?? 'drop';
  const normalized = answer.trim().toLowerCase();

  const correct =
    winner === null
      ? ['drop', 'none', 'no route', 'discard'].includes(normalized)
      : normalized === expected.toLowerCase();

  const rows = routeRowMatches(problem.dstIp, problem.routes).map(rowGradeText).join(', ');
  const explanation = winner
    ? `Which routes contain ${problem.dstIp}? ${rows}. Longest matching prefix: /${prefixLength(winner.destination)} — ${winner.destination} → ${winner.nextHop}.`
    : `No route matches ${problem.dstIp}, so the packet is dropped.`;

  return { correct, expected, explanation };
}
