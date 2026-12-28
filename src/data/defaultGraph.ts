import { buildTopology } from '../parsers/topologyBuilder';
import { RAW_CONFIGS } from './rawConfigs';

export function buildDefaultTopology() {
  return buildTopology(RAW_CONFIGS);
}
