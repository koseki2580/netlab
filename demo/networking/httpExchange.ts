/**
 * The HTTP lesson's request and response, as the text a learner reads: the
 * request line or status line, the headers, a blank line and the body.
 */

export interface HttpResponseSpec {
  statusCode: number;
  reasonPhrase: string;
  headers: Record<string, string>;
  body: string;
}

/** How much of a body is printed before it is cut short. */
const BODY_PREVIEW = 60;

/** The headers the lesson's client sends, with the body's type and length for a POST. */
export function requestHeaders(body?: string): Record<string, string> {
  return {
    Host: '10.0.0.10',
    'User-Agent': 'netlab/0.1',
    Connection: 'close',
    ...(body !== undefined
      ? { 'Content-Type': 'text/plain', 'Content-Length': String(body.length) }
      : {}),
  };
}

/** What the simulated server answers to a request. */
export function serverResponse(
  method: string,
  url: string,
  requestBody?: string,
): HttpResponseSpec {
  const common = { Server: 'netlab/0.1', Connection: 'close' };
  const reply = (
    statusCode: number,
    reasonPhrase: string,
    contentType: string,
    body: string,
  ): HttpResponseSpec => ({
    statusCode,
    reasonPhrase,
    headers: { 'Content-Type': contentType, ...common },
    body,
  });

  if (method === 'GET' && url === '/') return reply(200, 'OK', 'text/plain', 'Hello, netlab');
  const user = url.match(/^\/users\/(.+)$/);
  if (method === 'GET' && user) {
    return reply(200, 'OK', 'application/json', JSON.stringify({ user: user[1] }));
  }
  if (method === 'POST' && url === '/echo') {
    return reply(200, 'OK', 'text/plain', requestBody ?? '');
  }
  return reply(404, 'Not Found', 'text/plain', 'Not Found');
}

function message(startLine: string, headers: Record<string, string>, body?: string): string {
  const head = [startLine, ...Object.entries(headers).map(([name, value]) => `${name}: ${value}`)];
  if (body === undefined || body === '') return head.join('\n');
  const shown =
    body.length > BODY_PREVIEW ? `${body.slice(0, BODY_PREVIEW)}… (${body.length} bytes)` : body;
  return `${head.join('\n')}\n\n${shown}`;
}

export function requestText(
  method: string,
  url: string,
  headers: Record<string, string>,
  body?: string,
): string {
  return message(`${method} ${url} HTTP/1.1`, headers, body);
}

export function responseText(response: HttpResponseSpec): string {
  return message(
    `HTTP/1.1 ${response.statusCode} ${response.reasonPhrase}`,
    response.headers,
    response.body,
  );
}

/**
 * One TCP segment's worth of data on the lesson's links: the 1500-byte
 * Ethernet MTU less 20 bytes of IP header and 20 of TCP header (RFC 9293 §3.7.1).
 */
export const TCP_MSS = 1500 - 20 - 20;

/** A message as HTTP/1.1 puts it on the wire: lines ended by CRLF, a blank line, the body. */
function wire(startLine: string, headers: Record<string, string>, body?: string): string {
  const head = [startLine, ...Object.entries(headers).map(([name, value]) => `${name}: ${value}`)];
  return `${head.map((line) => `${line}\r\n`).join('')}\r\n${body ?? ''}`;
}

export function requestWire(
  method: string,
  url: string,
  headers: Record<string, string>,
  body?: string,
): string {
  return wire(`${method} ${url} HTTP/1.1`, headers, body);
}

export function responseWire(response: HttpResponseSpec): string {
  return wire(
    `HTTP/1.1 ${response.statusCode} ${response.reasonPhrase}`,
    response.headers,
    response.body,
  );
}
