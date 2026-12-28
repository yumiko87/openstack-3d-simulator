import { useEffect, useRef } from 'react';
import {
  CheckCircle2,
  GitBranch,
  Pause,
  Play,
  RotateCcw,
  SkipBack,
  SkipForward,
  Video,
  VideoOff,
} from 'lucide-react';
import { PHASE_META, PLANE_META } from '../domain/types';
import { useFlowStore } from '../store/useFlowStore';

const QUICK_FLOW_IDS = [
  'create-volume-ceph',
  'create-attach-volume-hitachi',
  'live-migrate-vm',
  'reboot-vm',
  'retype-volume-ceph',
  'retype-volume-san',
  'boot-vm-ceph',
];

export function FlowChartPanel() {
  const flows = useFlowStore((s) => s.flows);
  const activeFlowId = useFlowStore((s) => s.activeFlowId);
  const currentStepIndex = useFlowStore((s) => s.currentStepIndex);
  const isPlaying = useFlowStore((s) => s.isPlaying);
  const isCompleted = useFlowStore((s) => s.isCompleted);
  const isFlowVisualActive = useFlowStore((s) => s.isFlowVisualActive);
  const speed = useFlowStore((s) => s.speed);
  const autoCamera = useFlowStore((s) => s.autoCamera);

  const selectFlow = useFlowStore((s) => s.selectFlow);
  const togglePlay = useFlowStore((s) => s.togglePlay);
  const nextStep = useFlowStore((s) => s.nextStep);
  const prevStep = useFlowStore((s) => s.prevStep);
  const jumpToStep = useFlowStore((s) => s.jumpToStep);
  const resetFlow = useFlowStore((s) => s.resetFlow);
  const setSpeed = useFlowStore((s) => s.setSpeed);
  const setAutoCamera = useFlowStore((s) => s.setAutoCamera);

  const activeFlow = flows.find((f) => f.id === activeFlowId) ?? flows[0];
  const activeStepRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (isFlowVisualActive && activeStepRef.current) {
      activeStepRef.current.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }, [currentStepIndex, activeFlowId, isFlowVisualActive]);

  return (
    <div className="flex flex-col h-full overflow-hidden">
      {/* Compact Flow Selector (clean — no flow count & no summary box below Play) */}
      <div className="p-3 border-b border-blue-400/15 space-y-2 shrink-0">
        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <label
              htmlFor="flow-select"
              className="text-[10px] uppercase tracking-wider text-slate-400 font-semibold"
            >
              Kịch bản mô phỏng
            </label>
            {isCompleted && (
              <span className="inline-flex items-center gap-1 text-[9.5px] font-semibold px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-400/40">
                <CheckCircle2 className="w-3 h-3" />
                Đã hoàn tất · Đã dừng
              </span>
            )}
          </div>

          <select
            id="flow-select"
            value={activeFlow.id}
            onChange={(e) => selectFlow(e.target.value, true)}
            className="w-full px-2.5 py-2 rounded-lg text-xs font-semibold bg-slate-950/90 border border-cyan-500/40 focus:border-cyan-400 focus:outline-none text-slate-100 cursor-pointer"
          >
            {flows.map((flow) => (
              <option key={flow.id} value={flow.id} className="bg-slate-950 text-slate-100">
                [{flow.tag}] {flow.title} ({flow.steps.length} bước)
              </option>
            ))}
          </select>

          {/* Quick-jump pill chips */}
          <div className="flex flex-wrap gap-1 pt-0.5">
            {QUICK_FLOW_IDS.map((id) => {
              const f = flows.find((x) => x.id === id);
              if (!f) return null;
              const selected = f.id === activeFlow.id;
              return (
                <button
                  key={f.id}
                  onClick={() => selectFlow(f.id, true)}
                  className={`px-2 py-0.5 rounded-full text-[9.5px] font-mono font-semibold border transition-all ${
                    selected
                      ? 'bg-slate-800 text-white shadow-sm'
                      : 'bg-slate-950/60 text-slate-400 border-slate-800 hover:text-slate-200 hover:border-slate-600'
                  }`}
                  style={
                    selected
                      ? {
                          borderColor: f.accentColor,
                          color: f.accentColor,
                          backgroundColor: `${f.accentColor}1a`,
                        }
                      : undefined
                  }
                >
                  {f.tag}
                </button>
              );
            })}
          </div>
        </div>

        {/* Playback toolbar */}
        <div className="flex items-center justify-between gap-1.5 bg-slate-950/75 border border-slate-800 rounded-lg px-2 py-1.5">
          <div className="flex items-center gap-1">
            <button
              onClick={togglePlay}
              className={`flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold transition-all ${
                isPlaying
                  ? 'bg-amber-500/20 text-amber-200 border border-amber-400/50 hover:bg-amber-500/30'
                  : isCompleted
                  ? 'bg-emerald-500/20 text-emerald-200 border border-emerald-400/50 hover:bg-emerald-500/30'
                  : 'bg-cyan-500/25 text-cyan-100 border border-cyan-400/60 hover:bg-cyan-500/35'
              }`}
            >
              {isPlaying ? (
                <Pause className="w-3.5 h-3.5" />
              ) : isCompleted ? (
                <RotateCcw className="w-3.5 h-3.5" />
              ) : (
                <Play className="w-3.5 h-3.5" />
              )}
              {isPlaying ? 'Tạm dừng' : isCompleted ? 'Chạy lại' : 'Chạy Flow'}
            </button>
            <button
              onClick={prevStep}
              disabled={currentStepIndex === 0}
              className="p-1.5 rounded-md text-slate-300 hover:bg-slate-800 disabled:opacity-35"
              title="Bước trước"
            >
              <SkipBack className="w-3.5 h-3.5" />
            </button>
            <button
              onClick={() => nextStep(false)}
              disabled={currentStepIndex >= activeFlow.steps.length - 1}
              className="p-1.5 rounded-md text-slate-300 hover:bg-slate-800 disabled:opacity-35"
              title="Bước tiếp"
            >
              <SkipForward className="w-3.5 h-3.5" />
            </button>
            <button
              onClick={resetFlow}
              className="p-1.5 rounded-md text-slate-400 hover:text-slate-100 hover:bg-slate-800"
              title="Đặt lại toàn cảnh"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="flex items-center gap-1">
            <div className="flex rounded-md border border-slate-800 overflow-hidden text-[10px] font-mono">
              {([0.5, 1, 2] as const).map((sp) => (
                <button
                  key={sp}
                  onClick={() => setSpeed(sp)}
                  className={`px-1.5 py-1 ${
                    speed === sp
                      ? 'bg-cyan-500/25 text-cyan-200 font-semibold'
                      : 'text-slate-400 hover:bg-slate-800'
                  }`}
                >
                  {sp}x
                </button>
              ))}
            </div>
            <button
              onClick={() => setAutoCamera(!autoCamera)}
              title={autoCamera ? 'Tắt Auto Camera theo bước' : 'Bật Auto Camera theo bước'}
              className={`p-1.5 rounded-md border transition-colors ${
                autoCamera
                  ? 'border-cyan-500/40 bg-cyan-500/15 text-cyan-300'
                  : 'border-slate-800 text-slate-500 hover:text-slate-300'
              }`}
            >
              {autoCamera ? <Video className="w-3.5 h-3.5" /> : <VideoOff className="w-3.5 h-3.5" />}
            </button>
          </div>
        </div>
      </div>

      {/* Full-Height Vertical Interactive Flowchart */}
      <div className="flex-1 overflow-y-auto custom-scroll px-3 py-3">
        <div className="flex flex-col items-stretch">
          {activeFlow.steps.map((step, idx) => {
            const isLast = idx === activeFlow.steps.length - 1;
            const isActive = isFlowVisualActive && idx === currentStepIndex;
            const isStepDone =
              isFlowVisualActive && (idx < currentStepIndex || (isCompleted && isLast));
            const meta = PLANE_META[step.plane];
            const phaseMeta = step.phase ? PHASE_META[step.phase] : null;

            return (
              <div key={step.id} className="flex flex-col items-stretch">
                <div
                  ref={isActive ? activeStepRef : null}
                  onClick={() => jumpToStep(idx)}
                  className={`cursor-pointer rounded-xl border p-2.5 transition-all relative ${
                    isActive && isCompleted
                      ? 'bg-emerald-950/40 border-emerald-400/80'
                      : isActive
                      ? 'bg-slate-800/95 border-cyan-400/90 flow-active-card'
                      : isStepDone
                      ? 'bg-slate-900/75 border-emerald-500/35 hover:border-emerald-400/60'
                      : 'bg-slate-950/60 border-slate-800/90 hover:border-slate-600'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-start gap-2 min-w-0">
                      <span
                        className={`w-5 h-5 rounded-full text-[10px] font-mono font-bold flex items-center justify-center shrink-0 mt-0.5 ${
                          isStepDone
                            ? 'bg-emerald-500/25 text-emerald-300 border border-emerald-400/50'
                            : isActive
                            ? 'bg-cyan-400 text-slate-950'
                            : 'bg-slate-800 text-slate-300 border border-slate-700'
                        }`}
                      >
                        {isStepDone ? <CheckCircle2 className="w-3.5 h-3.5" /> : idx + 1}
                      </span>
                      <div className="min-w-0">
                        <div className="text-[11.5px] font-semibold text-slate-100 leading-snug">
                          {step.title}
                        </div>
                        <div className="text-[10px] text-slate-400 mt-0.5 flex items-center gap-1.5 flex-wrap">
                          <span className="font-mono text-slate-300">{step.shortTitle}</span>
                          {phaseMeta && (
                            <span
                              className="text-[8.5px] px-1.5 py-[1px] rounded font-medium border"
                              style={{
                                color: phaseMeta.color,
                                borderColor: `${phaseMeta.color}45`,
                                backgroundColor: `${phaseMeta.color}15`,
                              }}
                            >
                              {phaseMeta.label}
                            </span>
                          )}
                          {step.isParallel && (
                            <span className="inline-flex items-center gap-0.5 text-[8.5px] px-1.5 py-[1px] rounded bg-fuchsia-500/20 text-fuchsia-200 border border-fuchsia-400/40">
                              <GitBranch className="w-2.5 h-2.5" />
                              Song song
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    <span
                      className="text-[9px] font-mono font-semibold px-1.5 py-0.5 rounded border whitespace-nowrap shrink-0"
                      style={{
                        color: meta.color,
                        borderColor: `${meta.color}55`,
                        backgroundColor: `${meta.color}18`,
                      }}
                    >
                      {step.protocol}
                    </span>
                  </div>
                </div>

                {/* Directional SVG Connector Arrow */}
                {idx < activeFlow.steps.length - 1 && (
                  <div className="flex justify-center py-0.5">
                    <svg width="24" height="18" viewBox="0 0 24 18" className="overflow-visible">
                      <line
                        x1="12"
                        y1="0"
                        x2="12"
                        y2="12"
                        stroke={isActive || isStepDone ? meta.color : '#334155'}
                        strokeWidth={isActive ? 2.4 : 1.6}
                        className={isActive && isPlaying ? 'flow-arrow-animated' : ''}
                      />
                      <polygon
                        points="7,10 17,10 12,17"
                        fill={isActive || isStepDone ? meta.color : '#334155'}
                      />
                    </svg>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
