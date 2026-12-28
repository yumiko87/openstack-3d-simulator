export interface ParsedContainer {
  name: string;
  image: string;
  status: string;
  running: boolean;
  healthy: boolean;
  unhealthy: boolean;
}

export interface ParsedHostRuntime {
  ip: string;
  hostname: string;
  containers: ParsedContainer[];
}

export interface ParsedRuntimeInfo {
  hosts: Record<string, ParsedHostRuntime>;
  cephPools: string[];
}

function stripRegistry(image: string): string {
  // Strip private registry host:port/ prefix so public sanitized JSON has clean image:tag
  const trimmed = image.trim();
  const slashIdx = trimmed.indexOf('/');
  if (slashIdx > 0) {
    const first = trimmed.slice(0, slashIdx);
    if (first.includes(':') || first.includes('.')) {
      return trimmed.slice(slashIdx + 1);
    }
  }
  return trimmed;
}

/**
 * Parses concatenated SSH outputs (`neId: <ip>` + `docker ps -a` + optional `ceph osd pool ls`)
 * into a structured, secret-free runtime inventory.
 */
export function parseRuntimeInfo(raw: string): ParsedRuntimeInfo {
  const lines = raw.split(/\r?\n/);
  const hosts: Record<string, ParsedHostRuntime> = {};
  const cephPoolsSet = new Set<string>();

  let currentIp: string | null = null;
  let mode: 'idle' | 'docker' | 'pools' = 'idle';

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;

    // Match `neId: <ip>` with optional leading `| `
    const neMatch = line.match(/^(?:\|\s*)?neId:\s*(\d{1,3}(?:\.\d{1,3}){3})\s*$/i);
    if (neMatch) {
      currentIp = neMatch[1];
      if (!hosts[currentIp]) {
        hosts[currentIp] = { ip: currentIp, hostname: '', containers: [] };
      }
      mode = 'idle';
      continue;
    }

    if (!currentIp) continue;

    // Detect shell prompt: root@<hostname>:~# <optional cmd>
    const promptMatch = line.match(/^root@([^:]+):[^\s#]*#\s*(.*)$/);
    if (promptMatch) {
      if (!hosts[currentIp].hostname) {
        hosts[currentIp].hostname = promptMatch[1].trim();
      }
      const cmd = promptMatch[2].trim();
      if (/^docker\s+ps\b/i.test(cmd)) {
        mode = 'docker';
      } else if (/^ceph\s+osd\s+pool\s+ls\b/i.test(cmd)) {
        mode = 'pools';
      } else {
        mode = 'idle';
      }
      continue;
    }

    if (mode === 'docker') {
      // Skip header line
      if (/^CONTAINER\s+ID\s+IMAGE\b/i.test(line)) continue;
      // Split by 2+ spaces to preserve STATUS text like "Up 2 weeks (healthy)"
      const cols = line.split(/\s{2,}/).map((c) => c.trim()).filter(Boolean);
      if (cols.length >= 5) {
        const image = stripRegistry(cols[1]);
        const name = cols[cols.length - 1];
        // Status is column 4 (index 4) when COMMAND and CREATED are present
        const status =
          cols.find((c, idx) => idx >= 3 && idx < cols.length - 1 && /^(Up|Exited|Created|Restarting|Paused|Dead)\b/i.test(c)) ??
          cols[4] ??
          '';
        // Guard against mis-parsed lines
        if (!name || name.includes(' ')) continue;
        const lowerStatus = status.toLowerCase();
        const running = lowerStatus.startsWith('up ');
        const unhealthy = lowerStatus.includes('(unhealthy)');
        const healthy = lowerStatus.includes('(healthy)') || (running && !unhealthy);

        hosts[currentIp].containers.push({
          name,
          image,
          status,
          running,
          healthy,
          unhealthy,
        });
      }
      continue;
    }

    if (mode === 'pools') {
      if (/^[a-zA-Z0-9._-]+$/.test(line)) {
        cephPoolsSet.add(line);
      }
    }
  }

  return {
    hosts,
    cephPools: Array.from(cephPoolsSet),
  };
}
