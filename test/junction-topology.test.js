import assert from 'node:assert/strict';
import test from 'node:test';
import { buildBidirectedGraph } from '../src/core/bidirected-graph.js';
import { parseGFA } from '../src/core/gfa-parser.js';
import { buildJunctionTopology, endpointKey } from '../src/layout/junction-topology.js';

const cases = [
  { from: '+', to: '+', sourceKind: 'end', targetKind: 'start' },
  { from: '+', to: '-', sourceKind: 'end', targetKind: 'end' },
  { from: '-', to: '+', sourceKind: 'start', targetKind: 'start' },
  { from: '-', to: '-', sourceKind: 'start', targetKind: 'end' }
];

for (const scenario of cases) {
  test(`junction topology maps ${scenario.from}${scenario.to} biological ports`, () => {
    const graph = buildBidirectedGraph(parseGFA(`S\tA\tAAAA\nS\tB\tCCCC\nL\tA\t${scenario.from}\tB\t${scenario.to}\t1M`));
    const topology = buildJunctionTopology(graph);
    const source = topology.junctionByEndpoint[endpointKey('A', scenario.sourceKind)];
    const target = topology.junctionByEndpoint[endpointKey('B', scenario.targetKind)];
    assert.equal(source, target);
    assert.notEqual(source, topology.junctionByEndpoint[endpointKey('A', scenario.sourceKind === 'start' ? 'end' : 'start')]);
    assert.notEqual(target, topology.junctionByEndpoint[endpointKey('B', scenario.targetKind === 'start' ? 'end' : 'start')]);
  });
}
