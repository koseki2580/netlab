import { describe, expect, it } from 'vitest';
import { MULTI_HOP_DEMO_TOPOLOGY } from '../../../demo/routing/MultiHopDemo';
import { simHarness } from '../../../demo/networking/simHarness';
import { createTranslator } from '../../i18n/createTranslator';
import { en } from '../../i18n/locales/en';
import { canvasAnnouncement } from './canvasAnnouncement';
import { canvasPacketFrom } from './packetStory';

const LABELS: Record<string, string> = {
  'client-1': 'Client',
  'router-1': 'R-1',
  'router-2': 'R-2',
  'server-1': 'Server',
};

async function announced(
  ttl: number,
  { step = -1, facts = false, outcomeSaid = false } = {},
): Promise<string> {
  const { engine } = simHarness(MULTI_HOP_DEMO_TOPOLOGY);
  await engine.ping('client-1', '203.0.113.10', { ttl: 8 });
  const trace = await engine.ping('client-1', '203.0.113.10', { ttl });
  const packet = canvasPacketFrom(
    {
      state: {
        traces: [trace],
        currentTraceId: trace.packetId,
        currentStep: step,
        selectedHop: null,
      },
      areas: [],
      color: 'red',
      animate: true,
      showPacketFacts: facts,
    },
    new Set(Object.keys(LABELS)),
  )!;
  const t = createTranslator('en', en);
  return canvasAnnouncement(packet, trace, {
    t,
    say: (bubble) => t(bubble.key, bubble.params),
    labelOf: (id) => LABELS[id] ?? id,
    outcomeSaid,
  });
}

describe('TC-3683: what the canvas tells a screen reader when the packet rests (REQ-709)', () => {
  it('says that a ping was delivered and its reply came back', async () => {
    expect(await announced(8)).toBe('Reached Server; the reply came back to Client.');
  });

  it('says where a packet was dropped, why, and what came back', async () => {
    const said = await announced(2);
    expect(said).toContain('R-2: Dropped here: its TTL (lifetime) ran out.');
    expect(said).toContain('Client: ');
    expect(said).not.toContain('ttl-exceeded');
  });

  it('leaves the delivery to the step controls when they say it', async () => {
    expect(await announced(8, { outcomeSaid: true })).toBe('');
  });

  it('with the packet’s facts shown, says what each router took off the TTL', async () => {
    expect(await announced(8, { facts: true })).toContain('R-1: TTL 8→7. R-2: TTL 7→6.');
  });

  it('says what happened at the hop being shown, and nothing when nothing did', async () => {
    expect(await announced(8, { step: 0 })).toBe('');
    expect(await announced(8, { step: 1, facts: true })).toBe(
      'R-1: TTL 8→7. R-1: Sent on in a new frame, source MAC 00:00:00:01:00:01, destination MAC 00:00:00:02:00:00.',
    );
  });
});
