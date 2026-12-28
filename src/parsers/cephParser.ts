export interface ParsedCephInventory {
  mons: string[];
  osds: string[];
}

export function parseCephInventory(raw: string): ParsedCephInventory {
  const mons: string[] = [];
  const osds: string[] = [];
  let section = '';

  for (const rawLine of raw.split(/\r?\n/)) {
    const line = rawLine.split('#')[0].trim();
    if (!line) continue;

    const match = line.match(/^\[([^\]]+)\]$/);
    if (match) {
      section = match[1].trim();
      continue;
    }

    const host = line.split(/\s+/)[0];
    if (!host) continue;

    if (section === 'cephmon' && !mons.includes(host)) {
      mons.push(host);
    } else if (section === 'cephosd' && !osds.includes(host)) {
      osds.push(host);
    }
  }

  return { mons, osds };
}
