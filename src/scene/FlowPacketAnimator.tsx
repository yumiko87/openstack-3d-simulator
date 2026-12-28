import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { PLANE_META, type FlowHop } from '../domain/types';
import { useTopologyStore } from '../store/useTopologyStore';
import { flowAnimRef, useFlowStore } from '../store/useFlowStore';
import {
  NOOP_RAYCAST,
  UNIT_RIPPLE_RING,
  UNIT_SPHERE_CORE,
  UNIT_TORUS_RING,
} from './geometries';
import { makeBezierCurve, resolveEntityPosition } from './positionResolver';
import { getGlowTexture, getSimplePillTexture } from './textures';

interface ResolvedHopLine {
  kind: 'line';
  key: string;
  hop: FlowHop;
  curve: THREE.QuadraticBezierCurve3;
  geometry: THREE.BufferGeometry;
  midPoint: [number, number, number];
  color: string;
  endPoint: [number, number, number];
}

interface ResolvedHopOrbit {
  kind: 'orbit';
  key: string;
  hop: FlowHop;
  center: [number, number, number];
  radius: number;
  color: string;
}

type ResolvedHopRender = ResolvedHopLine | ResolvedHopOrbit;

function HopPacketStream({ item, isCompleted }: { item: ResolvedHopLine; isCompleted: boolean }) {
  const pktRefs = useRef<(THREE.Group | null)[]>([null, null, null]);
  const arrivalRef = useRef<THREE.Mesh>(null);
  const glowTex = useMemo(() => getGlowTexture(), []);
  const color = useMemo(() => new THREE.Color(item.color), [item.color]);
  const pillEntry = useMemo(
    () => getSimplePillTexture(item.hop.protocol, item.color),
    [item.hop.protocol, item.color]
  );
  const tempPos = useMemo(() => new THREE.Vector3(), []);

  useFrame(({ clock }) => {
    const tClock = clock.getElapsedTime();
    const speedFactor = isCompleted ? 0.25 : 0.78;
    const baseT = tClock * speedFactor;

    pktRefs.current.forEach((grp, idx) => {
      if (!grp) return;
      if (isCompleted) {
        item.curve.getPoint(Math.min(0.98, 0.72 + idx * 0.12), tempPos);
        grp.position.copy(tempPos);
        grp.scale.setScalar(idx === 0 ? 0.95 + Math.sin(tClock * 2.5) * 0.12 : 0.65);
      } else {
        const t = (baseT + idx / 3) % 1;
        item.curve.getPoint(t, tempPos);
        grp.position.copy(tempPos);
        const scale = idx === 0 ? 1.15 : 0.85;
        grp.scale.setScalar(scale * (0.85 + Math.sin(t * Math.PI) * 0.35));
      }
    });

    if (arrivalRef.current) {
      const cycle = (tClock * (isCompleted ? 0.6 : 1.4)) % 1;
      arrivalRef.current.scale.setScalar(0.6 + cycle * (isCompleted ? 1.1 : 1.7));
      const mat = arrivalRef.current.material as THREE.MeshBasicMaterial;
      mat.opacity = (1 - cycle) * (isCompleted ? 0.45 : 0.7);
    }
  });

  const pillH = 0.78;

  return (
    <group>
      {/* Glowing active trajectory line */}
      <lineSegments geometry={item.geometry} raycast={NOOP_RAYCAST}>
        <lineBasicMaterial
          color={item.color}
          transparent
          opacity={isCompleted ? 0.75 : 0.96}
        />
      </lineSegments>

      {/* 3 staggered glowing light orbs traveling from -> to */}
      {[0, 1, 2].map((idx) => (
        <group
          key={idx}
          ref={(el) => {
            pktRefs.current[idx] = el;
          }}
        >
          <mesh geometry={UNIT_SPHERE_CORE} scale={[0.21, 0.21, 0.21]} raycast={NOOP_RAYCAST}>
            <meshBasicMaterial color="#ffffff" />
          </mesh>
          <sprite scale={[1.35, 1.35, 1]} raycast={NOOP_RAYCAST}>
            <spriteMaterial
              map={glowTex}
              color={color}
              transparent
              opacity={isCompleted ? 0.65 : 0.95}
              blending={THREE.AdditiveBlending}
              depthWrite={false}
            />
          </sprite>
        </group>
      ))}

      {/* Expanding arrival ripple at destination node */}
      <mesh
        ref={arrivalRef}
        geometry={UNIT_RIPPLE_RING}
        position={item.endPoint}
        rotation={[-Math.PI / 2, 0, 0]}
        raycast={NOOP_RAYCAST}
      >
        <meshBasicMaterial
          color={item.color}
          transparent
          opacity={0.6}
          side={THREE.DoubleSide}
          depthWrite={false}
        />
      </mesh>

      {/* Protocol GPU sprite pill at midpoint */}
      <sprite
        position={[item.midPoint[0], item.midPoint[1] + 0.65, item.midPoint[2]]}
        scale={[pillH * pillEntry.aspect, pillH, 1]}
        raycast={NOOP_RAYCAST}
      >
        <spriteMaterial map={pillEntry.texture} transparent depthWrite={false} sizeAttenuation />
      </sprite>
    </group>
  );
}

function OrbitalSyncRing({ item, isCompleted }: { item: ResolvedHopOrbit; isCompleted: boolean }) {
  const ringRef = useRef<THREE.Group>(null);
  const glowTex = useMemo(() => getGlowTexture(), []);
  const color = useMemo(() => new THREE.Color(item.color), [item.color]);
  const pillEntry = useMemo(
    () => getSimplePillTexture(`↻ ${item.hop.protocol}`, item.color),
    [item.hop.protocol, item.color]
  );

  useFrame(({ clock }) => {
    if (!ringRef.current) return;
    ringRef.current.rotation.z = clock.getElapsedTime() * (isCompleted ? 0.35 : 1.75);
  });

  const orbitPts: [number, number, number][] = useMemo(
    () =>
      [0, (2 * Math.PI) / 3, (4 * Math.PI) / 3].map((ang) => [
        Math.cos(ang) * item.radius,
        Math.sin(ang) * item.radius,
        0,
      ]),
    [item.radius]
  );

  const pillH = 0.78;

  return (
    <group position={item.center}>
      <group ref={ringRef} rotation={[Math.PI * 0.38, Math.PI * 0.14, 0]}>
        <mesh
          geometry={UNIT_TORUS_RING}
          scale={[item.radius, item.radius, item.radius]}
          raycast={NOOP_RAYCAST}
        >
          <meshBasicMaterial color={item.color} transparent opacity={0.85} />
        </mesh>
        {orbitPts.map((pos, idx) => (
          <group key={idx} position={pos}>
            <mesh geometry={UNIT_SPHERE_CORE} scale={[0.2, 0.2, 0.2]} raycast={NOOP_RAYCAST}>
              <meshBasicMaterial color="#ffffff" />
            </mesh>
            <sprite scale={[1.2, 1.2, 1]} raycast={NOOP_RAYCAST}>
              <spriteMaterial
                map={glowTex}
                color={color}
                transparent
                opacity={0.95}
                blending={THREE.AdditiveBlending}
                depthWrite={false}
              />
            </sprite>
          </group>
        ))}
      </group>
      <sprite
        position={[0, -item.radius - 0.65, 0]}
        scale={[pillH * pillEntry.aspect, pillH, 1]}
        raycast={NOOP_RAYCAST}
      >
        <spriteMaterial map={pillEntry.texture} transparent depthWrite={false} sizeAttenuation />
      </sprite>
    </group>
  );
}

export function FlowPacketAnimator() {
  const graph = useTopologyStore((s) => s.graph);
  const viewMode = useTopologyStore((s) => s.viewMode);
  const expandedGroups = useTopologyStore((s) => s.expandedGroups);

  const isFlowVisualActive = useFlowStore((s) => s.isFlowVisualActive);
  const isPlaying = useFlowStore((s) => s.isPlaying);
  const isCompleted = useFlowStore((s) => s.isCompleted);
  const speed = useFlowStore((s) => s.speed);
  const activeFlowId = useFlowStore((s) => s.activeFlowId);
  const currentStepIndex = useFlowStore((s) => s.currentStepIndex);
  const getCurrentStep = useFlowStore((s) => s.getCurrentStep);
  const nextStep = useFlowStore((s) => s.nextStep);

  useFrame((_, delta) => {
    if (!isPlaying || !isFlowVisualActive || isCompleted) return;
    const step = getCurrentStep();
    const duration = (step?.durationSec ?? 2.3) / speed;
    flowAnimRef.stepProgress += delta / duration;
    flowAnimRef.elapsed += delta;
    if (flowAnimRef.stepProgress >= 1) {
      nextStep(false);
    }
  });

  const resolvedHops = useMemo<ResolvedHopRender[]>(() => {
    if (!isFlowVisualActive) return [];
    const step = getCurrentStep();
    if (!step) return [];

    const seenOrbits = new Set<string>();
    const results: ResolvedHopRender[] = [];

    step.hops.forEach((hop, idx) => {
      const fromPos = resolveEntityPosition(hop.from, graph, viewMode, expandedGroups);
      const toPos = resolveEntityPosition(hop.to, graph, viewMode, expandedGroups);
      if (!fromPos || !toPos) return;

      const sameSpot =
        Math.abs(fromPos.x - toPos.x) < 0.01 &&
        Math.abs(fromPos.y - toPos.y) < 0.01 &&
        Math.abs(fromPos.z - toPos.z) < 0.01;

      if (sameSpot) {
        if (hop.from !== hop.to) {
          const orbitKey = `${fromPos.x},${fromPos.y},${fromPos.z}|${hop.plane}`;
          if (!seenOrbits.has(orbitKey)) {
            seenOrbits.add(orbitKey);
            results.push({
              kind: 'orbit',
              key: `${step.id}-orbit-${idx}`,
              hop,
              center: [fromPos.x, fromPos.y, fromPos.z],
              radius: 2.55,
              color: PLANE_META[hop.plane].color,
            });
          }
        }
        return;
      }

      const curve = makeBezierCurve(fromPos, toPos, hop.plane === 'san-fc' ? 0.25 : 0.19);
      const pts = curve.getPoints(24);
      const verts: number[] = [];
      for (let i = 0; i < pts.length - 1; i++) {
        verts.push(pts[i].x, pts[i].y, pts[i].z, pts[i + 1].x, pts[i + 1].y, pts[i + 1].z);
      }
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));

      const mid = curve.getPoint(0.5);
      results.push({
        kind: 'line',
        key: `${step.id}-${idx}-${hop.from}-${hop.to}`,
        hop,
        curve,
        geometry,
        midPoint: [mid.x, mid.y, mid.z],
        color: PLANE_META[hop.plane].color,
        endPoint: [toPos.x, toPos.y, toPos.z],
      });
    });

    return results;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isFlowVisualActive, activeFlowId, currentStepIndex, graph, viewMode, expandedGroups]);

  useEffect(() => {
    return () => {
      for (const r of resolvedHops) {
        if (r.kind === 'line') r.geometry.dispose();
      }
    };
  }, [resolvedHops]);

  if (!isFlowVisualActive || resolvedHops.length === 0) return null;

  return (
    <group>
      {resolvedHops.map((item) =>
        item.kind === 'orbit' ? (
          <OrbitalSyncRing key={item.key} item={item} isCompleted={isCompleted} />
        ) : (
          <HopPacketStream key={item.key} item={item} isCompleted={isCompleted} />
        )
      )}
    </group>
  );
}
