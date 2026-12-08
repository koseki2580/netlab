import { describe, expect, it } from 'vitest';
import { requestHeaders, requestText, responseText, serverResponse } from './httpExchange';

// TC-3280: what the HTTP lesson shows the learner as the request and the response.
describe('httpExchange (TC-3280)', () => {
  it('writes a GET request as its request line and headers', () => {
    const text = requestText('GET', '/users/42', requestHeaders());
    const lines = text.split('\n');

    expect(lines[0]).toBe('GET /users/42 HTTP/1.1');
    expect(lines).toContain('Host: 10.0.0.10');
    expect(lines).toContain('User-Agent: netlab/0.1');
    expect(lines).toContain('Connection: close');
    expect(text).not.toContain('Content-Length');
  });

  it('writes a POST with its body length, type and the start of the body', () => {
    const body = 'A'.repeat(3000);
    const text = requestText('POST', '/echo', requestHeaders(body), body);

    expect(text.split('\n')[0]).toBe('POST /echo HTTP/1.1');
    expect(text).toContain('Content-Length: 3000');
    expect(text).toContain('Content-Type: text/plain');
    // A blank line separates the headers from the body, which starts with A's
    // and is cut short rather than printed 3000 characters long.
    expect(text).toMatch(/\n\nA{20,}/);
    expect(text.length).toBeLessThan(600);
  });

  it("writes the server's answer as a status line, headers, a blank line and the body", () => {
    const text = responseText(serverResponse('GET', '/users/42'));
    const lines = text.split('\n');

    expect(lines[0]).toBe('HTTP/1.1 200 OK');
    expect(lines).toContain('Content-Type: application/json');
    expect(lines).toContain('Server: netlab/0.1');
    expect(lines).toContain('Connection: close');
    expect(text.endsWith('\n\n{"user":"42"}')).toBe(true);
  });

  it('answers an unknown path with 404 Not Found', () => {
    expect(responseText(serverResponse('GET', '/nope')).split('\n')[0]).toBe(
      'HTTP/1.1 404 Not Found',
    );
  });
});
