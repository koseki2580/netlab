import { useState } from 'react';
import { ResizableSidebar } from '../../src/components/ResizableSidebar';
import { TopologyEditor } from '../../src/editor/components/TopologyEditor';
import type { EditorTopology } from '../../src/editor/types';
import { decodeTopology, encodeTopology } from '../../src/utils/topology-url';
import { useViewport } from '../../src/utils/useViewport';
import DemoShell from '../DemoShell';
import { readLearningLocale } from '../learning/learningLocale';

// ─── Example starting topology ────────────────────────────────────────────

const EXAMPLE_TOPOLOGY: EditorTopology = {
  nodes: [
    {
      id: 'router-1',
      type: 'router',
      position: { x: 380, y: 160 },
      data: {
        label: 'R-1',
        layerId: 'l3',
        role: 'router',
        interfaces: [
          {
            id: 'eth0',
            name: 'eth0',
            ipAddress: '10.0.0.1',
            prefixLength: 24,
            macAddress: '02:00:aa:bb:cc:01',
          },
          {
            id: 'eth1',
            name: 'eth1',
            ipAddress: '10.0.1.1',
            prefixLength: 24,
            macAddress: '02:00:aa:bb:cc:02',
          },
        ],
        staticRoutes: [
          { destination: '10.0.0.0/24', nextHop: 'direct' },
          { destination: '10.0.1.0/24', nextHop: 'direct' },
        ],
      },
    },
    {
      id: 'switch-1',
      type: 'switch',
      position: { x: 160, y: 160 },
      data: {
        label: 'SW-1',
        layerId: 'l2',
        role: 'switch',
        ports: [
          { id: 'sw1-p0', name: 'fa0/0', macAddress: '02:00:11:22:33:00' },
          { id: 'sw1-p1', name: 'fa0/1', macAddress: '02:00:11:22:33:01' },
        ],
      },
    },
    {
      id: 'client-1',
      type: 'client',
      position: { x: 40, y: 100 },
      data: {
        label: 'Client-1',
        layerId: 'l7',
        role: 'client',
        ip: '10.0.0.10',
      },
    },
    {
      id: 'server-1',
      type: 'server',
      position: { x: 560, y: 100 },
      data: {
        label: 'Server-1',
        layerId: 'l7',
        role: 'server',
        ip: '10.0.1.10',
      },
    },
  ],
  edges: [
    { id: 'e1', source: 'client-1', target: 'switch-1', type: 'smoothstep' },
    { id: 'e2', source: 'switch-1', target: 'router-1', type: 'smoothstep' },
    { id: 'e3', source: 'router-1', target: 'server-1', type: 'smoothstep' },
  ],
};

export const EDITOR_EXAMPLE_TOPOLOGY = EXAMPLE_TOPOLOGY;

function loadInitialTopology(): EditorTopology {
  const decoded = decodeTopology(window.location.search);
  if (decoded) return { nodes: decoded.nodes, edges: decoded.edges };
  return EXAMPLE_TOPOLOGY;
}

// ─── Demo ─────────────────────────────────────────────────────────────────

export default function EditorDemo() {
  const [topology, setTopology] = useState<EditorTopology>(loadInitialTopology);
  const [copied, setCopied] = useState(false);
  const [jsonOpen, setJsonOpen] = useState(false);
  // This component renders <DemoShell> itself, so its words sit outside the
  // shell's language context; read the learner's choice the way the shell does.
  const [locale] = useState(readLearningLocale);
  const t = (en: string, ja: string) => (locale === 'ja' ? ja : en);
  const { isNarrow } = useViewport();

  const handleCopyLink = () => {
    const qs = encodeTopology({ ...topology, areas: [] });
    const url = `${location.origin}${location.pathname}${qs}`;
    navigator.clipboard.writeText(url).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  };

  return (
    <DemoShell title="Topology Editor" desc="Build and edit network topologies interactively">
      <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
        {/* Action bar */}
        <div
          style={{
            padding: '6px 14px',
            background: 'var(--netlab-bg-primary)',
            borderBottom: '1px solid var(--netlab-bg-surface)',
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            flexShrink: 0,
            fontFamily: 'monospace',
            fontSize: 11,
            color: 'var(--netlab-text-secondary)',
          }}
        >
          <span>
            {t(
              `${topology.nodes.length} nodes · ${topology.edges.length} edges`,
              `機器 ${topology.nodes.length} 台 · リンク ${topology.edges.length} 本`,
            )}
          </span>
          <div style={{ flex: 1 }} />
          <button
            onClick={() => setJsonOpen((o) => !o)}
            style={{
              padding: '3px 10px',
              background: jsonOpen ? '#1e3a5f' : 'var(--netlab-bg-surface)',
              color: jsonOpen ? 'var(--netlab-accent-cyan)' : 'var(--netlab-text-secondary)',
              border: `1px solid ${jsonOpen ? 'var(--netlab-accent-blue)' : 'var(--netlab-border)'}`,
              borderRadius: 5,
              cursor: 'pointer',
              fontFamily: 'monospace',
              fontSize: 11,
            }}
          >
            {jsonOpen ? t('✕ Hide JSON', '✕ JSON を隠す') : t('{ } View JSON', '{ } JSON を見る')}
          </button>
          <button
            onClick={handleCopyLink}
            style={{
              padding: '3px 10px',
              background: copied
                ? 'color-mix(in srgb, var(--netlab-accent-green) 18%, transparent)'
                : 'var(--netlab-bg-surface)',
              color: copied ? 'var(--netlab-accent-green)' : 'var(--netlab-text-secondary)',
              border: `1px solid ${copied ? '#16a34a' : 'var(--netlab-border)'}`,
              borderRadius: 5,
              cursor: 'pointer',
              fontFamily: 'monospace',
              fontSize: 11,
              transition: 'all 0.2s',
            }}
          >
            {copied ? t('✓ Copied!', '✓ コピーしました') : t('🔗 Copy Link', '🔗 リンクをコピー')}
          </button>
        </div>

        {/* Main area: on a phone the JSON stands under the editor (REQ-763). */}
        <div
          style={{
            display: 'flex',
            flex: 1,
            overflow: 'hidden',
            ...(isNarrow ? { flexDirection: 'column' } : {}),
          }}
        >
          {/* Editor */}
          {/* The editor lays itself out for a phone by its own width (REQ-777). */}
          <div style={{ flex: 1, overflow: 'hidden', minHeight: 0 }}>
            <TopologyEditor
              initialTopology={topology}
              onTopologyChange={setTopology}
              style={{ width: '100%', height: '100%' }}
            />
          </div>

          {/* JSON panel */}
          {jsonOpen && isNarrow && (
            <pre
              data-testid="editor-json"
              style={{
                flex: '0 0 40%',
                overflowY: 'auto',
                margin: 0,
                padding: '8px 12px',
                borderTop: '1px solid var(--netlab-bg-surface)',
                fontFamily: 'monospace',
                fontSize: 12,
                color: 'var(--netlab-text-secondary)',
                whiteSpace: 'pre-wrap',
                wordBreak: 'break-all',
              }}
            >
              {JSON.stringify(topology, null, 2)}
            </pre>
          )}
          {jsonOpen && !isNarrow && (
            <ResizableSidebar
              defaultWidth={300}
              style={{
                background: 'var(--netlab-bg-primary)',
                borderLeft: '1px solid var(--netlab-bg-surface)',
                display: 'flex',
                flexDirection: 'column',
              }}
            >
              <div
                style={{
                  padding: '8px 12px',
                  borderBottom: '1px solid var(--netlab-bg-surface)',
                  color: 'var(--netlab-text-secondary)',
                  fontFamily: 'monospace',
                  fontSize: 10,
                  fontWeight: 'bold',
                  letterSpacing: 1,
                }}
              >
                {t('TOPOLOGY JSON', 'トポロジの JSON')}
              </div>
              <pre
                style={{
                  flex: 1,
                  overflowY: 'auto',
                  margin: 0,
                  padding: '8px 12px',
                  fontFamily: 'monospace',
                  fontSize: 10,
                  color: 'var(--netlab-text-secondary)',
                  whiteSpace: 'pre-wrap',
                  wordBreak: 'break-all',
                }}
              >
                {JSON.stringify(topology, null, 2)}
              </pre>
            </ResizableSidebar>
          )}
        </div>
      </div>
    </DemoShell>
  );
}
