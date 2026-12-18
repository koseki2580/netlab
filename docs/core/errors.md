# NetlabError Taxonomy

`NetlabError` is the structured error class used throughout `src/`. Every production `throw` uses `NetlabError` with a discriminated `code` field, enabling programmatic error handling.

## Usage

```typescript
import { NetlabError } from '@koseki2580/netlab';

try {
  engine.precompute(packet);
} catch (err) {
  if (NetlabError.isInstance(err) && err.code === 'invariant/not-found') {
    console.warn('Node missing:', err.context?.nodeId);
  }
}
```

## Error Codes

### `config/*` — Configuration Errors

User-supplied configuration is invalid or missing.

| Code                      | Thrown By                             | Description                                                                             |
| ------------------------- | ------------------------------------- | --------------------------------------------------------------------------------------- |
| `config/missing-topology` | `NetlabProvider.tsx`, `NetlabApp.tsx` | No topology was given, or (`NetlabApp`) it has no `nodes` or `edges`, as while it loads |
| `config/missing-provider` | Context hooks                         | Hook used outside its required provider                                                 |

### `invariant/*` — Internal Invariant Violations

An internal assumption was violated. These indicate bugs or unexpected state.

| Code                          | Thrown By                | Description                                                                                                                                      |
| ----------------------------- | ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| `invariant/not-found`         | `ForwardingPipeline.ts`  | Expected node/edge not found in topology                                                                                                         |
| `invariant/not-configured`    | `ServiceOrchestrator.ts` | Required service not initialized                                                                                                                 |
| `invariant/next-called-twice` | `HookEngine.ts`          | Middleware `next()` invoked more than once                                                                                                       |
| `invariant/cannot-fragment`   | `fragmentation.ts`       | MTU too small for IPv4 fragmentation                                                                                                             |
| `invariant/malformed-id`      | `BridgeId.ts`            | Invalid MAC address or empty port list                                                                                                           |
| `invariant/not-multicast`     | `multicastMac.ts`        | IP address is not in multicast range                                                                                                             |
| `invariant/no-ip`             | Various, `buildPing.ts`  | Node has no effective IP address; or `buildPing`'s `to` is not an IPv4 address (a node id is refused, and the message gives that node's address) |

### `protocol/*` — Protocol Violations

A received packet or response violates protocol rules.

| Code                        | Thrown By       | Description                               |
| --------------------------- | --------------- | ----------------------------------------- |
| `protocol/invalid-packet`   | `DhcpClient.ts` | Received packet fails protocol validation |
| `protocol/invalid-request`  | `HttpServer.ts` | Incomplete or malformed HTTP request      |
| `protocol/invalid-response` | `HttpClient.ts` | HTTP response parse failure or incomplete |

### `protocol-pack/*` — Protocol Pack Errors

`context.reason` names the rule (`pack/...`) and `context.path` the field.

| Code                               | Thrown By                      | Description                                                      |
| ---------------------------------- | ------------------------------ | ---------------------------------------------------------------- |
| `protocol-pack/invalid-descriptor` | `defineProtocol`, `mergeLearn` | A descriptor or tier breaks a rule                               |
| `protocol-pack/invalid-header`     | the derivers                   | A header object disagrees with the schema                        |
| `protocol-pack/unknown-version`    | the derivers                   | The pack has no such version                                     |
| `protocol-pack/registry`           | `createProtocolPackRegistry`   | Duplicate id or claim, unknown id, or a loaded pack that differs |
| `protocol/handshake-failed`        | `HttpClient.ts`                | TCP handshake did not succeed                                    |
| `protocol/session-desync`          | `DataTransferController.ts`    | Trace or session state inconsistency                             |

### `tcp/*` — TCP Model Accounting

The educational TCP model rejected an invalid congestion/retransmission input.

| Code                      | Thrown By               | Description                                   |
| ------------------------- | ----------------------- | --------------------------------------------- |
| `tcp/partial-segment-ack` | `TcpRetransmitQueue.ts` | Cumulative ACK landed inside a queued segment |

### `link-qos/*` — Link QoS Validation

Per-link QoS configuration rejected a non-deterministic lossy link.

| Code                    | Thrown By  | Description                                    |
| ----------------------- | ---------- | ---------------------------------------------- |
| `link-qos/missing-seed` | `edits.ts` | `lossPct > 0` was applied without a `lossSeed` |

### `link-shaper/*` — Link Shaper Validation

Per-class DSCP shaping configuration was invalid.

| Code                              | Thrown By  | Description                                  |
| --------------------------------- | ---------- | -------------------------------------------- |
| `link-shaper/no-default`          | `edits.ts` | No class was marked as the default class     |
| `link-shaper/multiple-defaults`   | `edits.ts` | More than one class was marked as default    |
| `link-shaper/weight-out-of-range` | `edits.ts` | A class weight was outside `1..100`          |
| `link-shaper/weight-sum`          | `edits.ts` | Class weights did not sum to `100 +/- 1`     |
| `link-shaper/dscp-out-of-range`   | `edits.ts` | A DSCP value was outside `0..63`             |
| `link-shaper/dscp-overlap`        | `edits.ts` | A DSCP value appeared in more than one class |
| `link-shaper/duplicate-class-id`  | `edits.ts` | Two classes used the same class id           |

## API

### `NetlabError`

```typescript
class NetlabError extends Error {
  readonly code: NetlabErrorCode;
  readonly context?: Record<string, unknown>;
  static isInstance(value: unknown): value is NetlabError;
}
```

- **`code`**: One of the codes listed above. Exhaustive union type `NetlabErrorCode`.
- **`message`**: Human-readable description (preserved from original throw sites).
- **`context`**: Optional structured payload (`nodeId`, `edgeId`, `mtu`, etc.).
- **`cause`**: Optional chained error.
- **`isInstance()`**: Symbol-branded check that works across module boundaries.

### `NETLAB_ERROR_CODES`

The `as const` array of all valid codes. Useful for validation or exhaustive switches.
