import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { buildTopology } from '../src/parsers/topologyBuilder';
import { FLOW_DEFINITIONS } from '../src/domain/flowDefinitions';
import { computeStepCameraFrame } from '../src/scene/positionResolver';

const cfgDir = path.resolve(process.cwd(), 'src/data/configs');
const runtimeInfo = JSON.parse(fs.readFileSync(path.join(cfgDir, 'runtime-containers.json'), 'utf8'));
const bundle = {
  inventoryOpenStack: fs.readFileSync(path.join(cfgDir, 'inventory_openstack.txt'), 'utf8'),
  globals: fs.readFileSync(path.join(cfgDir, 'globals.txt'), 'utf8'),
  inventoryCeph: fs.readFileSync(path.join(cfgDir, 'inventory_ceph.txt'), 'utf8'),
  cinder: fs.readFileSync(path.join(cfgDir, 'cinder.txt'), 'utf8'),
  kollaBundle: JSON.parse(fs.readFileSync(path.join(cfgDir, 'kolla-cinder-hosts.json'), 'utf8')),
  runtimeInfo,
};

// 1. Security check: zero unredacted secrets in src/data/configs/
const leakedTokens = ['Vb@9rA', 'Vx%7cR', 'i8oC8Lka', 'Et6b9S', '9PTmP8vKqF', 'bp9b0pbzQp'];
for (const fname of fs.readdirSync(cfgDir)) {
  const content = fs.readFileSync(path.join(cfgDir, fname), 'utf8');
  for (const tok of leakedTokens) {
    assert.equal(content.includes(tok), false, `SECURITY FAIL: Secret fragment in ${fname}`);
  }
  const passLines = content
    .split(/\r?\n/)
    .filter((l) => /(ansible_ssh_pass|ansible_become_pass|san_password|fc_fabric_password)\s*=\s*\S+/i.test(l));
  for (const pl of passLines) {
    assert.ok(pl.includes('***'), `SECURITY FAIL: Unredacted password line in ${fname}: ${pl.slice(0, 40)}`);
  }
}

// 2. Build full kolla topology
const graph = buildTopology(bundle);

// 3. Assert core & HA cluster counts
assert.equal(graph.stats.byZone.entry, 3, 'entry count');
assert.equal(graph.stats.byZone.cluster, 3, 'cluster count');
assert.equal(graph.stats.byZone.control, 3, 'control count');
assert.equal(graph.stats.byZone.network, 3, 'network count');
assert.equal(graph.stats.byZone.monitoring, 3, 'monitoring count');
assert.equal(graph.stats.byZone['ceph-mon'], 3, 'ceph-mon count');
assert.equal(graph.stats.byZone['ceph-osd'], 18, 'ceph-osd count');
assert.equal(graph.stats.byZone['san-director'], 2, 'san-director count');
assert.equal(graph.stats.sanArrayCount, 12, '12 Hitachi SAN arrays expected');
assert.equal(graph.stats.haClusterCount, 15, '15 HA compute clusters expected');
assert.equal(graph.stats.hybridCount, 14, '14 hybrid Cinder nodes expected');

// 3b. Verify runtime-containers.json truth & raw Info.txt removed
assert.equal(
  fs.existsSync(path.resolve(process.cwd(), 'kolla/Info.txt')),
  false,
  'SECURITY FAIL: kolla/Info.txt must be deleted after ingestion'
);
assert.equal(Object.keys(runtimeInfo.hosts).length, 15, '15 runtime hosts expected');
assert.equal(runtimeInfo.cephPools.length, 16, '16 Ceph pools expected');
const mon6 = graph.nodeMap['monitoring-10.211.112.6'];
assert.ok(mon6, 'monitoring-10.211.112.6 exists');
for (const svcName of ['elasticsearch', 'kibana', 'prometheus_server', 'elastalert']) {
  assert.ok(
    mon6.services.some((s) => s.name === svcName && s.enabled),
    `Monitoring .6 must show active ${svcName}`
  );
}
const net3 = graph.nodeMap['network-10.211.112.3'];
const net8 = graph.nodeMap['network-10.211.112.8'];
assert.ok(net3.services.some((s) => s.name === 'manila_share' && s.enabled), '.3 has manila_share');
assert.ok(net3.services.some((s) => s.name === 'manila_data' && s.enabled), '.3 has manila_data');
assert.equal(net8.services.some((s) => s.name === 'manila_share'), false, '.8 must NOT have manila_share');
assert.ok(
  graph.nodeMap['node-10.211.112.173'].services.some((s) => s.name === 'multipathd' && s.enabled),
  '.173 SAN node must have multipathd'
);
assert.equal(
  graph.nodeMap['node-10.211.114.40'].services.some((s) => s.name === 'multipathd'),
  false,
  '.40 Ceph node must NOT have multipathd'
);
const rmqNode = graph.nodeMap['cluster-10.211.112.2'];
assert.ok(
  rmqNode.services.some((s) => s.name.includes('rabbitmq') && s.name.includes('unhealthy')),
  '.2 rabbitmq unhealthy warning preserved'
);

// 4. Verify exact user connection patterns for both sample clusters
const hasEdge = (from: string, to: string, plane?: string) =>
  graph.edges.some(
    (e) =>
      ((e.from === from && e.to === to) || (e.from === to && e.to === from)) &&
      (!plane || e.plane === plane)
  );

// Sample Ceph cluster: CEPH03-VTCC
assert.ok(hasEdge('vip-internal', 'node-10.211.114.40', 'management'), 'Controller -> Cinder 114.40');
assert.ok(hasEdge('node-10.211.114.40', 'group-HLC-YOGA02-CEPH03-VTCC', 'management'), 'Cinder 114.40 -> Compute HA VTCC');
assert.ok(hasEdge('node-10.211.114.40', 'group-ceph-osd', 'ceph'), 'Cinder 114.40 -> Ceph OSD');
assert.ok(hasEdge('group-HLC-YOGA02-CEPH03-VTCC', 'group-ceph-osd', 'ceph'), 'Compute HA VTCC -> Ceph OSD');

// Sample SAN cluster: SAN01-VTT
assert.ok(hasEdge('vip-internal', 'node-10.211.112.173', 'management'), 'Controller -> Cinder 112.173');
assert.ok(hasEdge('node-10.211.112.173', 'group-HLC-YOGA02-SAN01-VTT', 'management'), 'Cinder 112.173 -> Compute HA SAN01');
assert.ok(hasEdge('node-10.211.112.173', 'san-director-01', 'san-mgmt'), 'Cinder 112.173 -> SAN SW 01');
assert.ok(hasEdge('node-10.211.112.173', 'san-director-02', 'san-mgmt'), 'Cinder 112.173 -> SAN SW 02');
assert.ok(hasEdge('san-director-01', 'san-array-SAN01', 'san-fc'), 'SAN SW 01 -> SAN01');
assert.ok(hasEdge('san-director-02', 'san-array-SAN01', 'san-fc'), 'SAN SW 02 -> SAN01');
assert.ok(hasEdge('group-HLC-YOGA02-SAN01-VTT', 'san-director-01', 'san-fc'), 'Compute HA SAN01 -> SAN SW 01');
assert.ok(hasEdge('group-HLC-YOGA02-SAN01-VTT', 'san-director-02', 'san-fc'), 'Compute HA SAN01 -> SAN SW 02');
assert.ok(hasEdge('group-HLC-YOGA02-SAN01-VTT', 'san-array-SAN01', 'san-hba'), 'Compute HA SAN01 -> HBA -> SAN01');

// 5. Verify ALL flows resolve cleanly
assert.ok(FLOW_DEFINITIONS.length >= 9, `Expected >= 9 flows, got ${FLOW_DEFINITIONS.length}`);
for (const flow of FLOW_DEFINITIONS) {
  for (const step of flow.steps) {
    for (const actor of step.actors) {
      assert.ok(
        graph.nodeMap[actor] || graph.groupMap[actor],
        `Flow "${flow.id}" step "${step.id}" unknown actor "${actor}"`
      );
    }
    for (const hop of step.hops) {
      assert.ok(
        graph.nodeMap[hop.from] || graph.groupMap[hop.from],
        `Flow "${flow.id}" step "${step.id}" unknown hop.from "${hop.from}"`
      );
      assert.ok(
        graph.nodeMap[hop.to] || graph.groupMap[hop.to],
        `Flow "${flow.id}" step "${step.id}" unknown hop.to "${hop.to}"`
      );
    }
  }
}

// 6. Verify dynamic auto-camera framing (with left HUD inset offset) for every step in every flow
let frameChecks = 0;
for (const flow of FLOW_DEFINITIONS) {
  for (const step of flow.steps) {
    const noInset = computeStepCameraFrame(step, graph, 'grouped', {}, 44, 1480, 820, 0);
    const frame = computeStepCameraFrame(step, graph, 'grouped', {}, 44, 1480, 820, 415);
    assert.ok(noInset && frame, `Camera frame returned null for "${flow.id}/${step.id}"`);
    assert.ok(
      frame.distance >= 13.5 && frame.distance <= 98,
      `Camera distance out of range (${frame.distance}) for "${flow.id}/${step.id}"`
    );
    assert.ok(
      frame.target[0] < noInset.target[0],
      `Camera target.x should shift left when left annotation card is open (${flow.id}/${step.id})`
    );
    for (const v of [...frame.position, ...frame.target]) {
      assert.ok(Number.isFinite(v), `Non-finite camera coord for "${flow.id}/${step.id}"`);
    }
    frameChecks++;
  }
}

console.log('FULL KOLLA TOPOLOGY VERIFICATION PASSED!');
console.log(
  `Nodes: ${graph.stats.totalNodes} | Compute+Cinder: ${graph.stats.computeNodeCount} | HA Clusters: ${graph.stats.haClusterCount} | Hybrid Cinders: ${graph.stats.hybridCount} | Hitachi SAN Arrays: ${graph.stats.sanArrayCount}`
);
console.log(`Groups: ${graph.groups.length} | Edges: ${graph.edges.length} | Flows: ${FLOW_DEFINITIONS.length} | Camera frames checked: ${frameChecks}`);
console.log('Sample clusters verified: CEPH03-VTCC & SAN01-VTT exact links OK.');
console.log(`Runtime truth verified: ${Object.keys(runtimeInfo.hosts).length} hosts, ${runtimeInfo.cephPools.length} Ceph pools, kolla/Info.txt removed.`);
console.log('Security check: 0 unredacted passwords.');
