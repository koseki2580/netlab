// REQ-578: the README's samples draw something when pasted into a fresh app,
// and it says what a first app trips over. `npm run consumer:check` type-checks
// the samples; this reads what they and the text say.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const readme = readFileSync(new URL('../README.md', import.meta.url), 'utf8');

/** The body of the `## <title>` section. */
function section(title: string): string {
  const start = readme.indexOf(`\n## ${title}\n`);
  if (start < 0) throw new Error(`no section ${title}`);
  const end = readme.indexOf('\n## ', start + 1);
  return readme.slice(start, end < 0 ? undefined : end);
}

/** The `tsx` samples of the whole README, as code: what they render, not what a comment shows. */
const samples = [...readme.matchAll(/```tsx\n([\s\S]*?)```/g)].map((match) => match[1] ?? '');
const rendered = (code: string) => code.replace(/^\s*\/\/.*$/gm, '');

describe('README (REQ-578)', () => {
  it('TC-3387: every canvas sample is themed, sized and has its layers', () => {
    const language = section('Language');
    expect(language).toContain('<NetlabThemeScope>');
    expect(language).toMatch(/<div style=\{\{ position: 'relative', height: \d+ \}\}>/);

    for (const sample of samples.filter((code) => rendered(code).includes('<NetlabCanvas'))) {
      expect(sample).toContain('<NetlabThemeScope');
      expect(sample).toMatch(/height: [\d'"]/);
    }
    for (const sample of samples.filter((code) =>
      /<(NetlabCanvas|NetlabApp)\b/.test(rendered(code)),
    )) {
      expect(
        sample.includes("import '@koseki2580/netlab/layers/") ||
          sample.includes("Needs the Quick Start's layer imports"),
      ).toBe(true);
    }
  });

  it('TC-3387: says the canvas fills its parent, lists useMainThread, and how Send Packet plays', () => {
    expect(readme).toContain('`NetlabCanvas` fills its parent: give the parent a height.');
    expect(section('Quick Start')).toContain('`useMainThread`');
    expect(section('Hook Engine')).toContain('Send Packet shows the result at once');
  });
});
