/**
 * Centralized `data-testid` constants for Playwright e2e specs.
 *
 * Convention: every locator a spec uses to click, fill, or assert against
 * lives here. Components attach the same string via `data-testid={…}` (or a
 * literal). The `netlab/no-raw-locators-in-e2e` ESLint rule forbids
 * `getByText`, `getByLabel`, regex `getByRole({ name })`, and `locator('text=…')`
 * in `e2e/**` so the catalog stays the single source of truth.
 *
 * Naming: kebab-case `<area>-<element>` or `<area>-<feature>-<element>`. Do
 * NOT rename legacy ids that were grandfathered in (e.g. `gre-outer`,
 * `wireless-loss`); they remain stable contracts with their demos.
 *
 * See {@link ../docs/dev/e2e-locators.md} for the full policy.
 */

export const SEL = {
  app: {
    root: 'netlab-root',
    loadFailed: 'page-load-failed',
    loadRetry: 'page-load-retry',
    loadHome: 'page-load-home',
  },
  gallery: {
    root: 'gallery-root',
    heading: 'gallery-heading',
    /** One lesson card, and the links it leads with. */
    card: 'gallery-card',
    cardOpen: 'gallery-card-open',
    compareLink: 'gallery-compare-link',
    progressSection: 'gallery-progress-section',
    localeToggleJa: 'gallery-locale-toggle-ja',
    localeToggleEn: 'gallery-locale-toggle-en',
    devStrip: 'gallery-dev-strip',
    installCommand: 'gallery-install-command',
    installCopy: 'gallery-install-copy',
    devLink: (name: 'npm' | 'github' | 'api' | 'embed') => `gallery-dev-link-${name}`,
    showAll: (categoryId: string) => `gallery-show-all-${categoryId}`,
    themeMode: (mode: 'light' | 'dark') => `gallery-theme-${mode}`,
    progressExport: 'gallery-progress-export',
    progressClear: 'gallery-progress-clear',
    progressConfirmId: 'gallery-progress-confirm-id',
    progressConfirmClear: 'gallery-progress-confirm-clear',
    progressImport: 'gallery-progress-import',
    progressImportJsonInput: 'gallery-progress-import-json',
    progressExportJsonOutput: 'gallery-progress-export-json',
    assessmentEntryLink: 'gallery-assessment-link',
    /** A tag filter chip, by its tag key (`Drill`), whatever language its label is in. */
    tagChip: (tag: string) => `gallery-tag-chip-${tag}`,
    activeFilters: 'gallery-active-filters',
  },
  commandPalette: {
    search: 'command-palette-search',
    optionFirst: 'command-palette-option',
  },
  nodeDetail: {
    closePanel: 'node-detail-close',
  },
  /** The one task a small lesson sets: its goal, and what happened. */
  lessonTask: {
    goal: 'lesson-task-goal',
    outcome: 'lesson-task-outcome',
    path: 'lesson-task-path',
  },
  brief: {
    fullCard: 'preflight-fullcard',
    strip: 'preflight-strip',
    start: 'preflight-start',
  },
  sandbox: {
    surface: 'sandbox-surface',
    panel: 'sandbox-panel',
    canvasSlot: 'sandbox-canvas-slot',
    resizeHandle: 'sandbox-panel-resize-handle',
    shortcutsHelpBtn: 'sandbox-shortcuts-help-btn',
    shortcutsDialog: 'sandbox-shortcuts-dialog',
    narrationRegion: 'sandbox-narration-region',
    modeSwitch: 'sandbox-mode-switch',
    collapse: 'sandbox-collapse',
    exportSession: 'sandbox-export-session',
    importSessionInput: 'sandbox-import-session-input',
    importSessionPreview: 'sandbox-import-session-preview',
    importSessionApply: 'sandbox-import-session-apply',
    exportScenarioOpen: 'sandbox-export-scenario-open',
    exportScenarioDialog: 'sandbox-export-scenario-dialog',
    exportScenarioId: 'sandbox-export-scenario-id',
    exportScenarioTitle: 'sandbox-export-scenario-title',
    exportScenarioSummary: 'sandbox-export-scenario-summary',
    exportScenarioPreseed: 'sandbox-export-scenario-preseed',
    exportScenarioPreview: 'sandbox-export-scenario-preview',
    exportScenarioDownload: 'sandbox-export-scenario-download',
    pcapDownload: 'sandbox-pcap-download',
    pcapDownloadBaseline: 'sandbox-pcap-download-baseline',
    pcapDownloadWhatif: 'sandbox-pcap-download-whatif',
    pcapDownloadCombined: 'sandbox-pcap-download-combined',
    pcapBranchSelect: 'sandbox-pcap-branch-select',
    fastModeToggle: 'sandbox-fast-mode-toggle',
    proposalPending: 'sandbox-proposal-pending',
    introOverlay: 'sandbox-intro-overlay',
    introStepPanel: 'sandbox-intro-step-panel',
    introStart: 'sandbox-intro-start',
    annotationListItem: 'annotation-list-item',
    annotationsFilter: 'sandbox-annotations-filter',
    linkEditor: {
      root: 'sandbox-link-editor',
      stateDown: 'sandbox-link-state-down',
      apply: 'sandbox-link-state-apply',
    },
    edits: {
      list: 'edit-list-item',
      resetAll: 'sandbox-edits-reset-all',
      revertEdit: (n: number) => `sandbox-edits-revert-${n}`,
    },
    tabs: {
      packet: 'sandbox-tab-packet',
      node: 'sandbox-tab-node',
      parameters: 'sandbox-tab-parameters',
      traffic: 'sandbox-tab-traffic',
      edits: 'sandbox-tab-edits',
      assessment: 'sandbox-tab-assessment',
    },
    parameters: {
      engineTickMs: 'sandbox-param-engine-tick-ms',
      maxTtl: 'sandbox-param-max-ttl',
    },
    traffic: {
      source: 'sandbox-traffic-source',
      destination: 'sandbox-traffic-destination',
      protocol: 'sandbox-traffic-protocol',
      launch: 'sandbox-traffic-launch',
    },
    editPopover: {
      root: 'sandbox-edit-popover',
      mtuInput: 'sandbox-mtu-bytes',
      mtuApply: 'sandbox-mtu-apply',
      natKind: 'sandbox-nat-kind',
      natTranslateTo: 'sandbox-nat-translate-to',
      natAdd: 'sandbox-nat-add',
      natEditor: 'sandbox-nat-editor',
      natEditorRemoveFirst: 'sandbox-nat-editor-remove',
      routeNetwork: 'sandbox-route-network',
      routeNextHop: 'sandbox-route-next-hop',
      routeInterface: 'sandbox-route-interface',
      routeAdd: 'sandbox-route-add',
      nodeNote: 'sandbox-node-note',
      nodeNoteApply: 'sandbox-node-note-apply',
      lossPercent: 'sandbox-link-loss-percent',
      linkApply: 'sandbox-link-apply',
      tcpSynFlag: 'sandbox-tcp-syn-flag',
      tcpRstFlag: 'sandbox-tcp-rst-flag',
      tcpFlagsApply: 'sandbox-tcp-flags-apply',
    },
  },
  tutorial: {
    overlay: 'tutorial-overlay',
    stepPanel: 'tutorial-step-panel',
    start: 'tutorial-start',
  },
  controlledSandbox: {
    pending: 'controlled-sandbox-pending',
    proposeDown: 'controlled-sandbox-propose-down',
    proposeUp: 'controlled-sandbox-propose-up',
    accept: 'controlled-sandbox-accept',
    reject: 'controlled-sandbox-reject',
    topologyJson: 'controlled-topology-json',
  },
  packetViewer: {
    panel: 'packet-viewer-panel',
  },
  demo: {
    // Generic narration / trace log container scoped per-demo. The demo wires
    // `data-testid="demo-trace-log"` on the region that prints simulator
    // narration; specs use `getByTestId(SEL.demo.traceLog)` and `toContainText`.
    traceLog: 'demo-trace-log',
    primaryAction: 'demo-primary-action',
    secondaryAction: 'demo-secondary-action',
    // Per-demo widgets (legacy ids preserved verbatim).
    greOuter: 'gre-outer',
    greShim: 'gre-shim',
    greInner: 'gre-inner',
    greKeyB: 'gre-key-b',
    greSend: 'gre-send',
    greHex: 'gre-hex',
    mplsLdp: 'mpls-ldp',
    mplsPhp: 'mpls-php',
    mplsStack: 'mpls-stack',
    mplsPhpDisable: 'mpls-php-disable',
    vpnv4Route: 'vpnv4-route',
    vxlanOuter: 'vxlan-outer',
    vxlanSend: 'vxlan-send',
    vxlanStatus: 'vxlan-status',
    vxlanHex: 'vxlan-hex',
    evpnType2: 'evpn-type2',
    evpnType5: 'evpn-type5',
    arpSuppression: 'arp-suppression',
    arpSuppressionToggle: 'arp-suppression-toggle',
    arpSuppressionModel: 'arp-suppression-model',
    wirelessAssociation: 'wireless-association',
    wirelessLoss: 'wireless-loss',
    wpaMessages: 'wpa-messages',
    hiddenNode: 'hidden-node',
    hiddenNodeToggle: 'hidden-node-toggle',
    stationDistance: 'wireless-station-distance',
    ospfv3Ecmp: 'ospfv3-ecmp',
    mpBgpRoute: 'mp-bgp-route',
    r1Ipv6Routes: 'r1-ipv6-routes',
    ospfv3LinkFail: 'ospfv3-link-fail',
    ospfFailLink: 'ospf-fail-link',
    slaacMode: 'slaac-mode',
    hostDns: 'host-dns',
    dhcpv6FlagM0O1: 'dhcpv6-flag-m0-o1',
    dhcpv6FlagM0O0: 'dhcpv6-flag-m0-o0',
    vrrpMaster: 'vrrp-master',
    memberCount: 'member-count',
    lacpMember: 'lacp-member',
    haFailGateway: 'ha-fail-gateway',
    haFailLacp: 'ha-fail-lacp',
    h2Stream: (id: number) => `h2-stream-${id}`,
    h3StreamLossToggle: 'h3-quic-loss-toggle',
    h3Stream: (id: number) => `h3-stream-${id}`,
    /** The negotiated protocol, or the alert when the negotiation failed. */
    tlsAlpn: 'tls-alpn',
    /** The handshake messages in order, each with what it carries. */
    tlsHandshakeMessages: 'tls-handshake-messages',
    tcpCongestionReset: 'tcp-congestion-again',
    tcpCongestionRun: 'tcp-congestion-send',
    tcpCongestionChart: 'tcp-congestion-chart',
    tcpCongestionEmpty: 'tcp-congestion-empty',
    /** A step can carry several events, so the id names both. */
    tcpCongestionEvent: (step: number, type: string) => `tcp-congestion-event-${step}-${type}`,
    tlsRunHandshake: 'tls-run-handshake',
    tlsForceAlpnMismatch: 'tls-force-alpn-mismatch',
    httpsAlertBanner: 'https-alert-banner',
    ipv6SendEcho: 'ipv6-send-echo',
    linkQosBurst: 'link-qos-burst',
    linkQosSection: 'link-qos-section',
    observabilityFlow: 'observability-send-flow',
    observabilitySflow: 'observability-sflow-tab',
    dscpSend: 'dscp-send',
    ecmpSend: 'ecmp-send',
    dhcpRun: 'dhcp-run',
    tcpConnect: 'tcp-connect',
  },
  /** The 3-pane topology editor: layer palette, canvas, inspector rail. */
  editor: {
    canvas: 'editor-canvas',
    palette: 'editor-palette',
    paletteEmpty: 'editor-palette-empty',
    paletteItem: (id: string) => `editor-palette-${id}`,
    layerToggle: (layer: string) => `editor-layer-toggle-${layer}`,
    sidebar: 'editor-sidebar',
    sidebarTab: (tab: string) => `editor-sidebar-tab-${tab}`,
    sidebarPanel: (tab: string) => `editor-sidebar-panel-${tab}`,
    nodeEditor: 'editor-node-editor',
    nodeEditorEmpty: 'editor-node-empty',
    nodeIp: 'editor-node-ip',
    run: 'editor-run',
    results: 'editor-results',
    resultsDelivered: 'editor-results-delivered',
    historyEmpty: 'editor-history-empty',
  },
  /** The simulator canvas: area clustering, illustration mode, host control. */
  canvas: {
    /** The simulator canvas's drawing surface, whichever engine renders it. */
    root: 'netlab-canvas',
    /** One device on the canvas, named the same way by every engine. */
    node: 'topology-node',
    /** The dot that travels the links while a trace is played. */
    packet: 'canvas-packet',
    /** The address drawn under a host. */
    nodeIp: 'topology-node-ip',
    /** A sentence said at a stop on the packet's way: a question, an answer, "not for me". */
    stopBubble: 'canvas-stop-bubble',
    areaCluster: 'area-cluster',
    /** The bottom-left legend naming each area and its prefix. */
    areaLegend: 'area-legend',
    controlledJson: 'controlled-topology-json',
  },
  /** Shared result panels drawn beside or over a lesson. */
  results: {
    traceSummary: 'trace-summary',
    packetViewer: 'packet-viewer-panel',
    failurePanel: 'failure-toggle-panel',
  },
  /** A lesson page's own teaching copy. */
  lesson: {
    brief: 'lesson-brief',
  },
  /** The step-through panel a lesson shows beside its canvas. */
  steps: {
    controls: 'step-controls',
    readout: 'step-readout',
    exchangePosition: 'step-exchange-position',
    /** The panel's next-step button when stepping is not the lesson's primary action. */
    action: 'demo-step-action',
  },
  /** The simulator's transport bar above the canvas. */
  transport: {
    step: 'sim-step',
    /** "Step N of M: …" — changes on every step. */
    status: 'sim-status',
  },
  /** The header every lesson page shares. */
  shell: {
    title: 'demo-shell-title',
    desc: 'demo-shell-desc',
    back: 'demo-shell-back',
  },
  /** The route table drawn over a lesson's canvas. */
  routeTable: {
    toggle: 'route-table-toggle',
    body: 'route-table-body',
  },
  /**
   * The offline HTML user guide. It is a static page built from a template,
   * so these are its element ids rather than test ids.
   */
  guide: {
    title: '#site-title',
    language: '#language-select',
    search: '#search-input',
    themeToggle: '#theme-toggle',
    content: '#content',
    section: '.guide-section',
  },
  /** The HTTP/1.1 lesson's request buttons. */
  http: {
    getRoot: 'http-get-root',
    getUser: 'http-get-user',
    postEcho: 'http-post-echo',
    sessionCount: 'http-session-count',
  },
  /** The TCP handshake lesson's connection state. */
  tcp: {
    connect: 'tcp-connect',
    disconnect: 'tcp-disconnect',
    clientState: 'tcp-client-state',
    teachingFlow: 'tcp-teaching-flow',
    serverState: 'tcp-server-state',
  },
  /** The session-inspector lesson's controls. */
  session: {
    send: 'session-send',
    count: 'session-count',
  },
  /** The guided six-step course a beginner starts with. */
  course: {
    banner: 'gallery-course-banner',
    progress: 'course-progress',
    title: 'course-title',
    goal: 'course-goal',
    task: 'course-task',
    send: 'course-send',
    outcome: 'course-outcome',
    next: 'course-next',
    finished: 'course-finished',
    restart: 'course-restart',
    /** Step 6: a way to send, the predicted routing-table row, and the verdict on it (REQ-461). */
    way: (from: string, to: string) => `course-way-${from}-${to}`,
    guess: (destination: string) => `course-guess-${destination}`,
    verdict: 'course-prediction-verdict',
    /** The language switch in the step's panel and on the finish card (REQ-585). */
    locale: (locale: 'en' | 'ja') => `course-locale-${locale}`,
    /** Steps 3 and 4: the prediction asked before the send, and the way past it (REQ-586). */
    predictQuestion: 'course-predict-question',
    predict: (choice: string) => `course-predict-${choice}`,
    predictSkip: 'course-predict-skip',
    /** Step 3: the switch's MAC table under its box and its rows (REQ-587). */
    macTable: 'course-mac-table',
    macRow: 'course-mac-row',
    /** Step 3: what a later send did differently (REQ-588). */
    again: 'course-again',
    caption: 'course-caption',
    diagram: 'course-diagram',
    canvas: 'course-canvas',
    panel: 'course-panel',
    headline: 'course-headline',
    points: 'course-points',
  },
  /** Hands-on exercises: the hub, a level, one exercise, placement and the record. */
  /** The learning path and its tests, named by stage (REQ-624). */
  learningPath: {
    page: 'path-page',
    stageTitle: (n: number) => `path-stage-${n}-title`,
    examLevel: (level: number) => `exam-level-${level}`,
  },
  /** The subnetting page: its starter card and its drill (REQ-621, REQ-622). */
  subnetPractice: {
    starterPair: (n: number) => `subnet-starter-q${n}`,
    starterAddress: (n: number, side: 'a' | 'b') => `subnet-starter-q${n}-${side}`,
    starterSame: (n: number) => `subnet-starter-q${n}-same`,
    drillPrompt: 'subnet-drill-prompt',
    drillInput: 'subnet-drill-input',
    drillCheck: 'subnet-drill-check',
    drillYes: 'subnet-drill-yes',
    drillNo: 'subnet-drill-no',
    drillCorrect: 'subnet-drill-correct',
    drillIncorrect: 'subnet-drill-incorrect',
    drillAdvance: 'subnet-drill-advance',
    andGrid: 'subnet-and-grid',
    andCell: (n: number) => `subnet-and-cell-${n}`,
    andCheck: 'subnet-and-check',
    andResult: 'subnet-and-result',
  },
  exercises: {
    galleryCard: 'gallery-exercises-card',
    /** Hub and level page. */
    level: (level: number) => `exercises-level-${level}`,
    levelStatus: (level: number) => `exercises-level-status-${level}`,
    /** The one short line a level leads with. */
    levelHeadline: (level: number) => `exercises-level-headline-${level}`,
    start: (level: number) => `exercises-start-${level}`,
    empty: (level: number) => `exercises-empty-${level}`,
    levelLink: (level: number) => `exercises-level-link-${level}`,
    placementLink: 'exercises-placement',
    reportLink: 'exercises-report',
    storageNotice: 'exercises-storage-notice',
    kinds: 'exercises-kinds',
    kind: (templateId: string) => `exercises-kind-${templateId}`,
    recent: 'exercises-recent',
    cycle: 'exercises-cycle',
    /** The before/after comparison on a level's page. */
    cycleStart: 'exercises-cycle-start',
    cycleBefore: 'exercises-cycle-before',
    cycleAgain: 'exercises-cycle-again',
    cycleResult: 'exercises-cycle-result',
    cycleCeiling: (cycleId: string) => `exercises-cycle-ceiling-${cycleId}`,
    cycleProgress: 'exercise-cycle-progress',
    /** One exercise. */
    panel: 'exercise-panel',
    brief: 'exercise-brief',
    goal: (checkId: string) => `exercise-goal-${checkId}`,
    diagram: 'exercise-diagram',
    settings: 'exercise-settings',
    actions: 'exercise-actions',
    check: 'exercise-check',
    next: 'exercise-next',
    reset: 'exercise-reset',
    backToLevel: 'exercise-back-to-level',
    missing: 'exercise-missing',
    result: 'exercise-result',
    resultSummary: 'exercise-result-summary',
    resultDone: 'exercise-result-done',
    resultStale: 'exercise-result-stale',
    resultGoal: (checkId: string) => `exercise-result-${checkId}`,
    /** After a miss only the first goal not met is listed; this shows the rest. */
    resultMore: 'exercise-result-more',
    triesNote: 'exercise-tries-note',
    diagramNotes: 'exercise-diagram-notes',
    replay: (checkId: string) => `exercise-replay-${checkId}`,
    /** Two devices with one address: the ARP question for it and its two answers (REQ-623). */
    arpDuplicate: 'exercise-arp-duplicate',
    arpAsk: 'exercise-arp-ask',
    arpAnswer: 'exercise-arp-answer',
    arpReal: 'exercise-arp-real',
    /** The n-th address offered for a host (levels 1 and 2). */
    chip: (index: number) => `exercise-chip-${index}`,
    hint: 'exercise-hint',
    hintCost: 'exercise-hint-cost',
    hintText: (tier: number) => `exercise-hint-${tier}`,
    giveUp: 'exercise-giveup',
    giveUpYes: 'exercise-giveup-yes',
    reference: 'exercise-reference',
    referenceApply: 'exercise-reference-apply',
    lessons: 'exercise-lessons',
    /** Point first, then fix: the button that points at a device (`pc2`) or a side of a router (`r1:lan`). */
    suspect: (key: string) => `exercise-suspect-${key}`,
    suspectStep: 'exercise-suspect-step',
    suspectNote: (key: string) => `exercise-suspect-note-${key}`,
    /** What a press on a cable of the diagram just did, in one line. */
    cableSaid: 'exercise-cable-said',
    /** A level's second short line (the kinds of task still open, or what is next) and its full rule. */
    levelMissing: (level: number) => `exercises-level-missing-${level}`,
    levelNext: (level: number) => `exercises-level-next-${level}`,
    levelRule: (level: number) => `exercises-level-rule-${level}`,
    /** Choose-a-design exercises. */
    option: (optionId: string) => `exercise-option-${optionId}`,
    predict: (outcome: 'reach' | 'no-reach' | 'detour') => `exercise-predict-${outcome}`,
    designNeeded: 'exercise-design-needed',
    predictionOutcome: 'exercise-prediction-outcome',
    optionExplain: 'exercise-option-explain',
    /** Placement. */
    placementQuestion: 'placement-question',
    placementAnswer: (answer: 'yes' | 'no') => `placement-answer-${answer}`,
    placementProgress: 'placement-progress',
    placementStop: 'placement-stop',
    placementResult: 'placement-result',
    placementStart: 'placement-start',
    skip: 'exercise-skip',
    /** The record. */
    reportLevels: 'report-levels',
    reportEstimate: 'report-estimate',
    reportExport: 'report-export',
    reportDownload: 'report-download',
    reportCopy: 'report-copy',
    reportCopyStatus: 'report-copy-status',
    reportClear: 'report-clear',
    reportClearYes: 'report-clear-yes',
  },
  /** The spanning-tree lesson's own trace panel. */
  stp: {
    /** The hop-by-hop path the last ping took, written out. */
    tracePath: 'stp-trace-path',
    /** Whether the segment spanning tree blocked was used. */
    blockedSegment: 'stp-blocked-segment',
    /** Whether the last ping arrived. */
    traceStatus: 'stp-trace-status',
    /** Ping one host pair, named by the two hosts' letters. */
    ping: (pair: string) => `stp-ping-${pair}`,
    /** A switch's bridge priority (a select of 802.1D-2004 values, REQ-609). */
    priority: (switchId: string) => `stp-priority-${switchId}`,
    /** The root election card: predictions, the BPDU list and the result (REQ-610). */
    election: 'stp-election',
    predictRoot: (switchId: string) => `stp-predict-root-${switchId}`,
    /** `ab`, `ac`, `bc` or `none`. */
    predictLink: (link: string) => `stp-predict-link-${link}`,
    exchange: 'stp-exchange',
    bpdu: 'stp-bpdu',
    bpduNote: 'stp-bpdu-note',
    bpduNext: 'stp-bpdu-next',
    bpduSkip: 'stp-bpdu-skip',
    electionResult: 'stp-election-result',
    verdictRoot: 'stp-verdict-root',
    verdictLink: 'stp-verdict-link',
    blockedWhy: 'stp-blocked-why',
    rootBridge: 'stp-root-bridge',
    blockedLink: 'stp-blocked-link',
    caption: 'stp-caption',
  },
  /** The IGMP snooping lesson's own controls. */
  multicast: {
    /** Join or leave the group, per receiver, named by its label. */
    membership: (label: string) => `multicast-membership-${label.toLowerCase()}`,
    send: 'multicast-send',
    /** The RESULT card's value: who got the last send, or "not sent". */
    result: 'multicast-result',
    /** One VLAN 10 receiver's outcome of the last send, named by its label. */
    outcome: (label: string) => `multicast-outcome-${label.toLowerCase()}`,
    /** SW1's snooping table card, its rows, and the last IGMP message's line (REQ-611). */
    snooping: 'multicast-snooping',
    snoopingRow: 'multicast-snooping-row',
    igmpLine: 'multicast-igmp-line',
    groupMac: 'multicast-group-mac',
  },
  /** The OSPF convergence lesson's prediction and probe route (REQ-608, REQ-612). */
  ospfLesson: {
    sendProbe: 'ospf-send-probe',
    predict: (router: string) => `ospf-predict-${router.toLowerCase()}`,
    predictResult: 'ospf-predict-result',
    routeCurrent: 'ospf-route-current',
  },
  /** The embed demo's simulated light-mode host page. */
  embed: {
    lightHost: 'embed-light-host',
  },
  /** The opt-in maxGraph canvas engine. */
  maxGraph: {
    canvas: 'maxgraph-canvas',
    controls: 'maxgraph-controls',
    minimap: 'maxgraph-minimap',
    zoomIn: 'maxgraph-zoom-in',
    zoomOut: 'maxgraph-zoom-out',
    zoomReset: 'maxgraph-zoom-reset',
    fit: 'maxgraph-fit',
    grid: 'maxgraph-grid',
  },
  traceFilter: {
    searchbox: 'trace-filter-searchbox',
    statusLabel: 'trace-filter-status',
    hop: 'trace-hop',
  },
  hopInspector: {
    root: 'hop-inspector',
  },
  /** The VLAN lesson's trace and tags (REQ-490..492). */
  vlanLesson: {
    sendA1B1: 'vlan-send-a1-b1',
    breakTrunk: 'vlan-break-trunk',
    result: 'vlan-latest-result',
    traceLog: 'demo-trace-log',
    hop: 'trace-hop',
    tagChip: 'trace-hop-vlan-tag',
    hopInspector: 'hop-inspector',
    noAnswer: 'challenge-no-answer',
  },
  /** The DNS resolution lesson's prediction, message terms and pinned layout (REQ-597..600). */
  dnsLesson: {
    intro: 'dns-intro',
    guess: (server: 'root' | 'com' | 'example') => `dns-guess-${server}`,
    predictFirst: 'dns-predict-first',
    predictResult: 'dns-predict-result',
    lookup: (id: 'first' | 'cached' | 'missing' | 'missing-cached') => `dns-lookup-${id}`,
    steps: 'dns-steps',
    step: (n: number) => `dns-step-${n}`,
    term: (term: 'rd' | 'glue' | 'aa' | 'ttl' | 'nxdomain') => `dns-term-${term}`,
    showAll: 'dns-show-all',
    stepCount: 'dns-step-count',
    /** The pinned lesson's diagram and the action bar under it, on a phone. */
    diagram: 'lesson-diagram',
    actions: 'lesson-actions',
  },
  /** A pinned lesson on a phone, and what it pins (REQ-602..605). */
  pinnedLesson: {
    diagram: 'lesson-diagram',
    actions: 'lesson-actions',
    panel: 'lesson-panel',
    stepStatus: 'lesson-step-status',
    ttlSend: 'ttl-ping-send',
    tracerouteRun: 'traceroute-run',
    routeTable: 'multi-hop-route-table',
    arpSend: 'demo-primary-action',
    arpStepBox: 'arp-step-controls',
    arpStep: 'demo-step-action',
    arpStepReadout: 'step-readout',
    arpStepHint: 'step-hint',
    arpNote: 'arp-remember-note',
    interfaceSend: 'interface-send',
    tcpFlowRun: 'tcp-flow-run',
    vpcGuessArrives: 'vpc-guess-arrives',
    vpcSend: 'vpc-send',
  },
  /** The MTU lesson's prediction and the Hop Inspector's fragment fields (REQ-617, REQ-618). */
  mtuFields: {
    brief: 'mtu-brief',
    predict: 'mtu-predict',
    count: (n: number) => `mtu-predict-count-${n}`,
    offset: (bytes: number) => `mtu-predict-offset-${bytes}`,
    result: 'mtu-predict-result',
    ping: 'demo-primary-action',
    row: 'trace-hop',
    inspector: 'hop-inspector',
  },
  /** The DHCP & DNS lesson's prediction and per-message DHCP fields (REQ-619). */
  dhcpFields: {
    run: 'dhcp-run',
    card: 'dhcp-card',
    predict: 'dhcp-predict',
    guess: (choice: string) => `dhcp-predict-${choice}`,
    result: 'dhcp-predict-result',
    fields: 'dhcp-fields',
    field: (name: string) => `dhcp-field-${name}`,
    ackNote: 'dhcp-ack-note',
    step: 'demo-primary-action',
    stepHint: 'step-hint',
    position: 'step-exchange-position',
    node: 'topology-node',
  },
  /** The HTTPS lesson's message fields and on-path observer view (REQ-620). */
  httpsFields: {
    brief: 'lesson-brief',
    run: 'tls-run-handshake',
    arrow: 'https-arrow',
    field: (name: string) => `https-field-${name}`,
    showAll: 'https-show-all',
    guessHellos: 'https-guess-hellos',
    answer: 'https-eavesdrop-answer',
    observer: 'https-observer-toggle',
    sealed: 'https-sealed',
  },
  /** The NAT lesson's sends and translation table (REQ-601). */
  natLesson: {
    sendA: 'nat-send-client-a',
    sendB: 'nat-send-client-b',
    reply: (port: number) => `nat-send-reply-${port}`,
    table: 'nat-table',
    tableHeading: 'nat-table-heading',
    row: 'nat-table-row',
    rowNew: 'nat-row-new',
    replyResult: 'nat-reply-result',
  },
  /** Lessons that show the packet before the verdict, with TTLs and the ARP second send (REQ-590..596). */
  packetFirst: {
    packet: 'canvas-packet',
    hopBubble: 'canvas-hop-bubble',
    stepStatus: 'lesson-step-status',
    step: 'lesson-step',
    arpSend: 'demo-primary-action',
    arpSendAgain: 'arp-send-again',
    arpPredict: 'arp-predict',
    arpPredictYes: 'arp-predict-yes',
    arpPredictNo: 'arp-predict-no',
    arpPredictResult: 'arp-predict-result',
    arpChange: 'arp-change',
    stepAction: 'demo-step-action',
    challenges: 'challenges-count',
    icmpOwnDst: (ip: string) => `icmp-own-dst-${ip}`,
    icmpOwnTtl: (ttl: number) => `icmp-own-ttl-${ttl}`,
    icmpOwnSend: 'icmp-own-send',
    icmpOwnSending: 'icmp-own-sending',
    icmpOwnResult: 'icmp-own-result',
    ttlUp: 'ttl-ping-up',
    ttlSend: 'ttl-ping-send',
    ttlSending: 'ttl-ping-sending',
    ttlAnswer: 'ttl-ping-answer',
    ttlRoute: (nodeId: string) => `ttl-ping-route-${nodeId}`,
    hop: 'trace-hop',
    hopTtl: 'trace-hop-ttl',
    hopInspector: 'hop-inspector',
    natSendB: 'nat-send-client-b',
    natReply: (port: number) => `nat-send-reply-${port}`,
  },
} as const;

/**
 * The parts of the drawing surface an accessibility scan skips.
 *
 * These name the graph engine's own DOM — the one place a spec cannot avoid
 * doing so, because the excluded regions carry no test id of ours. Collected
 * here so that replacing the engine is one edit rather than twenty, and so it
 * is visible how much of the canvas the scans are not covering.
 *
 * The canvas root is deliberately NOT excluded: the viewport controls beside
 * the drawing must stay in the scan.
 */
export const CANVAS_A11Y_EXCLUSIONS: readonly string[] = [
  '.react-flow__renderer', // the transformed pane, which is role=application
  '.react-flow__attribution', // engine branding, out of scope
];
