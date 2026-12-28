import type { CameraPresetKey, Vec3 } from './types';

export interface CameraPreset {
  key: CameraPresetKey;
  label: string;
  position: [number, number, number];
  target: [number, number, number];
}

export const CAMERA_PRESETS: Record<CameraPresetKey, CameraPreset> = {
  overview: {
    key: 'overview',
    label: 'Toàn cụm',
    position: [6, 4.5, 62],
    target: [6, -1.5, 0],
  },
  'sample-2': {
    key: 'sample-2',
    label: 'Mẫu 2 cụm',
    position: [0, 3.5, 44],
    target: [0, -1.0, 2],
  },
  'control-cluster': {
    key: 'control-cluster',
    label: 'Control & Cluster',
    position: [0, 17.5, 24],
    target: [0, 12.2, 0],
  },
  'ceph-stack': {
    key: 'ceph-stack',
    label: 'Cụm Ceph',
    position: [-15, -1.5, 30],
    target: [-13, -4.5, 1.5],
  },
  'hitachi-san': {
    key: 'hitachi-san',
    label: '12 Hitachi SAN',
    position: [22, -4.0, 44],
    target: [20, -6.0, 0],
  },
  'hybrid-nodes': {
    key: 'hybrid-nodes',
    label: '14 Cinder Nodes',
    position: [6, 8.0, 44],
    target: [8, 4.2, 2.5],
  },
};

export function compactClusterPositions(count: number, center: Vec3, radius: number): Vec3[] {
  const result: Vec3[] = [];
  if (count === 0) return result;
  const cols = Math.ceil(Math.sqrt(count * 1.35));
  const rows = Math.ceil(count / cols);
  const spacing = Math.min(1.15, Math.max(0.76, (radius * 2.15) / Math.max(cols, 1)));

  for (let i = 0; i < count; i++) {
    const r = Math.floor(i / cols);
    const c = i % cols;
    const inRow = r === rows - 1 ? count - r * cols : cols;
    const x = center.x + (c - (inRow - 1) / 2) * spacing;
    const y = center.y + ((rows - 1) / 2 - r) * spacing * 0.88;
    const zOffset = ((i % 3) - 1) * 0.85;
    result.push({
      x: Number(x.toFixed(2)),
      y: Number(y.toFixed(2)),
      z: Number((center.z + zOffset).toFixed(2)),
    });
  }
  return result;
}

export const LAYOUT_ANCHORS = {
  client: { x: 0, y: 19.2, z: 5.0 } as Vec3,
  vipExternal: { x: -4.2, y: 16.0, z: 4.0 } as Vec3,
  vipInternal: { x: 4.2, y: 16.0, z: 4.0 } as Vec3,
  clusterArc: [
    { x: -4.2, y: 12.2, z: 4.2 },
    { x: 0, y: 12.6, z: 4.8 },
    { x: 4.2, y: 12.2, z: 4.2 },
  ] as Vec3[],
  controlArc: [
    { x: -4.5, y: 10.4, z: -2.2 },
    { x: 0, y: 10.8, z: -2.9 },
    { x: 4.5, y: 10.4, z: -2.2 },
  ] as Vec3[],
  networkWing: [
    { x: -16.2, y: 11.2, z: 2.0 },
    { x: -17.6, y: 11.2, z: -1.0 },
    { x: -16.2, y: 11.2, z: -4.0 },
  ] as Vec3[],
  monitoringWing: [
    { x: 16.2, y: 11.2, z: 2.0 },
    { x: 17.6, y: 11.2, z: -1.0 },
    { x: 16.2, y: 11.2, z: -4.0 },
  ] as Vec3[],
  cephMonArc: [
    { x: -17.2, y: -9.8, z: 3.4 },
    { x: -13.2, y: -9.8, z: 4.2 },
    { x: -9.2, y: -9.8, z: 3.4 },
  ] as Vec3[],
  groupCephOsd: { x: -13.2, y: -16.6, z: 0.4 } as Vec3,
  sanDirectors: [
    { x: 12.2, y: -9.6, z: 5.2 },
    { x: 23.2, y: -9.6, z: 5.2 },
  ] as Vec3[],
};

export const SAMPLE_2_CEPH_CINDER = '10.211.114.40';
export const SAMPLE_2_CEPH_CLUSTER = 'HLC-YOGA02-CEPH03-VTCC';
export const SAMPLE_2_SAN_CINDER = '10.211.112.173';
export const SAMPLE_2_SAN_CLUSTER = 'HLC-YOGA02-SAN01-VTT';
