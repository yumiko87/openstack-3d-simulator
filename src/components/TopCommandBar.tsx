import { useMemo, useState } from 'react';
import {
  Box,
  Camera,
  Cloud,
  Filter,
  Layers,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import { CAMERA_PRESETS } from '../domain/layoutEngine';
import {
  PLANE_META,
  type CameraPresetKey,
  type ClusterScopeFilter,
  type NetworkPlane,
} from '../domain/types';
import { useTopologyStore } from '../store/useTopologyStore';

const PLANE_KEYS: NetworkPlane[] = [
  'external',
  'management',
  'messaging-db',
  'ceph',
  'san-mgmt',
  'san-fc',
  'san-hba',
  'monitoring',
];

const PRESET_ORDER: CameraPresetKey[] = [
  'overview',
  'sample-2',
  'control-cluster',
  'hybrid-nodes',
  'ceph-stack',
  'hitachi-san',
];

const SCOPE_QUICK: { key: ClusterScopeFilter; label: string }[] = [
  { key: 'all', label: 'Toàn cụm (15 HA)' },
  { key: 'sample-2', label: 'Mẫu 2 cụm (VTCC + SAN01)' },
  { key: 'ceph-all', label: '3 Cụm Ceph' },
  { key: 'san-vtt', label: '5 SAN VTT' },
  { key: 'san-vtn', label: '7 SAN VTN' },
];

export function TopCommandBar() {
  const graph = useTopologyStore((s) => s.graph);
  const viewMode = useTopologyStore((s) => s.viewMode);
  const setViewMode = useTopologyStore((s) => s.setViewMode);
  const clusterScope = useTopologyStore((s) => s.clusterScope);
  const setClusterScope = useTopologyStore((s) => s.setClusterScope);
  const searchQuery = useTopologyStore((s) => s.searchQuery);
  const setSearchQuery = useTopologyStore((s) => s.setSearchQuery);
  const visiblePlanes = useTopologyStore((s) => s.visiblePlanes);
  const togglePlane = useTopologyStore((s) => s.togglePlane);
  const focusCameraPreset = useTopologyStore((s) => s.focusCameraPreset);
  const focusNode = useTopologyStore((s) => s.focusNode);

  const [searchFocused, setSearchFocused] = useState(false);

  const searchResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return [];
    return graph.nodes
      .filter(
        (n) =>
          n.ip.toLowerCase().includes(q) ||
          n.label.toLowerCase().includes(q) ||
          (n.clusterTag ?? '').toLowerCase().includes(q) ||
          n.roleBadges.some((b) => b.toLowerCase().includes(q)) ||
          n.services.some((sv) => sv.name.toLowerCase().includes(q))
      )
      .slice(0, 10);
  }, [graph.nodes, searchQuery]);

  return (
    <header className="glass-panel relative z-30 border-b border-blue-400/15 px-3 py-2 flex flex-col gap-1.5 shrink-0">
      {/* Row 1: Brand + Search + ViewMode */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-cyan-500/30 to-blue-600/30 border border-cyan-400/40 flex items-center justify-center shadow-inner">
            <Cloud className="w-4 h-4 text-cyan-300" />
          </div>
          <div className="leading-tight">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="text-sm font-bold tracking-tight text-slate-100">
                OpenStack {graph.globals.openstackRelease.toUpperCase()} 3D
              </span>
              <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-cyan-500/15 text-cyan-300 border border-cyan-400/30">
                {graph.stats.totalNodes} nodes
              </span>
              <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-400/30">
                {graph.stats.haClusterCount} HA clusters
              </span>
              <span className="hidden md:inline-flex items-center gap-1 text-[10px] font-mono px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-300 border border-amber-400/30">
                <Sparkles className="w-2.5 h-2.5" />
                {graph.stats.hybridCount} Cinder · {graph.stats.sanArrayCount} SAN
              </span>
            </div>
            <p className="text-[10px] text-slate-400 font-mono">
              Kolla ({graph.globals.kollaBaseDistro}/{graph.globals.kollaInstallType}) · Ceph RBD + 2 Brocade (.46/.49) + {graph.stats.sanArrayCount} Hitachi E590H
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-1 justify-end max-w-2xl">
          {/* Search box */}
          <div className="relative flex-1 max-w-xs">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              onFocus={() => setSearchFocused(true)}
              onBlur={() => setTimeout(() => setSearchFocused(false), 180)}
              placeholder="Tìm IP, SAN01..20, 114.40, 112.173..."
              className="w-full pl-8 pr-7 py-1.5 rounded-lg text-xs bg-slate-950/75 border border-slate-700/70 focus:border-cyan-400/70 focus:outline-none text-slate-100 placeholder:text-slate-500 font-mono"
            />
            {searchQuery && (
              <button
                onClick={() => setSearchQuery('')}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-200"
                title="Xóa tìm kiếm"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}

            {searchFocused && searchResults.length > 0 && (
              <div className="absolute left-0 right-0 top-full mt-1 rounded-lg border border-cyan-500/30 bg-[#080f24]/95 backdrop-blur-xl shadow-2xl overflow-hidden z-50 max-h-80 overflow-y-auto custom-scroll">
                {searchResults.map((node) => (
                  <button
                    key={node.id}
                    onMouseDown={(e) => {
                      e.preventDefault();
                      focusNode(node.id);
                      setSearchFocused(false);
                    }}
                    className="w-full px-3 py-2 text-left hover:bg-cyan-500/15 flex items-center justify-between gap-2 border-b border-slate-800/70 last:border-b-0"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span
                          className="w-2 h-2 rounded-full shrink-0"
                          style={{ backgroundColor: node.color }}
                        />
                        <span className="text-xs font-mono font-semibold text-slate-100 truncate">
                          {node.ip}
                        </span>
                        {node.isHybrid && (
                          <span className="text-[9px] px-1 rounded bg-amber-500/20 text-amber-300 border border-amber-400/30">
                            Hybrid
                          </span>
                        )}
                      </div>
                      <div className="text-[10px] text-slate-400 truncate pl-3.5">
                        {node.label}
                      </div>
                    </div>
                    <span className="text-[9px] font-mono text-slate-500 uppercase shrink-0">
                      {node.zone}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Grouped / Full Switch */}
          <div className="flex items-center rounded-lg bg-slate-950/80 border border-slate-700/70 p-0.5 shrink-0">
            <button
              onClick={() => setViewMode('grouped')}
              className={`flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors ${
                viewMode === 'grouped'
                  ? 'bg-cyan-500/25 text-cyan-200 border border-cyan-400/40'
                  : 'text-slate-400 hover:text-slate-200 border border-transparent'
              }`}
            >
              <Layers className="w-3 h-3" />
              Grouped
            </button>
            <button
              onClick={() => setViewMode('full')}
              className={`flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors ${
                viewMode === 'full'
                  ? 'bg-cyan-500/25 text-cyan-200 border border-cyan-400/40'
                  : 'text-slate-400 hover:text-slate-200 border border-transparent'
              }`}
            >
              <Box className="w-3 h-3" />
              Full {graph.stats.totalNodes}
            </button>
          </div>
        </div>
      </div>

      {/* Row 2: Cluster Scope Filter Bar + Individual HA Cluster Selector */}
      <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
        <div className="flex items-center gap-1 flex-wrap">
          <span className="text-[10px] text-slate-500 flex items-center gap-1 mr-1">
            <Filter className="w-3 h-3" /> Phạm vi:
          </span>
          {SCOPE_QUICK.map((s) => {
            const active = clusterScope === s.key;
            return (
              <button
                key={s.key}
                onClick={() => setClusterScope(s.key)}
                className={`px-2 py-0.5 rounded-md text-[10.5px] font-medium border transition-colors ${
                  active
                    ? 'bg-cyan-500/20 text-cyan-100 border-cyan-400/60 shadow-sm'
                    : 'text-slate-300 bg-slate-900/70 hover:bg-slate-800 border-slate-700/60'
                }`}
              >
                {s.label}
              </button>
            );
          })}

          <select
            value={
              graph.haClusters.some((c) => c.name === clusterScope) ? clusterScope : ''
            }
            onChange={(e) => {
              if (e.target.value) setClusterScope(e.target.value);
            }}
            className="px-2 py-0.5 rounded-md text-[10.5px] font-mono bg-slate-950/85 border border-slate-700/70 text-slate-200 focus:border-cyan-400 focus:outline-none cursor-pointer"
          >
            <option value="">Chọn riêng 1 cụm HA...</option>
            {graph.haClusters.map((c) => (
              <option key={c.name} value={c.name} className="bg-slate-950">
                {c.shortName} · Cinder {c.cinderIp} ({c.nodeCount}n)
              </option>
            ))}
          </select>
        </div>

        {/* Camera Presets */}
        <div className="flex items-center gap-1 flex-wrap">
          <span className="text-[10px] text-slate-500 flex items-center gap-1 mr-1">
            <Camera className="w-3 h-3" /> Cam:
          </span>
          {PRESET_ORDER.map((key) => (
            <button
              key={key}
              onClick={() => focusCameraPreset(key)}
              className="px-2 py-0.5 rounded-md text-[10px] font-medium text-slate-300 bg-slate-900/75 hover:bg-blue-500/20 hover:text-cyan-200 border border-slate-700/60 hover:border-cyan-400/40 transition-colors"
            >
              {CAMERA_PRESETS[key].label}
            </button>
          ))}
        </div>
      </div>

      {/* Row 3: Network Plane Toggles */}
      <div className="flex items-center gap-1 flex-wrap">
        <span className="text-[10px] text-slate-500 mr-1">Kết nối:</span>
        {PLANE_KEYS.map((plane) => {
          const meta = PLANE_META[plane];
          const active = visiblePlanes[plane];
          return (
            <button
              key={plane}
              onClick={() => togglePlane(plane)}
              title={meta.description}
              className={`flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[9.5px] font-medium border transition-all ${
                active
                  ? 'bg-slate-900/90 text-slate-100 border-slate-600/80'
                  : 'bg-slate-950/50 text-slate-500 border-slate-800/70 opacity-60 hover:opacity-90'
              }`}
            >
              <span
                className="w-2 h-2 rounded-full"
                style={{
                  backgroundColor: active ? meta.color : '#334155',
                  boxShadow: active ? `0 0 6px ${meta.color}` : 'none',
                }}
              />
              {meta.shortLabel}
            </button>
          );
        })}
      </div>
    </header>
  );
}
