import { memo, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import type { ClusterGroup } from '../domain/types';
import {
  NOOP_RAYCAST,
  UNIT_ELECTRON_SPHERE,
  UNIT_ORBIT_RING,
  UNIT_SPHERE_OUTER,
} from './geometries';
import { getClusterLabelTexture, getGlowTexture } from './textures';

interface ClusterBubbleProps {
  group: ClusterGroup;
  isHovered: boolean;
  isFlowActor: boolean;
  isDimmed: boolean;
  onExpand: (groupId: string) => void;
  onHover: (id: string | null) => void;
}

export const ClusterBubble = memo(function ClusterBubble({
  group,
  isHovered,
  isFlowActor,
  isDimmed,
  onExpand,
  onHover,
}: ClusterBubbleProps) {
  const outerRef = useRef<THREE.Group>(null);
  const swarmRef = useRef<THREE.Points>(null);
  const orbitARef = useRef<THREE.Group>(null);
  const orbitBRef = useRef<THREE.Group>(null);
  const spinARef = useRef<THREE.Group>(null);
  const spinBRef = useRef<THREE.Group>(null);

  const phase = useMemo(() => {
    let sum = 0;
    for (let i = 0; i < group.id.length; i++) sum += group.id.charCodeAt(i);
    return (sum % 628) / 100;
  }, [group.id]);

  const glowTex = useMemo(() => getGlowTexture(), []);
  const color = useMemo(() => new THREE.Color(group.color), [group.color]);

  const labelEntry = useMemo(
    () =>
      getClusterLabelTexture({
        title: group.label,
        ipRange: group.ipRange,
        color: group.color,
        highlighted: isFlowActor || isHovered,
      }),
    [group.label, group.ipRange, group.color, isFlowActor, isHovered]
  );

  // Single <points> buffer geometry for inner member dots (1 draw call instead of 24!)
  const dotsPositions = useMemo(() => {
    const count = Math.min(group.memberIds.length, 28);
    const arr = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const phi = Math.acos(1 - (2 * (i + 0.5)) / count);
      const theta = Math.PI * (1 + Math.sqrt(5)) * i;
      const r = group.radius * 0.56;
      arr[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      arr[i * 3 + 1] = r * Math.cos(phi);
      arr[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
    }
    return arr;
  }, [group.memberIds.length, group.radius]);

  useFrame(({ clock }, delta) => {
    const t = clock.getElapsedTime();
    if (swarmRef.current) {
      swarmRef.current.rotation.y = t * 0.28;
    }
    if (orbitARef.current) {
      orbitARef.current.rotation.x = Math.PI * 0.36 + 0.12 * Math.sin(t * 0.32 + phase);
    }
    if (orbitBRef.current) {
      orbitBRef.current.rotation.x = -Math.PI * 0.36 - 0.12 * Math.sin(t * 0.28 + phase);
    }
    if (spinARef.current) {
      spinARef.current.rotation.z = t * (isFlowActor ? 2.1 : 1.05) + phase;
    }
    if (spinBRef.current) {
      spinBRef.current.rotation.z = -t * (isFlowActor ? 1.8 : 0.85) + phase;
    }
    if (outerRef.current) {
      const cur = outerRef.current.scale.x;
      const targetScale = isHovered || isFlowActor ? 1.09 : 1.0;
      if (Math.abs(cur - targetScale) > 0.002) {
        outerRef.current.scale.setScalar(
          THREE.MathUtils.lerp(cur, targetScale, Math.min(1, delta * 9))
        );
      }
    }
  });

  const labelH = 1.25;

  return (
    <group
      ref={outerRef}
      position={[group.position.x, group.position.y, group.position.z]}
    >
      {/* Large soft halo (no raycast) */}
      <sprite
        scale={[group.radius * 3.3, group.radius * 3.3, 1]}
        raycast={NOOP_RAYCAST}
      >
        <spriteMaterial
          map={glowTex}
          color={color}
          transparent
          opacity={isDimmed ? 0.06 : isFlowActor ? 0.56 : 0.32}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
        />
      </sprite>

      {/* Outer glass mega-bubble (only interactive target) */}
      <mesh
        geometry={UNIT_SPHERE_OUTER}
        scale={[group.radius, group.radius, group.radius]}
        onClick={(e) => {
          e.stopPropagation();
          onExpand(group.id);
        }}
        onPointerOver={(e) => {
          e.stopPropagation();
          onHover(group.id);
          document.body.style.cursor = 'pointer';
        }}
        onPointerOut={() => {
          onHover(null);
          document.body.style.cursor = 'default';
        }}
      >
        <meshPhongMaterial
          color={color}
          emissive={color}
          emissiveIntensity={isFlowActor ? 0.45 : isHovered ? 0.35 : 0.16}
          specular="#e0f2fe"
          shininess={100}
          transparent
          opacity={isDimmed ? 0.1 : isFlowActor ? 0.38 : 0.25}
          depthWrite={false}
        />
      </mesh>

      {/* Dual crossed atomic orbital tracks + orbiting electrons */}
      <group
        ref={orbitARef}
        scale={[group.radius * 1.12, group.radius * 1.12, group.radius * 1.12]}
        rotation={[Math.PI * 0.36, Math.PI * 0.14, 0]}
      >
        <mesh geometry={UNIT_ORBIT_RING} raycast={NOOP_RAYCAST}>
          <meshBasicMaterial
            color={color}
            transparent
            opacity={isDimmed ? 0.1 : isFlowActor ? 0.82 : 0.48}
            depthWrite={false}
          />
        </mesh>
        <group ref={spinARef}>
          <mesh
            geometry={UNIT_ELECTRON_SPHERE}
            position={[1, 0, 0]}
            scale={[0.72, 0.72, 0.72]}
            raycast={NOOP_RAYCAST}
          >
            <meshBasicMaterial
              color={isFlowActor ? '#ffffff' : color}
              transparent
              opacity={isDimmed ? 0.14 : 0.96}
            />
          </mesh>
          <sprite position={[1, 0, 0]} scale={[0.38, 0.38, 1]} raycast={NOOP_RAYCAST}>
            <spriteMaterial
              map={glowTex}
              color={isFlowActor ? '#ffffff' : color}
              transparent
              opacity={isDimmed ? 0.08 : isFlowActor ? 0.9 : 0.65}
              blending={THREE.AdditiveBlending}
              depthWrite={false}
            />
          </sprite>
        </group>
      </group>

      <group
        ref={orbitBRef}
        scale={[group.radius * 1.24, group.radius * 1.24, group.radius * 1.24]}
        rotation={[-Math.PI * 0.36, -Math.PI * 0.16, 0]}
      >
        <mesh geometry={UNIT_ORBIT_RING} raycast={NOOP_RAYCAST}>
          <meshBasicMaterial
            color={color}
            transparent
            opacity={isDimmed ? 0.1 : isFlowActor ? 0.78 : 0.42}
            depthWrite={false}
          />
        </mesh>
        <group ref={spinBRef}>
          <mesh
            geometry={UNIT_ELECTRON_SPHERE}
            position={[1, 0, 0]}
            scale={[0.68, 0.68, 0.68]}
            raycast={NOOP_RAYCAST}
          >
            <meshBasicMaterial
              color={isFlowActor ? '#ffffff' : '#e0f2fe'}
              transparent
              opacity={isDimmed ? 0.14 : 0.92}
            />
          </mesh>
          <sprite position={[1, 0, 0]} scale={[0.34, 0.34, 1]} raycast={NOOP_RAYCAST}>
            <spriteMaterial
              map={glowTex}
              color={color}
              transparent
              opacity={isDimmed ? 0.08 : isFlowActor ? 0.85 : 0.6}
              blending={THREE.AdditiveBlending}
              depthWrite={false}
            />
          </sprite>
        </group>
      </group>

      {/* Inner swarm rendered in ONE draw call via <points> */}
      <points ref={swarmRef} raycast={NOOP_RAYCAST}>
        <bufferGeometry>
          <bufferAttribute
            attach="attributes-position"
            count={dotsPositions.length / 3}
            array={dotsPositions}
            itemSize={3}
          />
        </bufferGeometry>
        <pointsMaterial
          map={glowTex}
          color={isFlowActor ? '#ffffff' : color}
          size={0.55}
          transparent
          opacity={isDimmed ? 0.18 : 0.95}
          alphaTest={0.05}
          sizeAttenuation
          depthWrite={false}
        />
      </points>

      {/* Clean GPU Sprite label (title + IP range only — NO "click bung" clutter) */}
      <sprite
        position={[0, group.radius + 0.95, 0]}
        scale={[labelH * labelEntry.aspect, labelH, 1]}
        raycast={NOOP_RAYCAST}
      >
        <spriteMaterial
          map={labelEntry.texture}
          transparent
          opacity={isDimmed ? 0.22 : 1}
          depthWrite={false}
          sizeAttenuation
        />
      </sprite>
    </group>
  );
});
