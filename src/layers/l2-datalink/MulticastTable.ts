export interface MulticastTableEntry {
  vlanId: number;
  multicastMac: string;
  ports: string[];
}

function entryKey(vlanId: number, multicastMac: string): string {
  return `${vlanId}:${multicastMac.toLowerCase()}`;
}

/** Who holds a port in a group when no host's Report put it there: a static entry. */
const STATIC = '';

export class MulticastTable {
  /** Per VLAN and group MAC, each member port and the MACs of the hosts that reported on it. */
  private readonly entries = new Map<string, Map<string, Set<string>>>();

  /** Adds a port to a group: for the host whose Report came in on it, else as a static entry. */
  addMembership(
    vlanId: number,
    multicastMac: string,
    portId: string,
    reporter: string = STATIC,
  ): void {
    const key = entryKey(vlanId, multicastMac);
    let ports = this.entries.get(key);
    if (!ports) {
      ports = new Map();
      this.entries.set(key, ports);
    }
    const reporters = ports.get(portId) ?? new Set();
    ports.set(portId, reporters.add(reporter));
  }

  /**
   * Takes a port out of a group. For one host's Leave (`reporter`), the port
   * stays while another host that reported the group is behind it, which is
   * what a querier's group-specific query finds out on a real network (RFC 2236 §3).
   */
  removeMembership(vlanId: number, multicastMac: string, portId: string, reporter?: string): void {
    const key = entryKey(vlanId, multicastMac);
    const ports = this.entries.get(key);
    const reporters = ports?.get(portId);
    if (!ports || !reporters) return;
    if (reporter !== undefined) reporters.delete(reporter);
    if (reporter === undefined || reporters.size === 0) ports.delete(portId);
    if (ports.size === 0) this.entries.delete(key);
  }

  getJoinedPorts(vlanId: number, multicastMac: string): Set<string> {
    return new Set(this.entries.get(entryKey(vlanId, multicastMac))?.keys());
  }

  hasLearnedGroup(vlanId: number, multicastMac: string): boolean {
    const key = entryKey(vlanId, multicastMac);
    return this.entries.has(key);
  }

  snapshot(): MulticastTableEntry[] {
    const rows: MulticastTableEntry[] = [];
    for (const [key, ports] of this.entries) {
      const sepIdx = key.indexOf(':');
      const vlanId = Number(key.slice(0, sepIdx));
      const multicastMac = key.slice(sepIdx + 1);
      rows.push({ vlanId, multicastMac, ports: [...ports.keys()].sort() });
    }
    rows.sort((a, b) => a.vlanId - b.vlanId || a.multicastMac.localeCompare(b.multicastMac));
    return rows;
  }

  /** A table of its own with the same entries, for a probe that must teach this one nothing. */
  copy(): MulticastTable {
    const table = new MulticastTable();
    for (const [key, ports] of this.entries) {
      table.entries.set(
        key,
        new Map([...ports].map(([portId, reporters]) => [portId, new Set(reporters)])),
      );
    }
    return table;
  }

  clear(): void {
    this.entries.clear();
  }
}
