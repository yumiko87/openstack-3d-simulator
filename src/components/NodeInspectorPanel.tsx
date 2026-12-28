import { useMemo } from 'react';
import {
  ArrowRightLeft,
  CheckCircle2,
  Cpu,
  Minimize2,
  Network,
  Server,
  Sparkles,
  XCircle,
} from 'lucide-react';
import { PLANE_META } from '../domain/types';
import { useTopologyStore } from '../store/useTopologyStore';

export function NodeInspectorPanel() {
  const graph = useTopologyStore((s) => s.graph);
  const selectedNodeId = useTopologyStore((s) => s.selectedNodeId);
  const focusNode = useTopologyStore((s) => s.focusNode);
  const viewMode = useTopologyStore((s) => s.viewMode);
  const expandedGroups = useTopologyStore((s) => s.expandedGroups);
  const collapseGroup = useTopologyStore((s) => s.collapseGroup);

  const node = selectedNodeId ? graph.nodeMap[selectedNodeId] : undefined;

  const neighbors = useMemo(() => {
    if (!node) return [];
    const seen = new Set<string>();
    const list: { id: string; label: string; ip: string; plane: keyof typeof PLANE_META; protocol?: string }[] = [];

    for (const e of graph.edges) {
      let otherId: string | null = null;
      if (e.from === node.id) otherId = e.to;
      else if (e.to === node.id) otherId = e.from;
      if (!otherId || seen.has(`${otherId}|${e.plane}`)) continue;
      seen.add(`${otherId}|${e.plane}`);

      const otherNode = graph.nodeMap[otherId];
      const otherGroup = graph.groupMap[otherId];
      if (otherNode) {
        list.push({
          id: otherNode.id,
          label: otherNode.shortLabel,
          ip: otherNode.ip,
          plane: e.plane,
          protocol: e.protocol,
        });
      } else if (otherGroup) {
        list.push({
          id: otherGroup.memberIds[0] ?? otherGroup.id,
          label: otherGroup.label,
          ip: otherGroup.ipRange,
          plane: e.plane,
          protocol: e.protocol,
        });
      }
    }
    return list.slice(0, 18);
  }, [graph, node]);

  if (!node) {
    return (
      <div className="flex flex-col items-center justify-center h-full text-center px-6 text-slate-400">
        <div className="w-12 h-12 rounded-full bg-slate-900 border border-slate-700/70 flex items-center justify-center mb-3">
          <Server className="w-5 h-5 text-cyan-400/70" />
        </div>
        <h3 className="text-sm font-semibold text-slate-200 mb-1">Chưa chọn node nào</h3>
        <p className="text-xs text-slate-400 leading-relaxed mb-4">
          Click vào bất kỳ bong bóng 3D nào bên trái (hoặc tìm IP trên thanh công cụ) để xem danh sách dịch vụ, interface mạng, trạng thái cấu hình và các kết nối.
        </p>
        <div className="flex flex-col gap-1.5 w-full max-w-xs">
          <span className="text-[10px] uppercase tracking-wider text-slate-500 font-semibold">
            Gợi ý node đặc biệt
          </span>
          {['node-10.211.114.40', 'node-10.211.113.229', 'node-10.211.112.173', 'san-array-SAN01', 'san-director-01'].map((id) => {
            const n = graph.nodeMap[id];
            if (!n) return null;
            return (
              <button
                key={id}
                onClick={() => focusNode(id)}
                className="flex items-center justify-between px-3 py-2 rounded-lg border border-amber-400/35 bg-amber-500/10 hover:bg-amber-500/20 text-left transition-colors"
              >
                <span className="text-xs font-mono font-semibold text-amber-200">{n.ip}</span>
                <span className="text-[10px] text-amber-100/80">{n.roleBadges.slice(0, 2).join(' + ')}</span>
              </button>
            );
          })}
        </div>
      </div>
    );
  }

  const activeServices = node.services.filter((s) => s.enabled);
  const disabledServices = node.services.filter((s) => !s.enabled);

  return (
    <div className="h-full overflow-y-auto custom-scroll p-3 space-y-3">
      {/* Header card */}
      <div className="glass-card rounded-xl p-3 space-y-2">
        <div className="flex items-start justify-between gap-2">
          <div>
            <div className="flex items-center gap-2">
              <span
                className="w-3 h-3 rounded-full shrink-0"
                style={{
                  backgroundColor: node.color,
                  boxShadow: `0 0 10px ${node.color}`,
                }}
              />
              <h3 className="text-sm font-bold font-mono text-slate-100">{node.ip}</h3>
            </div>
            <p className="text-[11px] text-slate-400 mt-0.5">{node.label}</p>
          </div>
          <span className="text-[9.5px] font-mono uppercase px-2 py-0.5 rounded-full border border-slate-600/80 bg-slate-900 text-slate-300">
            {node.zone}
          </span>
        </div>

        <div className="flex flex-wrap gap-1">
          {node.roleBadges.map((badge) => (
            <span
              key={badge}
              className="text-[10px] font-medium px-2 py-0.5 rounded-md border"
              style={{
                color: '#f1f5f9',
                borderColor: `${node.color}66`,
                backgroundColor: `${node.color}20`,
              }}
            >
              {badge}
            </span>
          ))}
        </div>

        {node.isHybrid && node.hybridDescription && (
          <div className="rounded-lg border border-amber-400/50 bg-amber-500/12 p-2 flex items-start gap-2">
            <Sparkles className="w-3.5 h-3.5 text-amber-300 shrink-0 mt-0.5" />
            <p className="text-[11px] text-amber-100/95 leading-relaxed">
              {node.hybridDescription}
            </p>
          </div>
        )}

        {node.groupId && viewMode === 'grouped' && expandedGroups[node.groupId] && (
          <button
            onClick={() => collapseGroup(node.groupId!)}
            className="w-full flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold bg-amber-500/15 hover:bg-amber-500/25 text-amber-200 border border-amber-400/45 transition-colors"
          >
            <Minimize2 className="w-3.5 h-3.5" />
            Thu gọn cụm {graph.groupMap[node.groupId]?.shortLabel ?? node.groupId}
          </button>
        )}
      </div>

      {/* Specs */}
      {node.specs.length > 0 && (
        <div className="glass-card rounded-xl p-3 space-y-2">
          <div className="flex items-center gap-1.5 text-[10.5px] font-semibold uppercase tracking-wider text-slate-400">
            <Cpu className="w-3.5 h-3.5 text-cyan-400" /> Thông số & Vai trò
          </div>
          <div className="space-y-1.5">
            {node.specs.map((spec) => (
              <div
                key={spec.label}
                className="flex items-start justify-between gap-3 text-[11px] border-b border-slate-800/70 pb-1 last:border-b-0 last:pb-0"
              >
                <span className="text-slate-400 shrink-0">{spec.label}</span>
                <span className="text-slate-100 font-mono text-right break-all">
                  {spec.value}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Interfaces */}
      <div className="glass-card rounded-xl p-3 space-y-2">
        <div className="flex items-center gap-1.5 text-[10.5px] font-semibold uppercase tracking-wider text-slate-400">
          <Network className="w-3.5 h-3.5 text-purple-400" /> Interfaces / Ports
        </div>
        <div className="flex flex-wrap gap-1.5">
          {node.interfaces.map((iface) => (
            <span
              key={iface}
              className="text-[10.5px] font-mono px-2 py-0.5 rounded bg-slate-950/90 border border-slate-700/70 text-cyan-200"
            >
              {iface}
            </span>
          ))}
        </div>
      </div>

      {/* Services */}
      <div className="glass-card rounded-xl p-3 space-y-2">
        <div className="text-[10.5px] font-semibold uppercase tracking-wider text-slate-400">
          Dịch vụ đang bật ({activeServices.length})
        </div>
        <div className="space-y-1">
          {activeServices.map((svc) => (
            <div
              key={svc.name}
              className="flex items-center justify-between gap-2 text-[11px] px-2 py-1 rounded-md bg-emerald-500/10 border border-emerald-500/25"
            >
              <span className="flex items-center gap-1.5 text-emerald-100">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                {svc.name}
              </span>
              <span className="text-[9.5px] font-mono text-emerald-300/75">{svc.group}</span>
            </div>
          ))}
        </div>

        {disabledServices.length > 0 && (
          <div className="pt-2 space-y-1">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
              Đang tắt trong globals.txt ({disabledServices.length})
            </div>
            {disabledServices.map((svc) => (
              <div
                key={svc.name}
                title={svc.reason}
                className="flex items-center justify-between gap-2 text-[11px] px-2 py-1 rounded-md bg-slate-900/70 border border-slate-800 text-slate-500"
              >
                <span className="flex items-center gap-1.5">
                  <XCircle className="w-3.5 h-3.5 text-slate-600 shrink-0" />
                  {svc.name}
                </span>
                <span className="text-[9.5px] font-mono">disabled</span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Neighbors */}
      {neighbors.length > 0 && (
        <div className="glass-card rounded-xl p-3 space-y-2">
          <div className="flex items-center gap-1.5 text-[10.5px] font-semibold uppercase tracking-wider text-slate-400">
            <ArrowRightLeft className="w-3.5 h-3.5 text-amber-400" /> Kết nối liên quan ({neighbors.length})
          </div>
          <div className="space-y-1">
            {neighbors.map((nb) => {
              const meta = PLANE_META[nb.plane];
              return (
                <button
                  key={`${nb.id}-${nb.plane}`}
                  onClick={() => focusNode(nb.id)}
                  className="w-full flex items-center justify-between gap-2 px-2 py-1.5 rounded-lg bg-slate-950/70 hover:bg-slate-800/80 border border-slate-800 hover:border-cyan-400/40 text-left transition-colors"
                >
                  <div className="min-w-0">
                    <div className="text-[11px] font-mono font-semibold text-slate-200 truncate">
                      {nb.ip}
                    </div>
                    <div className="text-[9.5px] text-slate-400 truncate">
                      {nb.protocol ?? meta.shortLabel}
                    </div>
                  </div>
                  <span
                    className="w-2.5 h-2.5 rounded-full shrink-0"
                    style={{ backgroundColor: meta.color }}
                    title={meta.label}
                  />
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Raw Ansible Inventory Groups */}
      {node.inventoryGroups.length > 0 && (
        <div className="glass-card rounded-xl p-3 space-y-1.5">
          <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
            Ansible Groups ({node.inventoryGroups.length})
          </div>
          <div className="flex flex-wrap gap-1 max-h-28 overflow-y-auto custom-scroll">
            {node.inventoryGroups.map((g) => (
              <span
                key={g}
                className="text-[9.5px] font-mono px-1.5 py-0.5 rounded bg-slate-950 border border-slate-800 text-slate-400"
              >
                {g}
              </span>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
