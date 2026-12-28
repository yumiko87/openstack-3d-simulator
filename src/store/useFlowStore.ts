import { create } from 'zustand';
import { FLOW_DEFINITIONS } from '../domain/flowDefinitions';
import type { FlowDefinition, FlowStep } from '../domain/types';

// Mutable progress ref kept outside React state so 3D animations run smoothly at 60 FPS
export const flowAnimRef = {
  stepProgress: 0,
  elapsed: 0,
};

export interface FlowState {
  flows: FlowDefinition[];
  activeFlowId: string;
  currentStepIndex: number;
  isPlaying: boolean;
  isCompleted: boolean;
  isFlowVisualActive: boolean;
  speed: 0.5 | 1 | 2;
  autoCamera: boolean;

  getActiveFlow: () => FlowDefinition | undefined;
  getCurrentStep: () => FlowStep | undefined;

  selectFlow: (flowId: string, autoPlay?: boolean) => void;
  togglePlay: () => void;
  play: () => void;
  pause: () => void;
  nextStep: (wrap?: boolean) => void;
  prevStep: () => void;
  jumpToStep: (idx: number, autoPlay?: boolean) => void;
  resetFlow: () => void;
  clearFlowHighlight: () => void;
  setSpeed: (speed: 0.5 | 1 | 2) => void;
  setAutoCamera: (enabled: boolean) => void;
}

export const useFlowStore = create<FlowState>((set, get) => ({
  flows: FLOW_DEFINITIONS,
  activeFlowId: FLOW_DEFINITIONS[0].id,
  currentStepIndex: 0,
  isPlaying: false,
  isCompleted: false,
  isFlowVisualActive: false,
  speed: 1,
  autoCamera: true,

  getActiveFlow: () => {
    const id = get().activeFlowId;
    return get().flows.find((f) => f.id === id);
  },

  getCurrentStep: () => {
    const flow = get().getActiveFlow();
    if (!flow) return undefined;
    return flow.steps[get().currentStepIndex] ?? flow.steps[0];
  },

  selectFlow: (flowId, autoPlay = false) => {
    flowAnimRef.stepProgress = 0;
    flowAnimRef.elapsed = 0;
    set({
      activeFlowId: flowId,
      currentStepIndex: 0,
      isPlaying: autoPlay,
      isCompleted: false,
      isFlowVisualActive: autoPlay,
    });
  },

  togglePlay: () => {
    const { isPlaying, isCompleted, isFlowVisualActive, getActiveFlow, currentStepIndex } = get();
    if (!isPlaying) {
      const flow = getActiveFlow();
      const atEnd =
        isCompleted ||
        (flow && currentStepIndex >= flow.steps.length - 1 && flowAnimRef.stepProgress >= 0.99);
      if (atEnd) {
        flowAnimRef.stepProgress = 0;
        flowAnimRef.elapsed = 0;
        set({
          currentStepIndex: 0,
          isPlaying: true,
          isCompleted: false,
          isFlowVisualActive: true,
        });
      } else {
        set({ isPlaying: true, isCompleted: false, isFlowVisualActive: true });
      }
    } else {
      set({ isPlaying: false, isFlowVisualActive });
    }
  },

  play: () => {
    const { isCompleted, getActiveFlow, currentStepIndex } = get();
    const flow = getActiveFlow();
    const atEnd =
      isCompleted ||
      (flow && currentStepIndex >= flow.steps.length - 1 && flowAnimRef.stepProgress >= 0.99);
    if (atEnd) {
      flowAnimRef.stepProgress = 0;
      flowAnimRef.elapsed = 0;
      set({ currentStepIndex: 0, isPlaying: true, isCompleted: false, isFlowVisualActive: true });
    } else {
      set({ isPlaying: true, isCompleted: false, isFlowVisualActive: true });
    }
  },

  pause: () => set({ isPlaying: false }),

  nextStep: (wrap = false) => {
    const flow = get().getActiveFlow();
    if (!flow) return;
    const nextIdx = get().currentStepIndex + 1;
    if (nextIdx >= flow.steps.length) {
      if (wrap) {
        flowAnimRef.stepProgress = 0;
        set({ currentStepIndex: 0, isCompleted: false, isFlowVisualActive: true });
      } else {
        // Stop cleanly at the final step (no auto-loop)
        flowAnimRef.stepProgress = 1;
        set({
          isPlaying: false,
          isCompleted: true,
          currentStepIndex: flow.steps.length - 1,
          isFlowVisualActive: true,
        });
      }
    } else {
      flowAnimRef.stepProgress = 0;
      set({ currentStepIndex: nextIdx, isCompleted: false, isFlowVisualActive: true });
    }
  },

  prevStep: () => {
    flowAnimRef.stepProgress = 0;
    set((state) => ({
      currentStepIndex: Math.max(0, state.currentStepIndex - 1),
      isCompleted: false,
      isFlowVisualActive: true,
    }));
  },

  jumpToStep: (idx, autoPlay) => {
    const flow = get().getActiveFlow();
    if (!flow) return;
    const clamped = Math.max(0, Math.min(flow.steps.length - 1, idx));
    flowAnimRef.stepProgress = 0;
    set((state) => ({
      currentStepIndex: clamped,
      isCompleted: false,
      isFlowVisualActive: true,
      isPlaying: autoPlay !== undefined ? autoPlay : state.isPlaying,
    }));
  },

  resetFlow: () => {
    flowAnimRef.stepProgress = 0;
    flowAnimRef.elapsed = 0;
    set({
      currentStepIndex: 0,
      isPlaying: false,
      isCompleted: false,
      isFlowVisualActive: false,
    });
  },

  clearFlowHighlight: () => {
    flowAnimRef.stepProgress = 0;
    flowAnimRef.elapsed = 0;
    set({ isPlaying: false, isCompleted: false, isFlowVisualActive: false });
  },

  setSpeed: (speed) => set({ speed }),

  setAutoCamera: (enabled) => set({ autoCamera: enabled }),
}));
