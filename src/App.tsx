import { useEffect, useRef, useState } from 'react';
import {
  Activity,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Cpu,
  Minimize2,
  Play,
  Terminal,
  X,
} from 'lucide-react';
import { TopCommandBar } from './components/TopCommandBar';
import { FlowChartPanel } from './components/FlowChartPanel';
import { NodeInspectorPanel } from './components/NodeInspectorPanel';
import { LegendOverlay } from './components/LegendOverlay';
import { PHASE_META, PLANE_META } from './domain/types';
import { TopologyCanvas } from './scene/TopologyCanvas';
import { useTopologyStore } from './store/useTopologyStore';
import { useFlowStore } from './store/useFlowStore';

export function App() {
  const activeRightTab = useTopologyStore((s) => s.activeRightTab);
  const setActiveRightTab = useTopologyStore((s) => s.setActiveRightTab);
  const selectedNodeId = useTopologyStore((s) => s.selectedNodeId);
  const viewMode = useTopologyStore((s) => s.viewMode);
  const expandedGroups = useTopologyStore((s) => s.expandedGroups);
  const collapseAllGroups = useTopologyStore((s) => s.collapseAllGroups);
  const setLeftHudInsetPx = useTopologyStore((s) => s.setLeftHudInsetPx);

  const expandedCount = Object.values(expandedGroups).filter(Boolean).length;

  const isFlowVisualActive = useFlowStore((s) => s.isFlowVisualActive);
  const isCompleted = useFlowStore((s) => s.isCompleted);
  const activeFlowId = useFlowStore((s) => s.activeFlowId);
  const flows = useFlowStore((s) => s.flows);
  const currentStepIndex = useFlowStore((s) => s.currentStepIndex);
  const clearFlowHighlight = useFlowStore((s) => s.clearFlowHighlight);
  const selectFlow = useFlowStore((s) => s.selectFlow);

  const [showTechDetail, setShowTechDetail] = useState(true);
  const leftHudCardRef = useRef<HTMLDivElement | null>(null);

  const activeFlow = flows.find((f) => f.id === activeFlowId) ?? flows[0];
  const currentStep = activeFlow.steps[currentStepIndex];

  // Report left annotation HUD width to CameraRig so Auto-Camera centers the model
  // strictly between the left annotation card and the right Flowchart panel
  useEffect(() => {
    if (!isFlowVisualActive || !currentStep || !leftHudCardRef.current) {
      setLeftHudInsetPx(0);
      return;
    }
    const el = leftHudCardRef.current;
    const report = () => {
      setLeftHudInsetPx(Math.round(el.offsetWidth + 20)); // 12px left margin + 8px breathing gap
    };
    report();
    const ro = new ResizeObserver(report);
    ro.observe(el);
    return () => {
      ro.disconnect();
    };
  }, [isFlowVisualActive, currentStep, setLeftHudInsetPx]);

  return (
    <div className="w-screen h-screen flex flex-col overflow-hidden bg-[#050814]">
      <TopCommandBar />

      <div className="flex-1 flex min-h-0 overflow-hidden">
        {/* Left: 3D Bubble Topology Canvas */}
        <main className="flex-1 relative min-w-0 h-full overflow-hidden">
          <TopologyCanvas />

          {/* Top-left floating live flow annotation HUD */}
          <div className="absolute top-3 left-3 z-20 flex flex-col gap-2 w-[min(395px,36%)] min-w-[290px] pointer-events-auto">
            {isFlowVisualActive && currentStep ? (
              <div
                ref={leftHudCardRef}
                className={`glass-panel rounded-xl px-3.5 py-2.5 border shadow-2xl space-y-2 ${
                  isCompleted ? 'border-emerald-400/50' : 'border-cyan-400/45'
                }`}
              >
                {/* Header: Flow Name + Step Indicator + Close */}
                <div className="flex items-start justify-between gap-2.5">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      {isCompleted ? (
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                      ) : (
                        <span className="w-2 h-2 rounded-full bg-cyan-400 animate-ping shrink-0" />
                      )}
                      <span
                        className={`text-[10px] font-mono uppercase tracking-wider font-semibold ${
                          isCompleted ? 'text-emerald-300' : 'text-cyan-300'
                        }`}
                      >
                        {activeFlow.tag} ·{' '}
                        {isCompleted
                          ? 'Đã hoàn tất (đã dừng)'
                          : `Bước ${currentStepIndex + 1}/${activeFlow.steps.length}`}
                      </span>
                    </div>
                    <h2 className="text-[13px] font-bold text-slate-100 mt-0.5 leading-snug">
                      {activeFlow.title}
                    </h2>
                  </div>
                  <button
                    onClick={clearFlowHighlight}
                    className="p-1 rounded-md text-slate-400 hover:text-slate-100 hover:bg-slate-800/80 shrink-0"
                    title="Đóng chú thích Flow"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>

                {/* Flow process overview */}
                <p className="text-[11px] text-slate-300/95 leading-relaxed border-t border-slate-700/60 pt-2">
                  {activeFlow.summary}
                </p>

                {/* Active step explanation */}
                <div className="rounded-lg bg-slate-950/75 border border-slate-700/60 p-2.5 space-y-1.5">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <span className="text-[11px] font-semibold text-cyan-200 leading-snug">
                      {currentStep.title}
                    </span>
                    <div className="flex items-center gap-1 shrink-0">
                      {currentStep.phase && (
                        <span
                          className="text-[8.5px] font-semibold px-1.5 py-[1px] rounded border"
                          style={{
                            color: PHASE_META[currentStep.phase].color,
                            borderColor: `${PHASE_META[currentStep.phase].color}55`,
                            backgroundColor: `${PHASE_META[currentStep.phase].color}18`,
                          }}
                        >
                          {PHASE_META[currentStep.phase].label}
                        </span>
                      )}
                      <span
                        className="text-[9px] font-mono font-semibold px-1.5 py-[1px] rounded border"
                        style={{
                          color: PLANE_META[currentStep.plane].color,
                          borderColor: `${PLANE_META[currentStep.plane].color}55`,
                          backgroundColor: `${PLANE_META[currentStep.plane].color}18`,
                        }}
                      >
                        {currentStep.protocol}
                      </span>
                    </div>
                  </div>
                  <p className="text-[11px] text-slate-300 leading-relaxed">
                    {currentStep.description}
                  </p>

                  {/* Collapsible technical trace */}
                  <button
                    onClick={() => setShowTechDetail((v) => !v)}
                    className="flex items-center gap-1 text-[10px] font-mono text-slate-400 hover:text-cyan-300 transition-colors pt-0.5"
                  >
                    <Terminal className="w-3 h-3" />
                    Chi tiết API / Driver / CLI
                    {showTechDetail ? (
                      <ChevronUp className="w-3 h-3" />
                    ) : (
                      <ChevronDown className="w-3 h-3" />
                    )}
                  </button>
                  {showTechDetail && (
                    <pre className="text-[9.5px] font-mono text-cyan-100/90 bg-[#040712] border border-slate-800 rounded-md p-2 overflow-x-auto custom-scroll whitespace-pre-wrap leading-relaxed max-h-28">
                      {currentStep.detail}
                    </pre>
                  )}
                </div>

                {/* Official Vendor References */}
                {activeFlow.vendorRefs && activeFlow.vendorRefs.length > 0 && (
                  <div className="flex items-center gap-1 flex-wrap pt-0.5">
                    <span className="inline-flex items-center gap-1 text-[9.5px] text-slate-500 mr-0.5">
                      <BookOpen className="w-3 h-3" />
                      Tham chiếu:
                    </span>
                    {activeFlow.vendorRefs.map((ref) => (
                      <span
                        key={ref}
                        className="text-[9px] font-mono px-1.5 py-[1px] rounded bg-slate-900/90 text-slate-300 border border-slate-700/70"
                      >
                        {ref}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            ) : (
              <div className="glass-panel rounded-xl px-3 py-2 shadow-xl flex items-center justify-between gap-2.5 w-fit">
                <div className="text-[11px] text-slate-300">
                  Kéo để xoay 3D · Cuộn để zoom
                </div>
                <button
                  onClick={() => selectFlow('create-volume-ceph', true)}
                  className="flex items-center gap-1 px-2 py-1 rounded-md text-[10.5px] font-semibold bg-cyan-500/20 hover:bg-cyan-500/30 text-cyan-200 border border-cyan-400/40 shrink-0 transition-colors"
                >
                  <Play className="w-3 h-3" />
                  Thử luồng Ceph
                </button>
              </div>
            )}

            {viewMode === 'grouped' && expandedCount > 0 && (
              <button
                onClick={collapseAllGroups}
                className="self-start flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-[11px] font-semibold bg-amber-500/20 hover:bg-amber-500/30 text-amber-200 border border-amber-400/60 shadow-xl transition-colors"
              >
                <Minimize2 className="w-3.5 h-3.5" />
                Thu gọn cụm đang bung ({expandedCount})
              </button>
            )}
          </div>

          <LegendOverlay />
        </main>

        {/* Right: Interactive Flowchart & Node Detail Panel */}
        <aside className="w-[390px] xl:w-[430px] shrink-0 h-full glass-panel border-l border-blue-400/15 flex flex-col overflow-hidden z-20">
          {/* Panel Tab Header */}
          <div className="grid grid-cols-2 border-b border-blue-400/15 shrink-0">
            <button
              onClick={() => setActiveRightTab('flow')}
              className={`flex items-center justify-center gap-1.5 py-2.5 text-xs font-semibold border-b-2 transition-colors ${
                activeRightTab === 'flow'
                  ? 'border-cyan-400 text-cyan-200 bg-cyan-500/10'
                  : 'border-transparent text-slate-400 hover:text-slate-200 hover:bg-slate-900/50'
              }`}
            >
              <Activity className="w-3.5 h-3.5" />
              Flowchart mô phỏng
            </button>
            <button
              onClick={() => setActiveRightTab('inspector')}
              className={`flex items-center justify-center gap-1.5 py-2.5 text-xs font-semibold border-b-2 transition-colors ${
                activeRightTab === 'inspector'
                  ? 'border-cyan-400 text-cyan-200 bg-cyan-500/10'
                  : 'border-transparent text-slate-400 hover:text-slate-200 hover:bg-slate-900/50'
              }`}
            >
              <Cpu className="w-3.5 h-3.5" />
              Chi tiết Node
              {selectedNodeId && (
                <span className="w-1.5 h-1.5 rounded-full bg-cyan-400" />
              )}
            </button>
          </div>

          <div className="flex-1 min-h-0 overflow-hidden">
            {activeRightTab === 'flow' ? <FlowChartPanel /> : <NodeInspectorPanel />}
          </div>
        </aside>
      </div>

      {/* Standard web copyright footer */}
      <footer className="shrink-0 h-7 px-3.5 border-t border-blue-400/15 bg-[#050814]/95 text-[11px] text-slate-400 flex items-center justify-between gap-3 z-30">
        <div className="flex items-center gap-2 min-w-0 truncate">
          <span className="text-slate-300 font-medium truncate">
            OpenStack Yoga 3D Architecture Simulator
          </span>
          <span className="text-slate-600" aria-hidden="true">·</span>
          <a
            href="https://github.com/yumiko87/openstack-3d-simulator/blob/main/LICENSE"
            target="_blank"
            rel="noopener noreferrer"
            className="hover:text-cyan-300 transition-colors shrink-0"
          >
            MIT License
          </a>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <span>Copyright &copy; 2026</span>
          <a
            href="https://github.com/yumiko87"
            target="_blank"
            rel="noopener noreferrer"
            className="font-semibold text-cyan-300 hover:text-cyan-200 transition-colors"
          >
            yumiko87
          </a>
          <span className="text-slate-600" aria-hidden="true">·</span>
          <span className="hidden sm:inline text-slate-400">Open Source (MIT)</span>
        </div>
      </footer>
    </div>
  );
}

export default App;
