# Interactive Sandbox

> **Status**: ✅ Implemented

The Interactive Sandbox lets a learner edit simulation state and immediately see the effect on the running topology. It is opt-in per demo through `NetlabProvider`.

## Opt-In Usage

```tsx
<NetlabProvider topology={topology} sandboxEnabled sandboxIntroId="sandbox-intro-mtu">
  <SimulationProvider>
    <DemoLayout />
  </SimulationProvider>
</NetlabProvider>
```

- `sandboxEnabled` mounts the sandbox surface.
- `sandboxIntroId` is optional. When present, the sandbox intro overlay is mounted on top of the sandbox.
- The sandbox is rendered inside `SimulationProvider` because it snapshots and rebuilds the active `SimulationEngine`.

## Mode Model

The sandbox has two modes:

- `alpha` / `Live`: one editable branch. This is the default.
- `beta` / `Compare`: baseline and what-if are rendered side by side.

The mode toggle lives in the panel header. When `beta` is active, the primary simulation canvas is replaced by `<BeforeAfterView>` and `<DiffTimeline>` stays visible below the main surface.

## Layout

The sandbox surface is a flex container — the simulation canvas and the `SandboxPanel` share the same row (or column on narrow viewports) and never overlap.

| Container width | Mode     | Canvas slot              | Sandbox panel                                                                   |
| --------------- | -------- | ------------------------ | ------------------------------------------------------------------------------- |
| ≥ 901 px        | `wide`   | `flex: 1; min-width: 0`  | right-side column, `width = clamp(280, persisted, min(50vw, 720))`, default 320 |
| ≤ 900 px        | `drawer` | `flex: 1; min-height: 0` | bottom drawer, `flex: 0 0 40vh; width: 100%`                                    |

The mode is decided by `window.matchMedia('(max-width: 900px)')` on the host viewport — not the canvas-surface's own width — to avoid the breakpoint flipping the panel on and off in a feedback loop. The opener pill (visible when the sandbox is collapsed) anchors to `top: 12, right: 12` in wide mode and to `bottom: 12, right: 12` in drawer mode.

In wide mode, the panel exposes a 6 px-wide drag handle on its left edge with `role="separator"` and `aria-orientation="vertical"`. The handle is keyboard-operable:

| Key          | Action                                     |
| ------------ | ------------------------------------------ |
| `ArrowLeft`  | widen the panel by 10 px                   |
| `ArrowRight` | narrow the panel by 10 px                  |
| `Home`       | jump to the minimum width (280 px)         |
| `End`        | jump to the maximum width (min(50vw, 720)) |

The width is persisted to `localStorage` under the key `netlab.sandbox.width`. On reload the stored value is clamped against the current viewport so a wide-viewport setting cannot strand the panel offscreen on a narrow device. The drag handle is not rendered in drawer mode, in `minimal` embeds, or in `compact` embeds.

`SimulationOverlayDock` (route table + packet viewer) anchors to the canvas slot's `right: 12`, which sits outside the panel's x-range, so dock items are always visible while the sandbox is open.

## Editing Surface

`SandboxPanel` exposes five default tabs, plus an `Assessment` tab when the active scenario has an assessment rubric:

- `Packet`: edit the selected packet trace hop. The current implementation supports TTL and raw payload replacement.
- `Node`: summarize node/link edits already recorded in the session. Right-click a node or link on the canvas to open the inline editor popover.
- `Parameters`: adjust global TCP, OSPF, ARP, and engine parameters. If Compare is active, parameter edits switch back to Live first.
- `Traffic`: launch synthetic ICMP/TCP/UDP flows and keep simple in-memory presets.
- `Edits`: inspect active edits plus redo-tail entries, revert individual active edits, undo to a specific row, or reset all edits.
- `Assessment`: shows goal-based rubric progress, hint tiers, and the local submission flow for assessment scenarios.

Entity-level edits open in `<EditPopover>`:

- Node popovers expose route, MTU, NAT, and ACL editors.
- Edge popovers expose link up/down editing.
- Packet timeline rows expose packet editing from the trace timeline context menu.

## URL Persistence

Sandbox state is shareable through query parameters:

| Param                      | Meaning                                                           |
| -------------------------- | ----------------------------------------------------------------- |
| `sandbox=1`                | Enables the sandbox surface for sandbox-ready demos.              |
| `sandboxTab=<axis>`        | Selects `packet`, `node`, `parameters`, `traffic`, or `edits`.    |
| `sandboxState=<base64url>` | Encodes the current visible edit session as UTF-8 JSON.           |
| `intro=<sandbox-intro-id>` | Starts a built-in sandbox intro on its paired demo.               |
| `assessment=<scenario-id>` | Starts a goal-based assessment scenario and enables sandbox mode. |

`SandboxProvider` keeps `sandboxState` synchronized with the current visible session via `history.replaceState`, so copying the current URL preserves the active edit log. Redo-tail history is intentionally dropped on URL share. Use the panel header's `Export` action when the full `backing` history plus `head` cursor must be preserved in a local JSON file.

The serialized payload is:

```ts
interface SerializedSandboxState {
  version: 1;
  edits: Edit[];
}
```

Malformed or unknown edits are ignored on load instead of crashing the demo.

## File Import / Export

The panel header includes local-only session file actions:

- `Export` downloads a versioned JSON session file.
- `Import` reads a local `.json` file, validates it, shows a preview, and applies it only after confirmation.

Session files use the shared edit codec from URL persistence, but wrap it with `schemaVersion`, `scenarioId`, `initialParameters`, `backing`, `head`, `savedAt`, and `toolVersion`. See [Sandbox Session Import / Export](sandbox-session-io.md).

## PCAP Export

The panel header includes a **PCAP** button that downloads the current simulation trace as a `.pcap` or `.pcapng` file that Wireshark and tcpdump can open directly.

In α (Live) mode a single what-if `.pcap` is downloaded. In β (Compare) mode a branch selector (`What-if`, `Baseline`, `Combined`) appears next to the button. The `Combined` option produces a pcapng file with per-frame `Comment` options tagging each packet as `"baseline"` or `"whatif"`. Safari < 16 falls back to two separate `.pcap` files.

`DiffTimeline` also adds inline PCAP buttons next to each track label and a `Combined` button in its header.

Full format and API details: [PCAP Export — Sandbox Mode](pcap-export.md#sandbox-mode).

## Trace Annotations

Sandbox annotations attach notes to packet trace events without changing simulation behavior. They are stored as root-level snapshot metadata and changed through `trace.annotate.*` edits, so undo, redo, history, URL state, session files, and PCAP export treat them like the rest of the sandbox edit log.

The Edits tab includes an annotation-only view with author filtering and search. Packet and diff timelines render compact callouts for annotated events. Scenario-authored annotations are locked and remain read-only to learners.

Full behavior and markdown rules: [Sandbox Trace Annotations](sandbox-annotations.md).

## Supported Demos

The Gallery renders sandbox-ready entries in a dedicated **Interactive Sandbox** section. Today these entries are wired for sandbox mode:

- `MTU & Fragmentation`
- `TCP Handshake`
- `OSPF Convergence`
- `NAT / PAT`
- `ARP Basics`
- `All-in-One`

The first four entries in that section are sandbox intros ordered as MTU, TCP, OSPF, and NAT. Regular sandbox-ready demo cards follow those onboarding entries.

## Hook Events

The sandbox emits additive hook events on the enclosing `NetlabProvider`'s hook engine (subscribe with `useNetlabHooks().on`; the exported `hookEngine` singleton is used only when no provider is present):

- `sandbox:edit-applied`
- `sandbox:edit-undone`
- `sandbox:edit-redone`
- `sandbox:edit-reverted`
- `sandbox:undo-blocked`
- `sandbox:reset-all`
- `sandbox:history-evicted`
- `sandbox:edit-rejected` (`assessment-constraint-violated` is used when an assessment constraint blocks an edit)
- `sandbox:proposal-timeout`
- `sandbox:mode-changed`
- `sandbox:session-imported`
- `sandbox:session-exported`
- `sandbox:assessment-passed`
- `sandbox:panel-tab-opened`
- `sandbox:pcap-exported`
- `sandbox:url-overflow`

These events are intended for analytics, guided onboarding, and higher-level orchestration. They are notifications, not veto points.

## Tutorial Conflict

`SandboxProvider` and `TutorialProvider` are mutually exclusive. Mounting both in the same subtree raises:

```txt
SandboxProvider cannot mount under TutorialProvider; see docs/ui/sandbox.md#tutorial-conflict
```

The sandbox surface is wrapped in `SandboxErrorBoundary`, so this conflict renders an inline warning instead of a blank subtree. The intro flow does not weaken this mutex: it reuses `TutorialRunner` headlessly and never mounts `TutorialProvider`.

## Public Surface

Library consumers can import:

- `SandboxProvider`
- `useSandbox`
- `useUndoRedo`
- `EditSession`
- `encodeSandboxEdits`
- `decodeSandboxEdits`
- `updateSandboxSearch`
- `encodeEdit`
- `decodeEdit`
- `SandboxPanel`
- `BeforeAfterView`
- `DiffTimeline`
- `EditPopover`

## Related Docs

- [Sandbox Introduction](sandbox-intro.md)
- [Sandbox Undo And History](sandbox-undo.md)
- [Sandbox Session Import / Export](sandbox-session-io.md)
- [Sandbox Session Recording & Replay](sandbox-recording.md)
- [Sandbox Trace Annotations](sandbox-annotations.md)
- [Query Params](../deployment/query-params.md)
- [Hook System](../core/hooks.md)
