import { memo, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import type { ClusterGroup } from '../domain/types';
import { NOOP_RAYCAST, UNIT_SPHERE_OUTER, UNIT_TORUS_RING } from './geometries';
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
  const ringRef = useRef<THREE.Mesh>(null);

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
    if (ringRef.current) {
      ringRef.current.rotation.z = t * 0.32;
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

      {/* Equatorial ring */}
      <mesh
        ref={ringRef}
        geometry={UNIT_TORUS_RING}
        scale={[group.radius * 1.08, group.radius * 1.08, group.radius * 1.08]}
        rotation={[Math.PI * 0.48, 0, 0]}
        raycast={NOOP_RAYCAST}
      >
        <meshBasicMaterial
          color={color}
          transparent
          opacity={isDimmed ? 0.12 : 0.58}
        />
      </mesh>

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
