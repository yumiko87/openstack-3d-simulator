import { memo, useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import type { TopologyNode } from '../domain/types';
import { NOOP_RAYCAST } from './geometries';
import { getSimplePillTexture } from './textures';

interface InstancedWorkerBubblesProps {
  nodes: TopologyNode[];
  selectedNodeId: string | null;
  hoveredNodeId: string | null;
  activeActorIds: Set<string>;
  searchMatchIds: Set<string>;
  isFlowVisualActive: boolean;
  onSelect: (id: string) => void;
  onHover: (id: string | null) => void;
}

/**
 * High-performance InstancedMesh renderer for hundreds of bulk worker nodes (up to ~550+ IPs)
 * with GPU sprite labels on hover/select/match (zero DOM overlays).
 */
export const InstancedWorkerBubbles = memo(function InstancedWorkerBubbles({
  nodes,
  selectedNodeId,
  hoveredNodeId,
  activeActorIds,
  searchMatchIds,
  isFlowVisualActive,
  onSelect,
  onHover,
}: InstancedWorkerBubblesProps) {
  const outerRef = useRef<THREE.InstancedMesh>(null);
  const coreRef = useRef<THREE.InstancedMesh>(null);

  const dummy = useMemo(() => new THREE.Object3D(), []);
  const tempColor = useMemo(() => new THREE.Color(), []);

  useEffect(() => {
    const outer = outerRef.current;
    const core = coreRef.current;
    if (!outer || !core) return;

    nodes.forEach((node, idx) => {
      const isHighlighted =
        node.id === selectedNodeId ||
        node.id === hoveredNodeId ||
        activeActorIds.has(node.id) ||
        searchMatchIds.has(node.id);
      const isDimmed = isFlowVisualActive && !isHighlighted;

      const scale = node.radius * (isHighlighted ? 1.55 : isDimmed ? 0.72 : 1.0);
      dummy.position.set(node.position.x, node.position.y, node.position.z);
      dummy.scale.setScalar(scale);
      dummy.updateMatrix();
      outer.setMatrixAt(idx, dummy.matrix);

      dummy.scale.setScalar(scale * 0.44);
      dummy.updateMatrix();
      core.setMatrixAt(idx, dummy.matrix);

      tempColor.set(isHighlighted ? '#ffffff' : node.color);
      if (isDimmed) tempColor.multiplyScalar(0.28);
      outer.setColorAt(idx, tempColor);

      tempColor.set(isHighlighted ? '#38bdf8' : node.color);
      if (isDimmed) tempColor.multiplyScalar(0.25);
      core.setColorAt(idx, tempColor);
    });

    outer.instanceMatrix.needsUpdate = true;
    core.instanceMatrix.needsUpdate = true;
    if (outer.instanceColor) outer.instanceColor.needsUpdate = true;
    if (core.instanceColor) core.instanceColor.needsUpdate = true;
  }, [
    nodes,
    selectedNodeId,
    hoveredNodeId,
    activeActorIds,
    searchMatchIds,
    isFlowVisualActive,
    dummy,
    tempColor,
  ]);

  const labelNodes = useMemo(
    () =>
      nodes
        .filter(
          (n) =>
            n.id === selectedNodeId ||
            n.id === hoveredNodeId ||
            activeActorIds.has(n.id) ||
            searchMatchIds.has(n.id)
        )
        .slice(0, 12)
        .map((n) => ({
          node: n,
          entry: getSimplePillTexture(n.ip, n.id === selectedNodeId ? '#67e8f9' : n.color),
        })),
    [nodes, selectedNodeId, hoveredNodeId, activeActorIds, searchMatchIds]
  );

  if (nodes.length === 0) return null;

  return (
    <group>
      <instancedMesh
        key={`outer-${nodes.length}`}
        ref={outerRef}
        args={[undefined, undefined, nodes.length]}
        onClick={(e) => {
          e.stopPropagation();
          if (e.instanceId !== undefined && nodes[e.instanceId]) {
            onSelect(nodes[e.instanceId].id);
          }
        }}
        onPointerOver={(e) => {
          e.stopPropagation();
          if (e.instanceId !== undefined && nodes[e.instanceId]) {
            onHover(nodes[e.instanceId].id);
            document.body.style.cursor = 'pointer';
          }
        }}
        onPointerOut={() => {
          onHover(null);
          document.body.style.cursor = 'default';
        }}
      >
        <sphereGeometry args={[1, 10, 10]} />
        <meshStandardMaterial
          transparent
          opacity={0.44}
          roughness={0.22}
          metalness={0.12}
          depthWrite={false}
        />
      </instancedMesh>

      <instancedMesh
        key={`core-${nodes.length}`}
        ref={coreRef}
        args={[undefined, undefined, nodes.length]}
        raycast={NOOP_RAYCAST}
      >
        <sphereGeometry args={[1, 8, 8]} />
        <meshBasicMaterial transparent opacity={0.9} />
      </instancedMesh>

      {labelNodes.map(({ node, entry }) => {
        const lh = 0.68;
        return (
          <sprite
            key={node.id}
            position={[node.position.x, node.position.y + node.radius + 0.65, node.position.z]}
            scale={[lh * entry.aspect, lh, 1]}
            raycast={NOOP_RAYCAST}
          >
            <spriteMaterial map={entry.texture} transparent depthWrite={false} sizeAttenuation />
          </sprite>
        );
      })}
    </group>
  );
});
