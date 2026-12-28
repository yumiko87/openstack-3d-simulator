import inventoryOpenStackRaw from './configs/inventory_openstack.txt?raw';
import globalsRaw from './configs/globals.txt?raw';
import inventoryCephRaw from './configs/inventory_ceph.txt?raw';
import cinderRaw from './configs/cinder.txt?raw';
import kollaBundle from './configs/kolla-cinder-hosts.json';
import runtimeInfo from './configs/runtime-containers.json';
import type { ParsedRuntimeInfo } from '../parsers/runtimeInfoParser';

export interface KollaCephConf {
  fsid: string;
  monIps: string[];
  monNames: string[];
  publicNetwork: string;
  clusterNetwork: string;
}

export interface KollaNovaComputeConf {
  reservedHostMemoryMb: number;
  cpuAllocationRatio: number;
  ramAllocationRatio: number;
  imagesRbdPool: string;
  liveMigrationAutoConverge: boolean;
  liveMigrationTimeout: number;
}

export interface KollaCinderHostEntry {
  cinderConf: string;
  cinderBackupConf?: string;
}

export interface KollaBundle {
  cephConf: KollaCephConf;
  novaComputeConf: KollaNovaComputeConf;
  cinderHosts: Record<string, KollaCinderHostEntry>;
}

export const RAW_CONFIGS = {
  inventoryOpenStack: inventoryOpenStackRaw,
  globals: globalsRaw,
  inventoryCeph: inventoryCephRaw,
  cinder: cinderRaw,
  kollaBundle: kollaBundle as KollaBundle,
  runtimeInfo: runtimeInfo as ParsedRuntimeInfo,
};
