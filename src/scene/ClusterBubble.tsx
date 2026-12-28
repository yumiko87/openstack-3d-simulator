import { memo, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import type { ClusterGroup } from '../domain/types';
import { NOOP_RAYCAST, UNIT_SPHERE_OUTER } from './geometries';
import { getClusterLabelTexture, getGlowTexture } from './textures';

interface ClusterBubbleProps {
  group: ClusterGroup;
  isFlowActor: boolean;
  isDimmed: boolean;
  onExpand: (groupId: string) => void;
}

/**
 * Lightweight collapsed cluster mega-bubble.
 * Dual atomic orbital rings & orbiting electrons are batched inside AtomicOrbitsInstanced.
 * Hover uses a local ref so pointer motion causes ZERO React re-renders.
 */
export const ClusterBubble = memo(function ClusterBubble({
  group,
  isFlowActor,
  isDimmed,
  onExpand,
}: ClusterBubbleProps) {
  const outerRef = useRef<THREE.Group>(null);
  const swarmRef = useRef<THREE.Points>(null);
  const hoveredRef = useRef(false);

  const glowTex = useMemo(() => getGlowTexture(), []);
  const color = useMemo(() => new THREE.Color(group.color), [group.color]);

  const labelEntry = useMemo(
    () =>
      getClusterLabelTexture({
        title: group.label,
        ipRange: group.ipRange,
        color: group.color,
        highlighted: isFlowActor,
      }),
    [group.label, group.ipRange, group.color, isFlowActor]
  );

  // Single <points> buffer geometry for inner member dots (1 draw call instead of 24!)
  const dotsPositions = useMemo(() => {
    const count = Math.min(group.memberIds.length, 24);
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
    if (swarmRef.current) {
      swarmRef.current.rotation.y = clock.getElapsedTime() * 0.28;
    }
    if (outerRef.current) {
      const cur = outerRef.current.scale.x;
      const targetScale = hoveredRef.current || isFlowActor ? 1.09 : 1.0;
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
      {/* Soft additive halo (tightened scale for less fill-rate overdraw) */}
      <sprite
        scale={[group.radius * 2.6, group.radius * 2.6, 1]}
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
          hoveredRef.current = true;
          document.body.style.cursor = 'pointer';
        }}
        onPointerOut={() => {
          hoveredRef.current = false;
          document.body.style.cursor = 'default';
        }}
      >
        <meshPhongMaterial
          color={color}
          emissive={color}
          emissiveIntensity={isFlowActor ? 0.45 : 0.18}
          specular="#e0f2fe"
          shininess={100}
          transparent
          opacity={isDimmed ? 0.1 : isFlowActor ? 0.38 : 0.25}
          depthWrite={false}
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

      {/* Clean GPU Sprite label (title + IP range only) */}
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
