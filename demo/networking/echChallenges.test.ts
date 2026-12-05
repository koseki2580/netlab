/** REQ-449 — the ECH lesson's challenges, checked by the first flights the model builds (TC-3118). */
import { describe, expect, it } from 'vitest';
import { firstFlight, openSealed, readable } from './ech';
import { echChallenges, type EchExplore } from './echChallenges';

async function lesson() {
  const flights = { plain: await firstFlight(false), ech: await firstFlight(true) };
  const providerReads = readable(await openSealed(flights.ech));
  const at = (state: Partial<EchExplore>) =>
    echChallenges({ shown: 'plain', flights, providerReads: null, ...state });
  const byId = (state: Partial<EchExplore>, id: string) => at(state).find((c) => c.id === id)!;
  return { flights, providerReads, at, byId };
}

describe('TC-3118: the ECH challenges are reached only by what the observer and the provider read in the built bytes', () => {
  it('none is reached in the initial view (without ECH), nor before the flights are built', async () => {
    const { at } = await lesson();
    expect(at({}).map((c) => c.reached)).toEqual([false, false]);
    expect(
      echChallenges({ shown: 'ech', flights: null, providerReads: null }).map((c) => c.reached),
    ).toEqual([false, false]);
  });

  it('only-public-name: the ECH bytes reach it; the plain bytes (clinic.example readable) do not', async () => {
    const { byId, flights } = await lesson();
    const reached = byId({ shown: 'ech' }, 'only-public-name');
    expect(reached.reached).toBe(true);
    const plain = flights.plain.onTheWire.length;
    const sealed = flights.ech.sealed!.length;
    expect(sealed - plain).toBe(16);
    expect(reached.why.en).toContain('reads only “cdn.example”');
    expect(reached.why.en).toContain(`sealed in ${sealed} bytes — 16 more`);
    expect(reached.why.en).toContain(
      `${flights.ech.onTheWire.length} bytes in all, against ${plain}`,
    );
    expect(byId({ shown: 'plain' }, 'only-public-name').reached).toBe(false);
  });

  it('who-reads-the-site: the provider’s opened hello on the ECH view reaches it; the ECH view unopened does not', async () => {
    const { byId, providerReads } = await lesson();
    const reached = byId({ shown: 'ech', providerReads }, 'who-reads-the-site');
    expect(reached.reached).toBe(true);
    expect(reached.why.en).toContain('reads “clinic.example”');
    expect(reached.why.ja).toContain('「clinic.example」を読みます');
    expect(byId({ shown: 'ech' }, 'who-reads-the-site').reached).toBe(false);
  });
});
