import { layerRegistry } from '../registry/LayerRegistry';
import type { NetworkTopology } from '../types/topology';
import { logger } from './logger';

/** The built-in device kinds: what `type` draws and what `data.role` the simulation knows. */
const BUILTIN_KINDS = ['client', 'server', 'router', 'switch', 'hub'];

/** Messages already printed in this page, so each is said once. */
const reported = new Set<string>();

/**
 * What in this topology type-checks but cannot work, one sentence each with the
 * fix (REQ-701). An unregistered layer is `warnMissingLayers`' to report.
 */
export function topologyMistakes({
  nodes,
  edges,
}: Pick<NetworkTopology, 'nodes' | 'edges'>): string[] {
  const mistakes: string[] = [];
  const drawn = layerRegistry.getAllNodeTypes();
  const ids = new Set<string>();
  for (const { id, type, data } of nodes) {
    const device = data.label && data.label !== id ? `"${data.label}" (${id})` : `"${id}"`;
    if (ids.has(id)) {
      mistakes.push(
        `Two devices have the id "${id}"; links and packets find only one of them. Ids must be unique.`,
      );
    }
    ids.add(id);
    const role = data.role.toLowerCase();
    if (role !== data.role && BUILTIN_KINDS.includes(role)) {
      mistakes.push(
        `Device ${device} has data.role "${data.role}", which the simulation does not know. Write "${role}".`,
      );
    }
    if (
      type === undefined
        ? BUILTIN_KINDS.includes(role)
        : !(type in drawn || BUILTIN_KINDS.includes(type))
    ) {
      const kind = type?.toLowerCase() ?? role;
      const fix = BUILTIN_KINDS.includes(kind)
        ? `Write type: "${kind}".`
        : `Register a layer plugin with nodeTypes["${type}"], or use one of ${BUILTIN_KINDS.join(', ')}.`;
      const has = type === undefined ? 'no type' : `type "${type}", which no layer plugin draws`;
      mistakes.push(`Device ${device} has ${has}, so it shows as a plain box. ${fix}`);
    }
    if (data.role === 'router' && data.interfaces === undefined) {
      mistakes.push(
        `Router ${device} has no data.interfaces, so it has no address and no routes. Give it one interface per link.`,
      );
    }
    if (data.ip?.includes('/')) {
      mistakes.push(
        `Device ${device} has data.ip "${data.ip}". Leave out the prefix length: "${data.ip.split('/')[0]}".`,
      );
    }
  }
  for (const { id, source, target } of edges) {
    for (const end of new Set([source, target])) {
      if (ids.has(end)) continue;
      mistakes.push(
        `Link "${id}" joins "${end}", but no device has that id; packets sent over it are dropped. source and target are node ids.`,
      );
    }
  }
  return mistakes;
}

/** Warns once for each mistake {@link topologyMistakes} finds (REQ-701). */
export function warnTopologyMistakes(topology: Pick<NetworkTopology, 'nodes' | 'edges'>): void {
  for (const mistake of topologyMistakes(topology)) {
    if (reported.has(mistake)) continue;
    reported.add(mistake);
    logger.warn(mistake);
  }
}
