import { memo, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import type { TopologyNode } from '../domain/types';
import {
  NOOP_RAYCAST,
  UNIT_RIPPLE_RING,
  UNIT_SPHERE_CORE,
  UNIT_SPHERE_OUTER,
  UNIT_TORUS_RING,
} from './geometries';
import { getGlowTexture, getNodeLabelTexture } from './textures';

interface BubbleNodeProps {
  node: TopologyNode;
  isSelected: boolean;
  isHovered: boolean;
  isSearchMatch: boolean;
  isFlowActor: boolean;
  isDimmed: boolean;
  onSelect: (id: string) => void;
  onHover: (id: string | null) => void;
}

export const BubbleNode = memo(function BubbleNode({
  node,
  isSelected,
  isHovered,
  isSearchMatch,
  isFlowActor,
  isDimmed,
  onSelect,
  onHover,
}: BubbleNodeProps) {
  const groupRef = useRef<THREE.Group>(null);
  const ringARef = useRef<THREE.Mesh>(null);
  const ringBRef = useRef<THREE.Mesh>(null);
  const pulseRef = useRef<THREE.Mesh>(null);

  const glowTex = useMemo(() => getGlowTexture(), []);
  const primaryColor = useMemo(() => new THREE.Color(node.color), [node.color]);
  const secondaryColor = useMemo(
    () => new THREE.Color(node.secondaryColor ?? node.color),
    [node.secondaryColor, node.color]
  );

  const phase = useMemo(() => {
    let sum = 0;
    for (let i = 0; i < node.id.length; i++) sum += node.id.charCodeAt(i);
    return (sum % 628) / 100;
  }, [node.id]);

  const highlighted = isSelected || isHovered || isSearchMatch || isFlowActor;
  const showLabel = node.isHero || highlighted;

  const displayTitle =
    node.id === 'client' || node.zone === 'san-array' || node.zone === 'san-director'
      ? node.shortLabel
      : node.ip;

  const labelEntry = useMemo(
    () =>
      showLabel
        ? getNodeLabelTexture({
            title: displayTitle,
            badges: node.roleBadges,
            accentColor: node.color,
            isHybrid: node.isHybrid,
            highlighted,
          })
        : null,
    [showLabel, displayTitle, node.roleBadges, node.color, node.isHybrid, highlighted]
  );

  const targetScale =
    isSelected || isFlowActor ? 1.18 : isHovered || isSearchMatch ? 1.12 : 1.0;

  useFrame(({ clock }, delta) => {
    const t = clock.getElapsedTime();
    if (groupRef.current) {
      const cur = groupRef.current.scale.x;
      const breath = isFlowActor ? Math.sin(t * 5.0 + phase) * 0.045 : 0;
      const goal = targetScale + breath;
      if (Math.abs(cur - goal) > 0.002) {
        groupRef.current.scale.setScalar(
          THREE.MathUtils.lerp(cur, goal, Math.min(1, delta * 9))
        );
      }
    }

    if (ringARef.current) {
      ringARef.current.rotation.z = t * 0.65 + phase;
      ringARef.current.rotation.x = Math.PI * 0.36;
    }
    if (ringBRef.current) {
      ringBRef.current.rotation.z = -t * 0.5 + phase;
      ringBRef.current.rotation.y = Math.PI * 0.28;
    }

    if (pulseRef.current && (isFlowActor || isSelected)) {
      const cycle = (t * 0.9 + phase) % 1;
      pulseRef.current.scale.setScalar(node.radius * (1.0 + cycle * 1.45));
      const mat = pulseRef.current.material as THREE.MeshBasicMaterial;
      mat.opacity = (1 - cycle) * 0.55;
    }
  });

  const bubbleOpacity = isDimmed ? 0.14 : isFlowActor || isSelected ? 0.54 : node.isHero ? 0.38 : 0.3;
  const coreOpacity = isDimmed ? 0.18 : isFlowActor || isSelected ? 1.0 : 0.88;
  const haloOpacity = isDimmed ? 0.06 : isFlowActor || isSelected ? 0.72 : node.isHybrid ? 0.5 : 0.28;
  const labelH = node.isHybrid ? 1.25 : 0.98;

  return (
    <group
      ref={groupRef}
      position={[node.position.x, node.position.y, node.position.z]}
    >
      {/* Additive halo sprite (no raycast) */}
      <sprite
        scale={[node.radius * 3.6, node.radius * 3.6, 1]}
        raycast={NOOP_RAYCAST}
      >
        <spriteMaterial
          map={glowTex}
          color={primaryColor}
          transparent
          opacity={haloOpacity}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
        />
      </sprite>

      {/* Outer glossy glass bubble (ONLY interactive raycast target) */}
      <mesh
        geometry={UNIT_SPHERE_OUTER}
        scale={[node.radius, node.radius, node.radius]}
        onClick={(e) => {
          e.stopPropagation();
          onSelect(node.id);
        }}
        onPointerOver={(e) => {
          e.stopPropagation();
          onHover(node.id);
          document.body.style.cursor = 'pointer';
        }}
        onPointerOut={() => {
          onHover(null);
          document.body.style.cursor = 'default';
        }}
      >
        <meshPhongMaterial
          color={primaryColor}
          emissive={primaryColor}
          emissiveIntensity={isFlowActor || isSelected ? 0.6 : isSearchMatch ? 0.45 : 0.22}
          specular="#e0f2fe"
          shininess={110}
          transparent
          opacity={bubbleOpacity}
          depthWrite={false}
        />
      </mesh>

      {/* Inner luminous core */}
      <mesh
        geometry={UNIT_SPHERE_CORE}
        scale={[node.radius * 0.42, node.radius * 0.42, node.radius * 0.42]}
        raycast={NOOP_RAYCAST}
      >
        <meshBasicMaterial
          color={isFlowActor ? '#ffffff' : primaryColor}
          transparent
          opacity={coreOpacity}
        />
      </mesh>

      {/* Dual orbital rings for Hybrid multi-role nodes */}
      {node.isHybrid && (
        <>
          <mesh
            ref={ringARef}
            geometry={UNIT_TORUS_RING}
            scale={[node.radius * 1.28, node.radius * 1.28, node.radius * 1.28]}
            raycast={NOOP_RAYCAST}
          >
            <meshBasicMaterial
              color={primaryColor}
              transparent
              opacity={isDimmed ? 0.14 : 0.9}
            />
          </mesh>
          <mesh
            ref={ringBRef}
            geometry={UNIT_TORUS_RING}
            scale={[node.radius * 1.48, node.radius * 1.48, node.radius * 1.48]}
            raycast={NOOP_RAYCAST}
          >
            <meshBasicMaterial
              color={secondaryColor}
              transparent
              opacity={isDimmed ? 0.14 : 0.92}
            />
          </mesh>
        </>
      )}

      {/* Expanding ripple ring when selected or active in flow */}
      {(isFlowActor || isSelected) && (
        <mesh
          ref={pulseRef}
          geometry={UNIT_RIPPLE_RING}
          rotation={[-Math.PI / 2, 0, 0]}
          raycast={NOOP_RAYCAST}
        >
          <meshBasicMaterial
            color={isFlowActor ? '#38bdf8' : primaryColor}
            transparent
            opacity={0.5}
            side={THREE.DoubleSide}
            depthWrite={false}
          />
        </mesh>
      )}

      {/* GPU Sprite Label (zero DOM/CSS overhead during 3D rotation!) */}
      {labelEntry && (
        <sprite
          position={[0, node.radius + (node.isHybrid ? 1.05 : 0.78), 0]}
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
      )}
    </group>
  );
});
