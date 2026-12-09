# Hook System

> **Status**: ✅ Implemented

netlab provides a Koa-style middleware hook system for observing the simulation.

**When packet events fire.** `sendPacket` (and `engine.send`) computes a packet's whole trace up front
and fires no packet hook. The `packet:*` hooks fire later, during playback: each time `step()` — or
`play()`, which steps on a timer — moves onto a hop, the hook for that hop's event fires once with the
packet as it was at that hop. Stepping back or selecting a hop fires nothing. The trace is already
computed, so a handler observes; it cannot change where the packet goes.

## Hook Points

| Hook Point                  | Trigger                                                 |
| --------------------------- | ------------------------------------------------------- |
| `packet:create`             | Playback reached the hop where the packet starts        |
| `packet:forward`            | Playback reached a hop where a device sends it on       |
| `packet:deliver`            | Playback reached the hop where it is delivered          |
| `packet:drop`               | Playback reached the hop where it is dropped            |
| `switch:learn`              | Reserved — not emitted by the built-in simulation       |
| `router:lookup`             | Reserved — not emitted by the built-in simulation       |
| `tcp:congestion`            | Reserved — not emitted by the built-in simulation       |
| `fetch:intercept`           | Reserved — not emitted by the built-in simulation       |
| `fetch:respond`             | Reserved — not emitted by the built-in simulation       |
| `sandbox:edit-rejected`     | A sandbox edit was rejected during validation or apply  |
| `sandbox:proposal-timeout`  | A controlled sandbox proposal timed out before response |
| `sandbox:edit-applied`      | A sandbox edit was accepted and appended to the session |
| `sandbox:edit-undone`       | The sandbox history cursor moved backward               |
| `sandbox:edit-redone`       | The sandbox history cursor moved forward                |
| `sandbox:edit-reverted`     | A visible sandbox history entry was removed             |
| `sandbox:undo-blocked`      | Undo was requested at the current undo boundary         |
| `sandbox:reset-all`         | Every visible sandbox edit was cleared                  |
| `sandbox:history-evicted`   | Old sandbox history entries were dropped by the cap     |
| `sandbox:mode-changed`      | Sandbox mode switched between Live and Compare          |
| `sandbox:session-imported`  | A local JSON sandbox session was applied                |
| `sandbox:session-exported`  | A sandbox session JSON download was created             |
| `sandbox:assessment-passed` | A sandbox assessment transitioned to passed             |
| `sandbox:panel-tab-opened`  | The active sandbox panel tab changed                    |
| `sandbox:pcap-exported`     | A sandbox PCAP download was created                     |
| `sandbox:url-overflow`      | A sandbox edit was omitted from URL state due to size   |

The five reserved points have typed contexts so they can be emitted and handled with `emit`/`on`,
but the built-in simulation does not emit them. A handler on them runs only for events your own
code emits — the session tracker, for example, records `fetch:intercept`/`fetch:respond` when an
app emits them (see the session demo).

## Usage

```typescript
import { useNetlabHooks } from '@koseki2580/netlab';

function MyComponent() {
  const { on } = useNetlabHooks();

  useEffect(() => {
    const unsubscribe = on('packet:forward', async (ctx, next) => {
      console.log(`Packet ${ctx.packet.id}: ${ctx.fromNodeId} → ${ctx.toNodeId}`);
      await next(); // pass the event on to the next handler
    });
    return unsubscribe; // cleanup on unmount
  }, [on]);
}
```

`useNetlabHooks()` must be called inside a `NetlabProvider`. It returns `{ on, emit }` bound to that
provider's hook engine. Both keep their identity across renders (memoized per engine), so
`useEffect(..., [on])` subscribes once rather than on every render.

## The `hookEngine` Singleton

`@koseki2580/netlab` also exports a module-level `hookEngine` instance, but it is **not** the engine
the simulation uses. Each `NetlabProvider` creates its own `HookEngine`, and the simulation
(`SimulationProvider` → `SimulationEngine`) and the sandbox emit on that provider-scoped engine,
and the session tracker listens to it. A handler registered on the singleton therefore never receives `packet:*`
or `sandbox:*` events from a provider-rendered simulation.

The singleton is only a fallback: a few sandbox and assessment components emit on it when they are
rendered without a surrounding `NetlabProvider`. To observe a provider's events from code that is
not a component, register through a component rendered inside that provider and pass the
callback in:

```tsx
import { useEffect } from 'react';
import { useNetlabHooks } from '@koseki2580/netlab';

function DropLogger() {
  const { on } = useNetlabHooks();
  useEffect(
    () =>
      on('packet:drop', async (ctx, next) => {
        console.warn(`[netlab] ${ctx.nodeId} dropped ${ctx.packet.id}: ${ctx.reason}`);
        await next();
      }),
    [on],
  );
  return null;
}

// <NetlabProvider topology={topology}>
//   <DropLogger />
//   ...
// </NetlabProvider>
```

Sandbox rejections reach the provider's engine too, including those raised while the edits are
applied (`sandbox:edit-rejected` with reason `unknown-kind`, `validation-failed` or `plugin-error`,
and `sandbox:snapshot-*-name` / `sandbox:snapshot-cap-exceeded`).

If you construct a `SimulationEngine` yourself, pass it the `HookEngine` you register on
(`new SimulationEngine(topology, hookEngine)`); the engine emits only on the instance it was given.

## Hook Context Types

### `packet:create`

```typescript
{
  packet: InFlightPacket;
  sourceNodeId: string;
}
```

### `packet:forward`

```typescript
{
  packet: InFlightPacket;
  fromNodeId: string;
  toNodeId: string;
  decision: ForwardDecision;
}
```

`fromNodeId` → `toNodeId` is the link the packet crosses on this hop: `fromNodeId` is the device
forwarding it and `toNodeId` the next device. On a path host-a → sw-1 → r-1 → srv-1 the events are
host-a → sw-1, sw-1 → r-1 and r-1 → srv-1. (When host-a already knows its gateway's MAC, it sends in
its `packet:create` hop and the first `packet:forward` is sw-1 → r-1.)

### `packet:deliver`

```typescript
{
  packet: InFlightPacket;
  destinationNodeId: string;
}
```

### `packet:drop`

```typescript
{
  packet: InFlightPacket;
  nodeId: string;
  reason: string;
}
```

### `switch:learn`

```typescript
{
  nodeId: string;
  mac: string;
  port: string;
}
```

### `router:lookup`

```typescript
{
  nodeId: string;
  destination: string;
  resolvedRoute: RouteEntry | null;
}
```

### `tcp:congestion`

```typescript
{
  connId: string;
  event: TcpCongestionEvent;
}
```

### `fetch:intercept`

```typescript
{
  request: Request;
  nodeId: string;
}
```

### `fetch:respond`

```typescript
{
  request: Request;
  response: Response;
  nodeId: string;
}
```

### `sandbox:edit-rejected`

```typescript
{
  edit: unknown;
  reason:
    | 'unknown-kind'
    | 'not-paused'
    | 'validation-failed'
    | 'plugin-error'
    | 'assessment-constraint-violated'
    | 'controlled-rejected'
    | 'controlled-timeout'
    | 'controlled-missing-callback';
}
```

### `sandbox:proposal-timeout`

```typescript
{
  edit: Edit;
}
```

### `sandbox:edit-applied`

```typescript
{
  edit: Edit;
}
```

### `sandbox:edit-undone`

```typescript
{
  edit: Edit;
  head: number;
}
```

### `sandbox:edit-redone`

```typescript
{
  edit: Edit;
  head: number;
}
```

### `sandbox:edit-reverted`

```typescript
{
  edit: Edit;
  head: number;
}
```

### `sandbox:undo-blocked`

```typescript
{
  head: number;
}
```

### `sandbox:reset-all`

```typescript
{
  count: number;
}
```

### `sandbox:history-evicted`

```typescript
{
  count: number;
}
```

### `sandbox:mode-changed`

```typescript
{
  mode: 'alpha' | 'beta';
}
```

### `sandbox:session-imported`

```typescript
{
  scenarioId: string;
  editCount: number;
  head: number;
}
```

### `sandbox:session-exported`

```typescript
{
  sizeBytes: number;
  scenarioId: string;
}
```

### `sandbox:assessment-passed`

```typescript
{
  rubricId: string;
  hintsUsed: number;
  durationMs: number;
}
```

### `sandbox:panel-tab-opened`

```typescript
{
  axis: 'packet' | 'node' | 'parameters' | 'traffic' | 'edits' | 'assessment';
}
```

### `sandbox:pcap-exported`

```typescript
{
  branch: 'alpha' | 'baseline' | 'whatif' | 'combined';
  bytes: number;
}
```

### `sandbox:url-overflow`

```typescript
{
  edit: Edit;
  reason: 'annotation-too-long';
  limit: number;
}
```

## Middleware Chain Behavior

- Handlers are called in registration order.
- A handler calls `next()` to pass the event to the next handler; omitting it stops later handlers
  from seeing the event.
- Hooks are `async`; you can `await` inside them.
- The simulation does not wait for, or read anything back from, the chain: not calling `next()` does
  not block a packet, and changing `ctx` does not change the trace. To make a device drop or route
  differently, change the topology (an ACL, a route, a failed link) and send again.
