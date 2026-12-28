import { SAMPLE_2_CEPH_CLUSTER, SAMPLE_2_SAN_CLUSTER } from '../domain/layoutEngine';
import type { ClusterGroup, ClusterScopeFilter, TopologyEdge, TopologyNode, ZoneHullSpec } from '../domain/types';

export function isClusterTagVisible(
  tag: string | undefined,
  family: string | undefined,
  scope: ClusterScopeFilter
): boolean {
  if (scope === 'all') return true;
  if (family === 'core') return true;

  if (scope === 'sample-2') {
    if (family === 'storage-ceph' || family === 'storage-san') return true;
    return tag === SAMPLE_2_CEPH_CLUSTER || tag === SAMPLE_2_SAN_CLUSTER;
  }

  if (scope === 'ceph-all') {
    return family === 'ceph' || family === 'storage-ceph';
  }

  if (scope === 'san-vtt') {
    return family === 'san-vtt' || family === 'storage-san';
  }

  if (scope === 'san-vtn') {
    return family === 'san-vtn' || family === 'storage-san';
  }

  // Specific HA cluster name selected
  if (tag === scope) return true;
  if (scope.includes('CEPH') && family === 'storage-ceph') return true;
  if (scope.includes('SAN') && family === 'storage-san') return true;
  return false;
}

export function isNodeInScope(
  node: TopologyNode,
  scope: ClusterScopeFilter,
  forceIncludeIds?: Set<string>
): boolean {
  if (forceIncludeIds && forceIncludeIds.has(node.id)) return true;
  if (scope === 'all') return true;
  if (node.clusterFamily === 'core') return true;

  // Brocade SAN switches always stay visible when any SAN cluster is in scope
  if (node.zone === 'san-director') {
    return scope !== 'ceph-all' && !scope.includes('CEPH');
  }
  // Ceph MON/OSD stay visible when any Ceph cluster is in scope
  if (node.zone === 'ceph-mon' || node.zone === 'ceph-osd') {
    return scope === 'sample-2' || scope === 'ceph-all' || scope.includes('CEPH');
  }

  // Hybrid node shared by multiple Ceph clusters (e.g. 10.211.113.229)
  if (node.clusterTags && node.clusterTags.length > 0) {
    return node.clusterTags.some((t) => isClusterTagVisible(t, node.clusterFamily, scope));
  }

  return isClusterTagVisible(node.clusterTag, node.clusterFamily, scope);
}

export function isGroupInScope(
  group: ClusterGroup,
  scope: ClusterScopeFilter,
  forceIncludeIds?: Set<string>
): boolean {
  if (forceIncludeIds && forceIncludeIds.has(group.id)) return true;
  if (scope === 'all') return true;
  if (group.zone === 'ceph-osd') {
    return scope === 'sample-2' || scope === 'ceph-all' || scope.includes('CEPH');
  }
  return isClusterTagVisible(group.clusterTag, group.clusterFamily, scope);
}

export function isEdgeInScope(
  edge: TopologyEdge,
  scope: ClusterScopeFilter,
  visibleNodeOrGroupIds: Set<string>
): boolean {
  if (!visibleNodeOrGroupIds.has(edge.from) || !visibleNodeOrGroupIds.has(edge.to)) {
    return false;
  }
  if (scope === 'all') return true;
  if (!edge.clusterTag) return true;
  if (scope === 'sample-2') {
    return edge.clusterTag === SAMPLE_2_CEPH_CLUSTER || edge.clusterTag === SAMPLE_2_SAN_CLUSTER;
  }
  if (scope === 'ceph-all') return edge.clusterTag.includes('CEPH');
  if (scope === 'san-vtt') return edge.clusterTag.includes('SAN') && edge.clusterTag.includes('VTT');
  if (scope === 'san-vtn') return edge.clusterTag.includes('SAN') && edge.clusterTag.includes('VTN');
  return edge.clusterTag === scope;
}

export function isHullInScope(hull: ZoneHullSpec, scope: ClusterScopeFilter): boolean {
  if (scope === 'all') return true;
  if (hull.clusterFamily === 'core') return true;
  if (scope === 'sample-2') return true;
  if (scope === 'ceph-all') return hull.clusterFamily === 'ceph' || hull.clusterFamily === 'storage-ceph';
  if (scope === 'san-vtt' || scope === 'san-vtn') {
    return hull.clusterFamily === 'storage-san';
  }
  if (scope.includes('CEPH')) return hull.clusterFamily === 'ceph' || hull.clusterFamily === 'storage-ceph';
  if (scope.includes('SAN')) return hull.clusterFamily === 'storage-san';
  return true;
}
