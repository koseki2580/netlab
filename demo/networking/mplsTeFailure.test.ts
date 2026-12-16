import { describe, expect, it } from 'vitest';
import { failureQuestion } from './mplsTeFailure';

describe('TC-3628: the MPLS-TE failure question is answered by the model', () => {
  const question = failureQuestion();

  it('just after B–Z fails, D–Z carries both protected LSPs: 6 + 4 = 10 Gbit/s', () => {
    expect(question.load.answer).toBe(10);
    expect(question.load.options).toContain(10);
  });
  it('once A has computed again, LSP 1 is on A→E→Z: A→C→Z has 5 Gbit/s left and it needs 6', () => {
    expect(question.lsp1.answer).toBe('A-E-Z');
    expect(question.lsp1.options).toContain('A-E-Z');
    expect(question.leftOnAcz).toBe(5);
  });
  it('no option is offered twice', () => {
    for (const { options } of [question.load, question.lsp1])
      expect(new Set<string | number>(options).size).toBe(options.length);
  });
});
