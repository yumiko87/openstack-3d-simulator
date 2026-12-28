import * as THREE from 'three';
import type { FlowStep, TopologyGraph, Vec3 } from '../domain/types';

export function resolveEntityId(
  id: string,
  graph: TopologyGraph,
  viewMode: 'grouped' | 'full',
  expandedGroups: Record<string, boolean>
): string {
  const group = graph.groupMap[id];
  if (group) {
    const isExpanded = viewMode === 'full' || Boolean(expandedGroups[id]);
    if (isExpanded) {
      return group.memberIds[0] ?? id;
    }
    return id;
  }

  const node = graph.nodeMap[id];
  if (node && node.groupId) {
    const isCollapsed = viewMode === 'grouped' && !expandedGroups[node.groupId];
    if (isCollapsed) {
      return node.groupId;
    }
  }

  return id;
}

export function resolveEntityPosition(
  id: string,
  graph: TopologyGraph,
  viewMode: 'grouped' | 'full',
  expandedGroups: Record<string, boolean>
): Vec3 | null {
  const resolvedId = resolveEntityId(id, graph, viewMode, expandedGroups);
  if (graph.groupMap[resolvedId]) {
    return graph.groupMap[resolvedId].position;
  }
  if (graph.nodeMap[resolvedId]) {
    return graph.nodeMap[resolvedId].position;
  }
  return null;
}

export function resolveEntityRadius(
  id: string,
  graph: TopologyGraph,
  viewMode: 'grouped' | 'full',
  expandedGroups: Record<string, boolean>
): number {
  const resolvedId = resolveEntityId(id, graph, viewMode, expandedGroups);
  if (graph.groupMap[resolvedId]) {
    return graph.groupMap[resolvedId].radius;
  }
  if (graph.nodeMap[resolvedId]) {
    return graph.nodeMap[resolvedId].radius;
  }
  return 0.85;
}

export function makeBezierCurve(from: Vec3, to: Vec3, arcLift = 0.18): THREE.QuadraticBezierCurve3 {
  const start = new THREE.Vector3(from.x, from.y, from.z);
  const end = new THREE.Vector3(to.x, to.y, to.z);
  const dist = start.distanceTo(end);
  const mid = start.clone().add(end).multiplyScalar(0.5);

  mid.z += Math.min(3.8, dist * arcLift);
  mid.y += Math.min(2.2, dist * 0.08);

  return new THREE.QuadraticBezierCurve3(start, mid, end);
}

export interface ComputedCameraFrame {
  position: [number, number, number];
  target: [number, number, number];
  distance: number;
}

/**
 * Computes an exact camera frame so every executing node/group AND every curved hop/label
 * fits cleanly within the clear stage between the left annotation HUD card (width `leftInsetPx`)
 * and the right edge of the canvas (where the Flowchart panel begins).
 */
export function computeStepCameraFrame(
  step: FlowStep,
  graph: TopologyGraph,
  viewMode: 'grouped' | 'full',
  expandedGroups: Record<string, boolean>,
  fovDeg: number,
  canvasWidth: number,
  canvasHeight: number,
  leftInsetPx = 0
): ComputedCameraFrame | null {
  const entityIds = new Set<string>();
  for (const id of step.actors) entityIds.add(id);
  for (const hop of step.hops) {
    entityIds.add(hop.from);
    entityIds.add(hop.to);
  }

  const box = new THREE.Box3();
  const minVec = new THREE.Vector3();
  const maxVec = new THREE.Vector3();
  let hasPoint = false;

  entityIds.forEach((rawId) => {
    const pos = resolveEntityPosition(rawId, graph, viewMode, expandedGroups);
    if (!pos) return;
    const r = resolveEntityRadius(rawId, graph, viewMode, expandedGroups);
    minVec.set(pos.x - (r + 1.8), pos.y - (r + 1.4), pos.z - (r + 1.8));
    maxVec.set(pos.x + (r + 1.8), pos.y + (r + 2.2), pos.z + (r + 1.8));
    box.expandByPoint(minVec);
    box.expandByPoint(maxVec);
    hasPoint = true;
  });

  // Include Bezier arc midpoints & protocol pills so curves never clip edges
  for (const hop of step.hops) {
    const fromPos = resolveEntityPosition(hop.from, graph, viewMode, expandedGroups);
    const toPos = resolveEntityPosition(hop.to, graph, viewMode, expandedGroups);
    if (!fromPos || !toPos) continue;
    const arcLift = hop.plane === 'san-fc' ? 0.25 : 0.19;
    const mid = makeBezierCurve(fromPos, toPos, arcLift).getPoint(0.5);
    minVec.set(mid.x - 2.0, mid.y - 1.2, mid.z - 1.0);
    maxVec.set(mid.x + 2.0, mid.y + 1.4, mid.z + 1.0);
    box.expandByPoint(minVec);
    box.expandByPoint(maxVec);
  }

  if (!hasPoint) return null;

  const center = new THREE.Vector3();
  const size = new THREE.Vector3();
  box.getCenter(center);
  box.getSize(size);

  const safeW = Math.max(320, Number.isFinite(canvasWidth) ? canvasWidth : 1280);
  const safeH = Math.max(240, Number.isFinite(canvasHeight) ? canvasHeight : 720);
  const effectiveLeftInset =
    leftInsetPx > 0 && safeW > leftInsetPx + 260 ? leftInsetPx : 0;

  const usableW = safeW - effectiveLeftInset;
  const fullAspect = safeW / safeH;
  const usableAspect = usableW / safeH;

  const vFov = THREE.MathUtils.degToRad(Math.max(15, Math.min(90, fovDeg)));
  const tanHalfV = Math.tan(vFov / 2);
  const tanHalfUsableH = tanHalfV * usableAspect;

  // Fit inside both the usable horizontal gap and full canvas height with breathing room
  const distV = (size.y * 1.38) / (2 * tanHalfV);
  const distH = (size.x * 1.32) / (2 * tanHalfUsableH);
  const distance = THREE.MathUtils.clamp(
    Math.max(distV, distH, 13.5) + size.z * 0.55,
    13.5,
    98
  );

  // Shift camera/target left in world space so `center.x` lands at pixel `effectiveLeftInset + usableW / 2`
  const fullWorldWidthAtD = 2 * distance * tanHalfV * fullAspect;
  const worldOffsetX = (effectiveLeftInset / (2 * safeW)) * fullWorldWidthAtD;
  const camX = center.x - worldOffsetX;

  return {
    position: [
      Number(camX.toFixed(2)),
      Number((center.y + distance * 0.08).toFixed(2)),
      Number((center.z + distance).toFixed(2)),
    ],
    target: [
      Number(camX.toFixed(2)),
      Number(center.y.toFixed(2)),
      Number(center.z.toFixed(2)),
    ],
    distance: Number(distance.toFixed(2)),
  };
}
