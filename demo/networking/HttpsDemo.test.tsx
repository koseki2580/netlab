import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { EXAM_STAGE_7 } from '../course/examStage7';
import HttpsDemo from './HttpsDemo';

describe('HttpsDemo', () => {
  it('renders the HTTPS TLS demo controls', () => {
    const html = renderToStaticMarkup(
      <MemoryRouter>
        <HttpsDemo />
      </MemoryRouter>,
    );

    expect(html).toContain('HTTPS TLS 1.3');
    expect(html).toContain('Run HTTPS handshake');
    expect(html).toContain('Force ALPN mismatch');
  });

  it('says the server names its ALPN choice in EncryptedExtensions (TC-243)', () => {
    const html = renderToStaticMarkup(
      <MemoryRouter>
        <HttpsDemo />
      </MemoryRouter>,
    );

    expect(html).toContain('EncryptedExtensions');
  });

  it('is not contradicted by the exam explanation of ALPN (TC-243)', () => {
    const question = EXAM_STAGE_7.questions.find((q) => q.id === 's7-tls-alpn-hidden');

    expect(question).toBeDefined();
    for (const text of [question?.explanation.en, question?.explanation.ja]) {
      expect(text).toContain('EncryptedExtensions');
      expect(text).not.toMatch(/chosen in the ServerHello|ServerHello で決まる/);
    }
  });

  it('draws Client and Server columns, the lock legend and the eavesdropper question before a run (TC-3284)', () => {
    const html = renderToStaticMarkup(
      <MemoryRouter>
        <HttpsDemo />
      </MemoryRouter>,
    );

    expect(html).toContain('data-testid="https-seq-col-client"');
    expect(html).toContain('data-testid="https-seq-col-server"');
    expect(html).toContain('data-testid="https-seq-empty"');
    expect(html).toContain('data-testid="https-lock-legend"');
    expect(html).toContain('Which messages can someone on the network read?');
    // The raw codes are kept, but in a section that starts closed.
    expect(html).toMatch(/<details[^>]*data-testid="https-raw"(?![^>]*\sopen)[^>]*>/);
  });
});
