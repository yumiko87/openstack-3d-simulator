import { create } from 'zustand';
import { buildDefaultTopology } from '../data/defaultGraph';
import { CAMERA_PRESETS } from '../domain/layoutEngine';
import type {
  CameraPresetKey,
  ClusterScopeFilter,
  NetworkPlane,
  TopologyGraph,
} from '../domain/types';

export interface CameraTargetState {
  position: [number, number, number];
  target: [number, number, number];
  nonce: number;
}

export interface TopologyState {
  graph: TopologyGraph;
  viewMode: 'grouped' | 'full';
  clusterScope: ClusterScopeFilter;
  expandedGroups: Record<string, boolean>;
  selectedNodeId: string | null;
  hoveredNodeId: string | null;
  searchQuery: string;
  visiblePlanes: Record<NetworkPlane, boolean>;
  cameraTarget: CameraTargetState | null;
  leftHudInsetPx: number;
  activeRightTab: 'flow' | 'inspector';

  setViewMode: (mode: 'grouped' | 'full') => void;
  setClusterScope: (scope: ClusterScopeFilter) => void;
  setLeftHudInsetPx: (px: number) => void;
  toggleGroupExpanded: (groupId: string) => void;
  collapseGroup: (groupId: string) => void;
  collapseAllGroups: () => void;
  selectNode: (nodeId: string | null, switchTab?: boolean) => void;
  setHoveredNode: (nodeId: string | null) => void;
  setSearchQuery: (q: string) => void;
  togglePlane: (plane: NetworkPlane) => void;
  setActiveRightTab: (tab: 'flow' | 'inspector') => void;
  focusCameraPreset: (key: CameraPresetKey) => void;
  focusCameraCustom: (position: [number, number, number], target: [number, number, number]) => void;
  focusNode: (nodeId: string) => void;
}

const initialGraph = buildDefaultTopology();

export const useTopologyStore = create<TopologyState>((set, get) => ({
  graph: initialGraph,
  viewMode: 'grouped',
  clusterScope: 'all',
  expandedGroups: {},
  selectedNodeId: null,
  hoveredNodeId: null,
  searchQuery: '',
  visiblePlanes: {
    external: true,
    management: true,
    'messaging-db': true,
    ceph: true,
    'san-mgmt': true,
    'san-fc': true,
    'san-hba': true,
    monitoring: false,
  },
  cameraTarget: null,
  leftHudInsetPx: 0,
  activeRightTab: 'flow',

  setLeftHudInsetPx: (px) =>
    set((state) => (state.leftHudInsetPx === px ? state : { leftHudInsetPx: px })),

  setViewMode: (mode) =>
    set({
      viewMode: mode,
      expandedGroups: {},
    }),

  setClusterScope: (scope) => {
    const { graph } = get();
    let camPos: [number, number, number] = CAMERA_PRESETS.overview.position;
    let camTarget: [number, number, number] = CAMERA_PRESETS.overview.target;

    if (scope === 'sample-2') {
      camPos = CAMERA_PRESETS['sample-2'].position;
      camTarget = CAMERA_PRESETS['sample-2'].target;
    } else if (scope === 'ceph-all') {
      camPos = CAMERA_PRESETS['ceph-stack'].position;
      camTarget = CAMERA_PRESETS['ceph-stack'].target;
    } else if (scope === 'san-vtt' || scope === 'san-vtn') {
      camPos = CAMERA_PRESETS['hitachi-san'].position;
      camTarget = CAMERA_PRESETS['hitachi-san'].target;
    } else if (scope !== 'all') {
      const ha = graph.haClusters.find((c) => c.name === scope);
      const grp = ha ? graph.groupMap[ha.groupId] : undefined;
      if (grp) {
        camPos = [grp.position.x * 0.65, 2.5, grp.position.z + 32];
        camTarget = [grp.position.x * 0.6, -2.5, grp.position.z];
      }
    }

    set({
      clusterScope: scope,
      cameraTarget: {
        position: camPos,
        target: camTarget,
        nonce: Date.now() + Math.random(),
      },
    });
  },

  toggleGroupExpanded: (groupId) =>
    set((state) => ({
      expandedGroups: {
        ...state.expandedGroups,
        [groupId]: !state.expandedGroups[groupId],
      },
    })),

  collapseGroup: (groupId) =>
    set((state) => ({
      expandedGroups: {
        ...state.expandedGroups,
        [groupId]: false,
      },
    })),

  collapseAllGroups: () => set({ expandedGroups: {} }),

  selectNode: (nodeId, switchTab = true) =>
    set((state) => ({
      selectedNodeId: nodeId,
      activeRightTab: nodeId && switchTab ? 'inspector' : state.activeRightTab,
    })),

  setHoveredNode: (nodeId) => set({ hoveredNodeId: nodeId }),

  setSearchQuery: (q) => set({ searchQuery: q }),

  togglePlane: (plane) =>
    set((state) => ({
      visiblePlanes: {
        ...state.visiblePlanes,
        [plane]: !state.visiblePlanes[plane],
      },
    })),

  setActiveRightTab: (tab) => set({ activeRightTab: tab }),

  focusCameraPreset: (key) => {
    const preset = CAMERA_PRESETS[key];
    set({
      cameraTarget: {
        position: [...preset.position],
        target: [...preset.target],
        nonce: Date.now() + Math.random(),
      },
    });
  },

  focusCameraCustom: (position, target) =>
    set({
      cameraTarget: {
        position: [...position],
        target: [...target],
        nonce: Date.now() + Math.random(),
      },
    }),

  focusNode: (nodeId) => {
    const { graph, viewMode, expandedGroups, clusterScope } = get();
    const node = graph.nodeMap[nodeId];
    if (!node) return;

    const nextExpanded = { ...expandedGroups };
    if (viewMode === 'grouped' && node.groupId && !nextExpanded[node.groupId]) {
      nextExpanded[node.groupId] = true;
    }

    const { x, y, z } = node.position;
    // Automatically widen scope to 'all' if user searches a node outside the current cluster filter
    const nextScope: ClusterScopeFilter =
      clusterScope !== 'all' && node.clusterTag && node.clusterTag !== clusterScope
        ? 'all'
        : clusterScope;

    set({
      clusterScope: nextScope,
      expandedGroups: nextExpanded,
      selectedNodeId: nodeId,
      activeRightTab: 'inspector',
      cameraTarget: {
        position: [x * 0.92 + (x >= 0 ? 4 : -4), y + 3.2, z + 14],
        target: [x, y, z],
        nonce: Date.now() + Math.random(),
      },
    });
  },
}));
