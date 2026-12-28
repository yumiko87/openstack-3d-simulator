export interface ParsedOpenStackInventory {
  allVars: Record<string, string>;
  groups: Record<string, string[]>;
  children: Record<string, string[]>;
  hostInlineVars: Record<string, Record<string, string>>;
  hostToGroups: Record<string, string[]>;
}

const SECRET_KEY_PATTERN = /pass|secret|token|key/i;

function sanitizeValue(key: string, val: string): string {
  if (SECRET_KEY_PATTERN.test(key)) {
    return '***';
  }
  return val.replace(/^['"]|['"]$/g, '');
}

function stripInlineComment(line: string): string {
  let inSingle = false;
  let inDouble = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === "'" && !inDouble) inSingle = !inSingle;
    else if (ch === '"' && !inSingle) inDouble = !inDouble;
    else if (ch === '#' && !inSingle && !inDouble) {
      return line.slice(0, i);
    }
  }
  return line;
}

export function parseOpenStackInventory(raw: string): ParsedOpenStackInventory {
  const allVars: Record<string, string> = {};
  const groups: Record<string, string[]> = {};
  const children: Record<string, string[]> = {};
  const hostInlineVars: Record<string, Record<string, string>> = {};

  let currentSection = '';
  let sectionType: 'hosts' | 'children' | 'vars' = 'hosts';

  const lines = raw.split(/\r?\n/);
  for (const rawLine of lines) {
    const line = stripInlineComment(rawLine).trim();
    if (!line || line.startsWith(';')) continue;

    const sectionMatch = line.match(/^\[([^\]]+)\]$/);
    if (sectionMatch) {
      const header = sectionMatch[1].trim();
      if (header.endsWith(':children')) {
        currentSection = header.slice(0, -':children'.length);
        sectionType = 'children';
        if (!children[currentSection]) children[currentSection] = [];
      } else if (header.endsWith(':vars')) {
        currentSection = header.slice(0, -':vars'.length);
        sectionType = 'vars';
      } else {
        currentSection = header;
        sectionType = 'hosts';
        if (!groups[currentSection]) groups[currentSection] = [];
      }
      continue;
    }

    if (!currentSection) continue;

    if (sectionType === 'vars') {
      const eqIdx = line.indexOf('=');
      if (eqIdx > 0) {
        const key = line.slice(0, eqIdx).trim();
        const val = sanitizeValue(key, line.slice(eqIdx + 1).trim());
        if (currentSection === 'all') {
          allVars[key] = val;
        }
      }
      continue;
    }

    if (sectionType === 'children') {
      const childGroup = line.split(/\s+/)[0];
      if (childGroup && !children[currentSection].includes(childGroup)) {
        children[currentSection].push(childGroup);
      }
      continue;
    }

    // hosts section
    const tokens = line.split(/\s+/);
    const host = tokens[0];
    if (!host) continue;
    if (!groups[currentSection].includes(host)) {
      groups[currentSection].push(host);
    }
    if (tokens.length > 1) {
      if (!hostInlineVars[host]) hostInlineVars[host] = {};
      for (let i = 1; i < tokens.length; i++) {
        const eqIdx = tokens[i].indexOf('=');
        if (eqIdx > 0) {
          const k = tokens[i].slice(0, eqIdx).trim();
          const v = sanitizeValue(k, tokens[i].slice(eqIdx + 1).trim());
          hostInlineVars[host][k] = v;
        }
      }
    }
  }

  // Recursively expand group membership through :children
  const memo: Record<string, Set<string>> = {};
  const visiting = new Set<string>();

  function resolveHosts(groupName: string): Set<string> {
    if (memo[groupName]) return memo[groupName];
    if (visiting.has(groupName)) return new Set();
    visiting.add(groupName);

    const result = new Set<string>(groups[groupName] ?? []);
    for (const child of children[groupName] ?? []) {
      for (const h of resolveHosts(child)) {
        result.add(h);
      }
    }
    visiting.delete(groupName);
    memo[groupName] = result;
    return result;
  }

  const allGroupNames = new Set([...Object.keys(groups), ...Object.keys(children)]);
  const hostToGroups: Record<string, string[]> = {};

  for (const groupName of allGroupNames) {
    const hosts = resolveHosts(groupName);
    for (const host of hosts) {
      if (!hostToGroups[host]) hostToGroups[host] = [];
      if (!hostToGroups[host].includes(groupName)) {
        hostToGroups[host].push(groupName);
      }
    }
  }

  // Sort groups per host for deterministic output
  for (const host of Object.keys(hostToGroups)) {
    hostToGroups[host].sort();
  }

  return {
    allVars,
    groups,
    children,
    hostInlineVars,
    hostToGroups,
  };
}
