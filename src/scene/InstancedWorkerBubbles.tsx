import { memo, useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import type { TopologyNode } from '../domain/types';
import {
  NOOP_RAYCAST,
  UNIT_SPHERE_WORKER,
  UNIT_SPHERE_WORKER_CORE,
} from './geometries';
import { getSimplePillTexture } from './textures';

interface InstancedWorkerBubblesProps {
  nodes: TopologyNode[];
  selectedNodeId: string | null;
  activeActorIds: Set<string>;
  searchMatchIds: Set<string>;
  isFlowVisualActive: boolean;
  onSelect: (id: string) => void;
}

const _dummy = new THREE.Object3D();
const _tempColor = new THREE.Color();

/**
 * High-performance InstancedMesh renderer for hundreds of bulk worker nodes (up to ~550+ IPs).
 * Hover state is kept local strictly to show one IP pill sprite — it NEVER triggers
 * a full 550-node matrix/color buffer rebuild or parent SceneContent re-render.
 */
export const InstancedWorkerBubbles = memo(function InstancedWorkerBubbles({
  nodes,
  selectedNodeId,
  activeActorIds,
  searchMatchIds,
  isFlowVisualActive,
  onSelect,
}: InstancedWorkerBubblesProps) {
  const outerRef = useRef<THREE.InstancedMesh>(null);
  const coreRef = useRef<THREE.InstancedMesh>(null);
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  useEffect(() => {
    const outer = outerRef.current;
    const core = coreRef.current;
    if (!outer || !core) return;

    nodes.forEach((node, idx) => {
      const isHighlighted =
        node.id === selectedNodeId ||
        activeActorIds.has(node.id) ||
        searchMatchIds.has(node.id);
      const isDimmed = isFlowVisualActive && !isHighlighted;

      const scale = node.radius * (isHighlighted ? 1.55 : isDimmed ? 0.72 : 1.0);
      _dummy.position.set(node.position.x, node.position.y, node.position.z);
      _dummy.scale.setScalar(scale);
      _dummy.updateMatrix();
      outer.setMatrixAt(idx, _dummy.matrix);

      _dummy.scale.setScalar(scale * 0.44);
      _dummy.updateMatrix();
      core.setMatrixAt(idx, _dummy.matrix);

      _tempColor.set(isHighlighted ? '#ffffff' : node.color);
      if (isDimmed) _tempColor.multiplyScalar(0.28);
      outer.setColorAt(idx, _tempColor);

      _tempColor.set(isHighlighted ? '#38bdf8' : node.color);
      if (isDimmed) _tempColor.multiplyScalar(0.25);
      core.setColorAt(idx, _tempColor);
    });

    outer.instanceMatrix.needsUpdate = true;
    core.instanceMatrix.needsUpdate = true;
    if (outer.instanceColor) outer.instanceColor.needsUpdate = true;
    if (core.instanceColor) core.instanceColor.needsUpdate = true;
  }, [nodes, selectedNodeId, activeActorIds, searchMatchIds, isFlowVisualActive]);

  const labelNodes = useMemo(() => {
    const picked: TopologyNode[] = [];
    const seen = new Set<string>();
    const add = (n: TopologyNode) => {
      if (seen.has(n.id) || picked.length >= 12) return;
      seen.add(n.id);
      picked.push(n);
    };
    if (hoveredIdx !== null && nodes[hoveredIdx]) add(nodes[hoveredIdx]);
    for (const n of nodes) {
      if (
        n.id === selectedNodeId ||
        activeActorIds.has(n.id) ||
        searchMatchIds.has(n.id)
      ) {
        add(n);
      }
    }
    return picked.map((n) => ({
      node: n,
      entry: getSimplePillTexture(n.ip, n.id === selectedNodeId ? '#67e8f9' : n.color),
    }));
  }, [nodes, hoveredIdx, selectedNodeId, activeActorIds, searchMatchIds]);

  if (nodes.length === 0) return null;

  return (
    <group>
      <instancedMesh
        key={`outer-${nodes.length}`}
        ref={outerRef}
        args={[UNIT_SPHERE_WORKER, undefined, nodes.length]}
        onClick={(e) => {
          e.stopPropagation();
          if (e.instanceId !== undefined && nodes[e.instanceId]) {
            onSelect(nodes[e.instanceId].id);
          }
        }}
        onPointerOver={(e) => {
          e.stopPropagation();
          if (e.instanceId !== undefined && nodes[e.instanceId]) {
            setHoveredIdx(e.instanceId);
            document.body.style.cursor = 'pointer';
          }
        }}
        onPointerOut={() => {
          setHoveredIdx(null);
          document.body.style.cursor = 'default';
        }}
      >
        <meshLambertMaterial transparent opacity={0.44} depthWrite={false} />
      </instancedMesh>

      <instancedMesh
        key={`core-${nodes.length}`}
        ref={coreRef}
        args={[UNIT_SPHERE_WORKER_CORE, undefined, nodes.length]}
        raycast={NOOP_RAYCAST}
      >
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
