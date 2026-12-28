import { memo, useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { PLANE_META, type NetworkPlane } from '../domain/types';
import { useTopologyStore } from '../store/useTopologyStore';
import { useFlowStore } from '../store/useFlowStore';
import { NOOP_RAYCAST } from './geometries';
import { makeBezierCurve, resolveEntityId, resolveEntityPosition } from './positionResolver';
import { isEdgeInScope, isGroupInScope, isNodeInScope } from './scopeFilter';

interface PlaneBatch {
  key: string;
  geometry: THREE.BufferGeometry;
  color: string;
  opacity: number;
}

const SEGMENTS_PER_CURVE = 10;

/**
 * Batches all visible edges per NetworkPlane into native Three.js <lineSegments>
 * (max ~7-8 draw calls total instead of 214 individual Line2 meshes).
 */
export const ConnectionEdges = memo(function ConnectionEdges() {
  const graph = useTopologyStore((s) => s.graph);
  const viewMode = useTopologyStore((s) => s.viewMode);
  const clusterScope = useTopologyStore((s) => s.clusterScope);
  const expandedGroups = useTopologyStore((s) => s.expandedGroups);
  const visiblePlanes = useTopologyStore((s) => s.visiblePlanes);
  const isFlowVisualActive = useFlowStore((s) => s.isFlowVisualActive);
  const getCurrentStep = useFlowStore((s) => s.getCurrentStep);
  const currentStepIndex = useFlowStore((s) => s.currentStepIndex);
  const activeFlowId = useFlowStore((s) => s.activeFlowId);

  const activeHopKeys = useMemo(() => {
    const keys = new Set<string>();
    if (!isFlowVisualActive) return keys;
    const step = getCurrentStep();
    if (!step) return keys;
    for (const hop of step.hops) {
      const a = resolveEntityId(hop.from, graph, viewMode, expandedGroups);
      const b = resolveEntityId(hop.to, graph, viewMode, expandedGroups);
      keys.add(`${a}|${b}`);
      keys.add(`${b}|${a}`);
    }
    return keys;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isFlowVisualActive, activeFlowId, currentStepIndex, graph, viewMode, expandedGroups]);

  const forceIncludeIds = useMemo(() => {
    const s = new Set<string>();
    if (!isFlowVisualActive) return s;
    const step = getCurrentStep();
    if (!step) return s;
    for (const a of step.actors) s.add(a);
    for (const h of step.hops) {
      s.add(h.from);
      s.add(h.to);
    }
    return s;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isFlowVisualActive, activeFlowId, currentStepIndex]);

  const batches = useMemo<PlaneBatch[]>(() => {
    const visibleIds = new Set<string>();
    for (const n of graph.nodes) {
      if (isNodeInScope(n, clusterScope, forceIncludeIds)) visibleIds.add(n.id);
    }
    for (const g of graph.groups) {
      if (isGroupInScope(g, clusterScope, forceIncludeIds)) visibleIds.add(g.id);
    }

    const byPlane = new Map<NetworkPlane, number[]>();
    const activeByPlane = new Map<NetworkPlane, number[]>();
    const seen = new Set<string>();

    for (const edge of graph.edges) {
      if (!visiblePlanes[edge.plane] && !isFlowVisualActive) continue;
      const inScope = isEdgeInScope(edge, clusterScope, visibleIds);
      if (!inScope && !isFlowVisualActive) continue;

      const aId = resolveEntityId(edge.from, graph, viewMode, expandedGroups);
      const bId = resolveEntityId(edge.to, graph, viewMode, expandedGroups);
      if (aId === bId) continue;

      const dedupeKey = `${edge.plane}|${aId < bId ? `${aId}-${bId}` : `${bId}-${aId}`}`;
      if (seen.has(dedupeKey)) continue;
      seen.add(dedupeKey);

      const fromPos = resolveEntityPosition(edge.from, graph, viewMode, expandedGroups);
      const toPos = resolveEntityPosition(edge.to, graph, viewMode, expandedGroups);
      if (!fromPos || !toPos) continue;

      const arcLift = edge.plane === 'san-hba' ? 0.3 : edge.plane === 'san-fc' ? 0.22 : 0.14;
      const curve = makeBezierCurve(fromPos, toPos, arcLift);
      const pts = curve.getPoints(SEGMENTS_PER_CURVE);

      const isActiveHop = activeHopKeys.has(`${aId}|${bId}`);
      if (isFlowVisualActive && !isActiveHop && (!visiblePlanes[edge.plane] || !inScope)) {
        continue;
      }

      const targetMap = isActiveHop ? activeByPlane : byPlane;
      let arr = targetMap.get(edge.plane);
      if (!arr) {
        arr = [];
        targetMap.set(edge.plane, arr);
      }
      for (let i = 0; i < pts.length - 1; i++) {
        const p0 = pts[i];
        const p1 = pts[i + 1];
        arr.push(p0.x, p0.y, p0.z, p1.x, p1.y, p1.z);
      }
    }

    const result: PlaneBatch[] = [];
    const baseOpacity = clusterScope === 'all' ? 0.32 : 0.56;

    byPlane.forEach((verts, plane) => {
      if (verts.length === 0) return;
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
      result.push({
        key: `base-${plane}`,
        geometry,
        color: PLANE_META[plane].color,
        opacity: isFlowVisualActive ? 0.08 : baseOpacity,
      });
    });

    activeByPlane.forEach((verts, plane) => {
      if (verts.length === 0) return;
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
      result.push({
        key: `active-${plane}`,
        geometry,
        color: PLANE_META[plane].color,
        opacity: 0.95,
      });
    });

    return result;
  }, [
    graph,
    viewMode,
    clusterScope,
    expandedGroups,
    visiblePlanes,
    isFlowVisualActive,
    activeHopKeys,
    forceIncludeIds,
  ]);

  useEffect(() => {
    return () => {
      for (const b of batches) b.geometry.dispose();
    };
  }, [batches]);

  return (
    <group>
      {batches.map((b) => (
        <lineSegments key={b.key} geometry={b.geometry} raycast={NOOP_RAYCAST}>
          <lineBasicMaterial
            color={b.color}
            transparent
            opacity={b.opacity}
            depthWrite={false}
          />
        </lineSegments>
      ))}
    </group>
  );
});
