import { useCallback, useMemo } from 'react';
import { Canvas } from '@react-three/fiber';
import { Html } from '@react-three/drei';
import { useTopologyStore } from '../store/useTopologyStore';
import { useFlowStore } from '../store/useFlowStore';
import { BubbleNode } from './BubbleNode';
import { ClusterBubble } from './ClusterBubble';
import { CameraRig } from './CameraRig';
import { ConnectionEdges } from './ConnectionEdges';
import { FlowPacketAnimator } from './FlowPacketAnimator';
import { InstancedWorkerBubbles } from './InstancedWorkerBubbles';
import { ZoneHulls } from './ZoneHulls';
import { NOOP_RAYCAST } from './geometries';
import { resolveEntityId } from './positionResolver';
import { isGroupInScope, isNodeInScope } from './scopeFilter';

function StarfieldBackdrop() {
  const positions = useMemo(() => {
    const count = 260;
    const arr = new Float32Array(count * 3);
    let seed = 4219;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };
    for (let i = 0; i < count; i++) {
      arr[i * 3] = (rand() - 0.5) * 160;
      arr[i * 3 + 1] = (rand() - 0.5) * 100;
      arr[i * 3 + 2] = -32 - rand() * 42;
    }
    return arr;
  }, []);

  return (
    <points raycast={NOOP_RAYCAST}>
      <bufferGeometry>
        <bufferAttribute
          attach="attributes-position"
          count={positions.length / 3}
          array={positions}
          itemSize={3}
        />
      </bufferGeometry>
      <pointsMaterial size={0.26} color="#64748b" transparent opacity={0.42} sizeAttenuation />
    </points>
  );
}

function SceneContent() {
  const graph = useTopologyStore((s) => s.graph);
  const viewMode = useTopologyStore((s) => s.viewMode);
  const clusterScope = useTopologyStore((s) => s.clusterScope);
  const expandedGroups = useTopologyStore((s) => s.expandedGroups);
  const selectedNodeId = useTopologyStore((s) => s.selectedNodeId);
  const hoveredNodeId = useTopologyStore((s) => s.hoveredNodeId);
  const searchQuery = useTopologyStore((s) => s.searchQuery);
  const selectNode = useTopologyStore((s) => s.selectNode);
  const setHoveredNode = useTopologyStore((s) => s.setHoveredNode);
  const toggleGroupExpanded = useTopologyStore((s) => s.toggleGroupExpanded);
  const collapseGroup = useTopologyStore((s) => s.collapseGroup);

  const isFlowVisualActive = useFlowStore((s) => s.isFlowVisualActive);
  const activeFlowId = useFlowStore((s) => s.activeFlowId);
  const currentStepIndex = useFlowStore((s) => s.currentStepIndex);
  const getCurrentStep = useFlowStore((s) => s.getCurrentStep);

  const handleSelectNode = useCallback(
    (id: string) => selectNode(id, true),
    [selectNode]
  );

  const handleHoverNode = useCallback(
    (id: string | null) => setHoveredNode(id),
    [setHoveredNode]
  );

  const activeActorIds = useMemo(() => {
    const set = new Set<string>();
    if (!isFlowVisualActive) return set;
    const step = getCurrentStep();
    if (!step) return set;
    for (const actor of step.actors) {
      set.add(actor);
      set.add(resolveEntityId(actor, graph, viewMode, expandedGroups));
    }
    for (const hop of step.hops) {
      set.add(hop.from);
      set.add(hop.to);
      set.add(resolveEntityId(hop.from, graph, viewMode, expandedGroups));
      set.add(resolveEntityId(hop.to, graph, viewMode, expandedGroups));
    }
    return set;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isFlowVisualActive, activeFlowId, currentStepIndex, graph, viewMode, expandedGroups]);

  const searchMatchIds = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const set = new Set<string>();
    if (!q) return set;
    for (const node of graph.nodes) {
      if (
        node.ip.toLowerCase().includes(q) ||
        node.label.toLowerCase().includes(q) ||
        node.roleBadges.some((b) => b.toLowerCase().includes(q)) ||
        node.services.some((sv) => sv.name.toLowerCase().includes(q)) ||
        node.inventoryGroups.some((g) => g.toLowerCase().includes(q))
      ) {
        set.add(node.id);
      }
    }
    return set;
  }, [graph.nodes, searchQuery]);

  const visibleGroups = useMemo(
    () =>
      graph.groups.filter(
        (g) =>
          viewMode === 'grouped' &&
          !expandedGroups[g.id] &&
          isGroupInScope(g, clusterScope, activeActorIds)
      ),
    [graph.groups, viewMode, expandedGroups, clusterScope, activeActorIds]
  );

  // Expanded groups in Grouped Mode get a clean floating in-scene collapse button
  const expandedGroupBadges = useMemo(
    () =>
      graph.groups.filter(
        (g) =>
          viewMode === 'grouped' &&
          Boolean(expandedGroups[g.id]) &&
          isGroupInScope(g, clusterScope, activeActorIds)
      ),
    [graph.groups, viewMode, expandedGroups, clusterScope, activeActorIds]
  );

  const { heroNodes, workerNodes } = useMemo(() => {
    const hero: typeof graph.nodes = [];
    const workers: typeof graph.nodes = [];

    for (const n of graph.nodes) {
      if (!isNodeInScope(n, clusterScope, activeActorIds)) continue;
      if (n.groupId && viewMode === 'grouped' && !expandedGroups[n.groupId]) {
        continue;
      }
      if (n.isHero || n.isHybrid) hero.push(n);
      else workers.push(n);
    }

    return { heroNodes: hero, workerNodes: workers };
  }, [graph.nodes, viewMode, clusterScope, expandedGroups, activeActorIds]);

  return (
    <>
      <color attach="background" args={['#050814']} />
      <fog attach="fog" args={['#050814', 65, 145]} />

      <ambientLight intensity={0.68} />
      <hemisphereLight args={['#a5c8ff', '#1e1b4b', 0.55]} />
      <directionalLight position={[22, 32, 30]} intensity={1.15} color="#e0f2fe" />
      <pointLight position={[-18, -4, 18]} intensity={30} distance={60} color="#10b981" />
      <pointLight position={[22, -6, 20]} intensity={34} distance={70} color="#e879f9" />

      <StarfieldBackdrop />
      <ZoneHulls />
      <ConnectionEdges />

      {/* Collapsed cluster mega-bubbles */}
      {visibleGroups.map((grp) => (
        <ClusterBubble
          key={grp.id}
          group={grp}
          isHovered={hoveredNodeId === grp.id}
          isFlowActor={activeActorIds.has(grp.id)}
          isDimmed={isFlowVisualActive && !activeActorIds.has(grp.id)}
          onExpand={toggleGroupExpanded}
          onHover={handleHoverNode}
        />
      ))}

      {/* Clean in-scene Collapse buttons above expanded clusters */}
      {expandedGroupBadges.map((grp) => (
        <Html
          key={`collapse-${grp.id}`}
          position={[grp.position.x, grp.position.y + 3.0, grp.position.z]}
          center
          zIndexRange={[20, 0]}
        >
          <button
            onClick={(e) => {
              e.stopPropagation();
              collapseGroup(grp.id);
            }}
            className="px-2.5 py-1 rounded-full text-[10px] font-semibold whitespace-nowrap bg-[#0f172a] hover:bg-amber-600/90 text-amber-200 hover:text-white border border-amber-400/70 shadow-lg cursor-pointer transition-colors"
          >
            ⊖ Thu gọn {grp.shortLabel} ({grp.memberIds.length})
          </button>
        </Html>
      ))}

      {/* Hero & Hybrid glass bubble nodes */}
      {heroNodes.map((node) => {
        const isFlowActor = activeActorIds.has(node.id);
        const isSearchMatch = searchMatchIds.has(node.id);
        return (
          <BubbleNode
            key={node.id}
            node={node}
            isSelected={selectedNodeId === node.id}
            isHovered={hoveredNodeId === node.id}
            isSearchMatch={isSearchMatch}
            isFlowActor={isFlowActor}
            isDimmed={isFlowVisualActive && !isFlowActor && !isSearchMatch}
            onSelect={handleSelectNode}
            onHover={handleHoverNode}
          />
        );
      })}

      {/* 60 FPS InstancedMesh for up to 550+ expanded compute/OSD worker nodes */}
      <InstancedWorkerBubbles
        nodes={workerNodes}
        selectedNodeId={selectedNodeId}
        hoveredNodeId={hoveredNodeId}
        activeActorIds={activeActorIds}
        searchMatchIds={searchMatchIds}
        isFlowVisualActive={isFlowVisualActive}
        onSelect={handleSelectNode}
        onHover={handleHoverNode}
      />

      <FlowPacketAnimator />
      <CameraRig />
    </>
  );
}

export function TopologyCanvas() {
  const selectNode = useTopologyStore((s) => s.selectNode);

  return (
    <div className="w-full h-full relative">
      <Canvas
        camera={{ position: [6, 4.5, 62], fov: 44, near: 0.2, far: 240 }}
        dpr={[1, 1.5]}
        gl={{ antialias: true, alpha: false, powerPreference: 'high-performance' }}
        onPointerMissed={() => selectNode(null, false)}
      >
        <SceneContent />
      </Canvas>
    </div>
  );
}
