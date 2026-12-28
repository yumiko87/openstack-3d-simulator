import { memo, useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import type { ClusterGroup, TopologyNode } from '../domain/types';
import {
  NOOP_RAYCAST,
  UNIT_ELECTRON_SPHERE,
  UNIT_ORBIT_RING,
  UNIT_ORBIT_RING_HYBRID,
} from './geometries';

interface RingDesc {
  x: number;
  y: number;
  z: number;
  radius: number;
  phase: number;
  tiltX: number;
  tiltY: number;
  precessionAmp: number;
  precessionFreq: number;
  colorHex: string;
  highlighted: boolean;
  dimmed: boolean;
}

interface ElectronDesc {
  x: number;
  y: number;
  z: number;
  radius: number;
  phase: number;
  tiltX: number;
  tiltY: number;
  precessionAmp: number;
  precessionFreq: number;
  speed: number;
  angleOffset: number;
  electronScale: number;
  colorHex: string;
  highlighted: boolean;
  dimmed: boolean;
}

interface AtomicOrbitsInstancedProps {
  heroNodes: TopologyNode[];
  visibleGroups: ClusterGroup[];
  activeActorIds: Set<string>;
  selectedNodeId: string | null;
  searchMatchIds: Set<string>;
  isFlowVisualActive: boolean;
}

// Reusable scratch math objects — ZERO per-frame heap allocations
const _euler = new THREE.Euler(0, 0, 0, 'XYZ');
const _quat = new THREE.Quaternion();
const _pos = new THREE.Vector3();
const _scale = new THREE.Vector3();
const _mat = new THREE.Matrix4();
const _localPos = new THREE.Vector3();
const _color = new THREE.Color();
const _white = new THREE.Color('#ffffff');

function hashPhase(id: string): number {
  let sum = 0;
  for (let i = 0; i < id.length; i++) sum += id.charCodeAt(i);
  return (sum % 628) / 100;
}

/**
 * GPU-Instanced renderer for ALL atomic orbital rings & orbiting electrons
 * across hero nodes, hybrid nodes, and collapsed cluster bubbles.
 * Collapses ~370 individual meshes/sprites and ~62 useFrame loops into
 * just 3 <instancedMesh> draw calls and 1 single zero-allocation useFrame loop.
 */
export const AtomicOrbitsInstanced = memo(function AtomicOrbitsInstanced({
  heroNodes,
  visibleGroups,
  activeActorIds,
  selectedNodeId,
  searchMatchIds,
  isFlowVisualActive,
}: AtomicOrbitsInstancedProps) {
  const ringNormalRef = useRef<THREE.InstancedMesh>(null);
  const ringHybridRef = useRef<THREE.InstancedMesh>(null);
  const electronRef = useRef<THREE.InstancedMesh>(null);

  const { normalRings, hybridRings, electrons } = useMemo(() => {
    const normal: RingDesc[] = [];
    const hybrid: RingDesc[] = [];
    const elecs: ElectronDesc[] = [];

    for (const node of heroNodes) {
      const isFlowActor = activeActorIds.has(node.id);
      const isHighlighted =
        isFlowActor || node.id === selectedNodeId || searchMatchIds.has(node.id);
      const isDimmed = isFlowVisualActive && !isHighlighted;
      const phase = hashPhase(node.id);
      const rA = node.radius * 1.28;
      const rB = node.radius * 1.46;
      const targetRings = node.isHybrid ? hybrid : normal;
      const secondaryHex = node.secondaryColor ?? node.color;
      const scaleMul = isFlowActor || node.id === selectedNodeId ? 1.18 : 1.0;

      // Ring A
      targetRings.push({
        x: node.position.x,
        y: node.position.y,
        z: node.position.z,
        radius: rA * scaleMul,
        phase,
        tiltX: Math.PI * 0.34,
        tiltY: Math.PI * 0.16,
        precessionAmp: 0.18,
        precessionFreq: 0.4,
        colorHex: node.color,
        highlighted: isHighlighted,
        dimmed: isDimmed,
      });

      // Ring B
      targetRings.push({
        x: node.position.x,
        y: node.position.y,
        z: node.position.z,
        radius: rB * scaleMul,
        phase,
        tiltX: -Math.PI * 0.34,
        tiltY: -Math.PI * 0.18,
        precessionAmp: -0.18,
        precessionFreq: 0.36,
        colorHex: node.isHybrid ? secondaryHex : node.color,
        highlighted: isHighlighted,
        dimmed: isDimmed,
      });

      // Electron on Ring A
      elecs.push({
        x: node.position.x,
        y: node.position.y,
        z: node.position.z,
        radius: rA * scaleMul,
        phase,
        tiltX: Math.PI * 0.34,
        tiltY: Math.PI * 0.16,
        precessionAmp: 0.18,
        precessionFreq: 0.4,
        speed: isFlowActor ? 3.2 : 1.75,
        angleOffset: 0,
        electronScale: rA * scaleMul * (isFlowActor ? 1.25 : 1.0),
        colorHex: isFlowActor ? '#ffffff' : node.color,
        highlighted: isHighlighted,
        dimmed: isDimmed,
      });

      // Hybrid nodes carry a second opposing electron on Ring A
      if (node.isHybrid) {
        elecs.push({
          x: node.position.x,
          y: node.position.y,
          z: node.position.z,
          radius: rA * scaleMul,
          phase,
          tiltX: Math.PI * 0.34,
          tiltY: Math.PI * 0.16,
          precessionAmp: 0.18,
          precessionFreq: 0.4,
          speed: isFlowActor ? 3.2 : 1.75,
          angleOffset: Math.PI,
          electronScale: rA * scaleMul * 0.88,
          colorHex: '#f0f9ff',
          highlighted: isHighlighted,
          dimmed: isDimmed,
        });
      }

      // Electron on Ring B
      elecs.push({
        x: node.position.x,
        y: node.position.y,
        z: node.position.z,
        radius: rB * scaleMul,
        phase,
        tiltX: -Math.PI * 0.34,
        tiltY: -Math.PI * 0.18,
        precessionAmp: -0.18,
        precessionFreq: 0.36,
        speed: isFlowActor ? -2.6 : -1.35,
        angleOffset: 0,
        electronScale: rB * scaleMul * (isFlowActor ? 1.15 : 0.92),
        colorHex: isFlowActor ? '#ffffff' : node.isHybrid ? secondaryHex : '#e0f2fe',
        highlighted: isHighlighted,
        dimmed: isDimmed,
      });
    }

    for (const grp of visibleGroups) {
      const isFlowActor = activeActorIds.has(grp.id);
      const isDimmed = isFlowVisualActive && !isFlowActor;
      const phase = hashPhase(grp.id);
      const rA = grp.radius * 1.12;
      const rB = grp.radius * 1.24;
      const scaleMul = isFlowActor ? 1.09 : 1.0;

      normal.push({
        x: grp.position.x,
        y: grp.position.y,
        z: grp.position.z,
        radius: rA * scaleMul,
        phase,
        tiltX: Math.PI * 0.36,
        tiltY: Math.PI * 0.14,
        precessionAmp: 0.12,
        precessionFreq: 0.32,
        colorHex: grp.color,
        highlighted: isFlowActor,
        dimmed: isDimmed,
      });
      normal.push({
        x: grp.position.x,
        y: grp.position.y,
        z: grp.position.z,
        radius: rB * scaleMul,
        phase,
        tiltX: -Math.PI * 0.36,
        tiltY: -Math.PI * 0.16,
        precessionAmp: -0.12,
        precessionFreq: 0.28,
        colorHex: grp.color,
        highlighted: isFlowActor,
        dimmed: isDimmed,
      });

      elecs.push({
        x: grp.position.x,
        y: grp.position.y,
        z: grp.position.z,
        radius: rA * scaleMul,
        phase,
        tiltX: Math.PI * 0.36,
        tiltY: Math.PI * 0.14,
        precessionAmp: 0.12,
        precessionFreq: 0.32,
        speed: isFlowActor ? 2.1 : 1.05,
        angleOffset: 0,
        electronScale: rA * scaleMul * 0.72,
        colorHex: isFlowActor ? '#ffffff' : grp.color,
        highlighted: isFlowActor,
        dimmed: isDimmed,
      });
      elecs.push({
        x: grp.position.x,
        y: grp.position.y,
        z: grp.position.z,
        radius: rB * scaleMul,
        phase,
        tiltX: -Math.PI * 0.36,
        tiltY: -Math.PI * 0.16,
        precessionAmp: -0.12,
        precessionFreq: 0.28,
        speed: isFlowActor ? -1.8 : -0.85,
        angleOffset: 0,
        electronScale: rB * scaleMul * 0.68,
        colorHex: isFlowActor ? '#ffffff' : '#e0f2fe',
        highlighted: isFlowActor,
        dimmed: isDimmed,
      });
    }

    return { normalRings: normal, hybridRings: hybrid, electrons: elecs };
  }, [heroNodes, visibleGroups, activeActorIds, selectedNodeId, searchMatchIds, isFlowVisualActive]);

  // Apply per-instance colors only when descriptors change (never inside useFrame)
  useEffect(() => {
    const applyColors = (
      mesh: THREE.InstancedMesh | null,
      items: { colorHex: string; dimmed: boolean; highlighted: boolean }[]
    ) => {
      if (!mesh) return;
      for (let i = 0; i < items.length; i++) {
        const it = items[i];
        _color.set(it.colorHex);
        if (it.dimmed) _color.multiplyScalar(0.18);
        else if (it.highlighted) _color.lerp(_white, 0.25);
        mesh.setColorAt(i, _color);
      }
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    };

    applyColors(ringNormalRef.current, normalRings);
    applyColors(ringHybridRef.current, hybridRings);
    applyColors(electronRef.current, electrons);
  }, [normalRings, hybridRings, electrons]);

  // Single unified useFrame updating all orbital rings & electrons with zero allocations
  useFrame(({ clock }) => {
    const t = clock.getElapsedTime();

    const updateRings = (mesh: THREE.InstancedMesh | null, items: RingDesc[]) => {
      if (!mesh || items.length === 0) return;
      for (let i = 0; i < items.length; i++) {
        const r = items[i];
        _euler.set(
          r.tiltX + r.precessionAmp * Math.sin(t * r.precessionFreq + r.phase),
          r.tiltY,
          0
        );
        _quat.setFromEuler(_euler);
        _pos.set(r.x, r.y, r.z);
        _scale.setScalar(r.radius);
        _mat.compose(_pos, _quat, _scale);
        mesh.setMatrixAt(i, _mat);
      }
      mesh.instanceMatrix.needsUpdate = true;
    };

    updateRings(ringNormalRef.current, normalRings);
    updateRings(ringHybridRef.current, hybridRings);

    const eMesh = electronRef.current;
    if (eMesh && electrons.length > 0) {
      _quat.identity();
      for (let i = 0; i < electrons.length; i++) {
        const e = electrons[i];
        const rx = e.tiltX + e.precessionAmp * Math.sin(t * e.precessionFreq + e.phase);
        const angle = t * e.speed + e.phase + e.angleOffset;
        // Local point on unit XY ring rotated by Euler XYZ(rx, tiltY, 0)
        _euler.set(rx, e.tiltY, 0);
        _localPos.set(Math.cos(angle) * e.radius, Math.sin(angle) * e.radius, 0);
        _localPos.applyEuler(_euler);
        _pos.set(e.x + _localPos.x, e.y + _localPos.y, e.z + _localPos.z);
        _scale.setScalar(e.electronScale);
        _mat.compose(_pos, _quat, _scale);
        eMesh.setMatrixAt(i, _mat);
      }
      eMesh.instanceMatrix.needsUpdate = true;
    }
  });

  return (
    <group>
      {normalRings.length > 0 && (
        <instancedMesh
          key={`ring-normal-${normalRings.length}`}
          ref={ringNormalRef}
          args={[UNIT_ORBIT_RING, undefined, normalRings.length]}
          raycast={NOOP_RAYCAST}
          frustumCulled={false}
        >
          <meshBasicMaterial transparent opacity={0.62} depthWrite={false} />
        </instancedMesh>
      )}

      {hybridRings.length > 0 && (
        <instancedMesh
          key={`ring-hybrid-${hybridRings.length}`}
          ref={ringHybridRef}
          args={[UNIT_ORBIT_RING_HYBRID, undefined, hybridRings.length]}
          raycast={NOOP_RAYCAST}
          frustumCulled={false}
        >
          <meshBasicMaterial transparent opacity={0.86} depthWrite={false} />
        </instancedMesh>
      )}

      {electrons.length > 0 && (
        <instancedMesh
          key={`electrons-${electrons.length}`}
          ref={electronRef}
          args={[UNIT_ELECTRON_SPHERE, undefined, electrons.length]}
          raycast={NOOP_RAYCAST}
          frustumCulled={false}
        >
          <meshBasicMaterial toneMapped={false} />
        </instancedMesh>
      )}
    </group>
  );
});
