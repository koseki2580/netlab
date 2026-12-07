import type { RouteProblem } from '../../learning/routing-decision';
import type { RouteRowMatch } from '../../learning/routing-decision';
import { chosenRoute, routeRowMatches } from '../../learning/routing-decision';
import type { SubnetFacts, SubnetProblem } from '../../learning/subnetting';
import type { TranslatorFn, TranslatorParams } from '../../i18n/types';

/**
 * Single source for how the drill panels turn problems into translator
 * key/params pairs. Pure, so the en output can be asserted equal to the
 * logic-layer graders' English — locking the catalog and the graders together.
 */

/** Catalog key segments per question kind (keys must be camelCase, no hyphens). */
const KIND_SEGMENT: Record<SubnetProblem['kind'], string> = {
  'network-address': 'networkAddress',
  'broadcast-address': 'broadcastAddress',
  'subnet-mask': 'subnetMask',
  'prefix-from-mask': 'prefixFromMask',
  'usable-host-count': 'usableHostCount',
  'first-usable-host': 'firstUsableHost',
  'last-usable-host': 'lastUsableHost',
  'contains-host': 'containsHost',
};

/** Translator key for a question kind's display label. */
export function subnetKindLabelKey(kind: SubnetProblem['kind']): string {
  return `learning.subnet.kind.${KIND_SEGMENT[kind]}`;
}

export function subnetPrompt(problem: SubnetProblem): {
  key: string;
  params: TranslatorParams;
} {
  return {
    key: `learning.subnet.prompt.${KIND_SEGMENT[problem.kind]}`,
    params: {
      cidr: problem.givenCidr,
      prefix: problem.givenCidr.split('/')[1] ?? '',
      mask: problem.givenMask ?? '',
      probe: problem.probeHost ?? '',
    },
  };
}

export function subnetExplanation(
  problem: SubnetProblem,
  facts: SubnetFacts,
  expected: string,
): { key: string; params: TranslatorParams } {
  const key =
    problem.kind === 'contains-host'
      ? `learning.subnet.explain.containsHost${expected === 'yes' ? 'Inside' : 'Outside'}`
      : `learning.subnet.explain.${KIND_SEGMENT[problem.kind]}`;
  return {
    key,
    params: {
      mask: facts.mask,
      wildcard: facts.wildcard,
      prefix: facts.prefix,
      count: facts.usableHostCount,
      network: facts.networkAddress,
      broadcast: facts.broadcastAddress,
      probe: problem.probeHost ?? '',
    },
  };
}

export function routePrompt(problem: RouteProblem): { key: string; params: TranslatorParams } {
  return { key: 'learning.route.prompt', params: { dst: problem.dstIp } };
}

/** Catalog key for an octet's name: "3rd octet" / "第 3 オクテット". */
function octetKey(octet: 1 | 2 | 3 | 4): string {
  return `learning.route.octet.${(['first', 'second', 'third', 'fourth'] as const)[octet - 1]}`;
}

/** One graded row as it reads in the drill's table: `✓ contains it` or `✗ 3rd octet 164 ≠ 148`. */
export function routeRowCell(row: RouteRowMatch, t: TranslatorFn): string {
  return row.mismatch
    ? t('learning.route.row.missCell', {
        octet: t(octetKey(row.mismatch.octet)),
        routeValue: row.mismatch.routeValue,
        destinationValue: row.mismatch.destinationValue,
      })
    : t('learning.route.row.matchCell');
}

/**
 * The feedback for a routing question: every row's grade in table order, then
 * the longest matching prefix (REQ-485). The rows are translated with `t`, so
 * the en output equals the grader's English.
 */
export function routeExplanation(
  problem: RouteProblem,
  t: TranslatorFn,
): {
  key: string;
  params: TranslatorParams;
} {
  const winner = chosenRoute(problem.dstIp, problem.routes);
  if (!winner) return { key: 'learning.route.explain.dropped', params: { dst: problem.dstIp } };
  const rows = routeRowMatches(problem.dstIp, problem.routes)
    .map((row) =>
      row.mismatch
        ? t('learning.route.row.miss', {
            destination: row.route.destination,
            octet: t(octetKey(row.mismatch.octet)),
            routeValue: row.mismatch.routeValue,
            destinationValue: row.mismatch.destinationValue,
          })
        : t('learning.route.row.match', { destination: row.route.destination }),
    )
    .join(t('learning.route.row.separator'));
  return {
    key: 'learning.route.explain.matched',
    params: {
      dst: problem.dstIp,
      rows,
      prefix: winner.destination.split('/')[1] ?? '',
      destination: winner.destination,
      nextHop: winner.nextHop,
    },
  };
}
