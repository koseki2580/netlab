import type { LayerId } from '../types/layers';
import type { NetlabNode } from '../types/topology';
import { logger } from '../utils/logger';
import { layerRegistry } from './LayerRegistry';

/** The entry that registers each built-in layer. */
const LAYER_IMPORTS: Record<LayerId, string> = {
  l1: '@koseki2580/netlab/layers/l1-physical',
  l2: '@koseki2580/netlab/layers/l2-datalink',
  l3: '@koseki2580/netlab/layers/l3-network',
  l4: '@koseki2580/netlab/layers/l4-transport',
  l7: '@koseki2580/netlab/layers/l7-application',
};

/** The built-in device types and the layer that draws each. */
const BUILTIN_TYPE_LAYERS: Readonly<Record<string, LayerId>> = {
  hub: 'l1',
  switch: 'l2',
  router: 'l3',
  client: 'l7',
  server: 'l7',
};

/** Import lines already printed in this page, so each is said once. */
const reported = new Set<string>();

/**
 * The layer each device needs and lacks, by import line, with the labels of
 * the devices that need it. Empty when every device's layer is registered.
 */
export function missingLayerImports(nodes: readonly NetlabNode[]): Map<string, string[]> {
  const drawn = layerRegistry.getAllNodeTypes();
  const missing = new Map<string, string[]>();
  for (const node of nodes) {
    const builtin = node.type !== undefined ? BUILTIN_TYPE_LAYERS[node.type] : undefined;
    const layerId = builtin ?? node.data.layerId;
    const lacking =
      layerRegistry.getPlugin(node.data.layerId) === undefined ||
      (builtin !== undefined && node.type !== undefined && !(node.type in drawn));
    const importPath = LAYER_IMPORTS[layerId];
    if (!lacking || importPath === undefined) continue;
    missing.set(importPath, [...(missing.get(importPath) ?? []), node.data.label || node.id]);
  }
  return missing;
}

/**
 * Warns once per missing layer that devices of this topology draw without
 * their icons and that packets through them are dropped, with the import line
 * that registers the layer (REQ-575).
 */
export function warnMissingLayers(nodes: readonly NetlabNode[]): void {
  const fresh = [...missingLayerImports(nodes)].filter(([path]) => !reported.has(path));
  if (fresh.length === 0) return;
  for (const [path] of fresh) reported.add(path);
  const devices = fresh.map(([, labels]) => labels.join(', ')).join('; ');
  const imports = fresh.map(([path]) => `import '${path}';`).join('\n');
  logger.warn(
    `No layer plugin is registered for some devices (${devices}). They draw without their ` +
      `icons, and packets through them are dropped (e.g. "no-route"). Import the layers once ` +
      `at your app's entry point:\n${imports}`,
  );
}
