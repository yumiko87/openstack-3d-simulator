import { memo, useMemo } from 'react';
import { useTopologyStore } from '../store/useTopologyStore';
import { NOOP_RAYCAST } from './geometries';
import { isHullInScope } from './scopeFilter';
import { getZoneHeaderTexture } from './textures';

export const ZoneHulls = memo(function ZoneHulls() {
  const zoneHulls = useTopologyStore((s) => s.graph.zoneHulls);
  const clusterScope = useTopologyStore((s) => s.clusterScope);

  const visibleHeaders = useMemo(
    () =>
      zoneHulls
        .filter((h) => isHullInScope(h, clusterScope))
        .map((h) => {
          const [, ht, d] = h.size;
          const yBottom = h.center.y - ht / 2;
          return {
            id: h.id,
            position: [h.center.x, yBottom + 0.25, h.center.z + d / 2 + 0.4] as [
              number,
              number,
              number,
            ],
            entry: getZoneHeaderTexture({
              label: h.label,
              subtitle: h.subtitle,
              color: h.color,
            }),
          };
        }),
    [zoneHulls, clusterScope]
  );

  const h = 1.45;
  return (
    <group>
      {visibleHeaders.map((item) => (
        <sprite
          key={item.id}
          position={item.position}
          scale={[h * item.entry.aspect, h, 1]}
          raycast={NOOP_RAYCAST}
        >
          <spriteMaterial
            map={item.entry.texture}
            transparent
            opacity={0.85}
            depthWrite={false}
            sizeAttenuation
          />
        </sprite>
      ))}
    </group>
  );
});
