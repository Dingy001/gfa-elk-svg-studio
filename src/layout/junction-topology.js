class UnionFind {
  constructor(keys) {
    this.parent = new Map(keys.map((key) => [key, key]));
  }

  find(key) {
    const parent = this.parent.get(key);
    if (parent === key) return key;
    const root = this.find(parent);
    this.parent.set(key, root);
    return root;
  }

  union(first, second) {
    const firstRoot = this.find(first);
    const secondRoot = this.find(second);
    if (firstRoot === secondRoot) return;
    const [keep, merge] = [firstRoot, secondRoot].sort();
    this.parent.set(merge, keep);
  }
}

export const endpointKey = (segmentId, kind) => JSON.stringify([segmentId, kind]);
export const sourceEndpointKind = (orientation) => orientation === '+' ? 'end' : 'start';
export const targetEndpointKind = (orientation) => orientation === '+' ? 'start' : 'end';

export function buildJunctionTopology(graph) {
  const endpointKeys = graph.segments.flatMap((segment) => [endpointKey(segment.id, 'start'), endpointKey(segment.id, 'end')]);
  const union = new UnionFind(endpointKeys);
  const physicalLinks = graph.edgePairs.map((physical) => {
    const edge = physical.forwardEdge;
    const sourceEndpoint = endpointKey(edge.fromSegment, sourceEndpointKind(edge.fromOrientation));
    const targetEndpoint = endpointKey(edge.toSegment, targetEndpointKind(edge.toOrientation));
    union.union(sourceEndpoint, targetEndpoint);
    return { pairId: physical.id, sourceEndpoint, targetEndpoint };
  });

  const groups = new Map();
  for (const key of endpointKeys) {
    const root = union.find(key);
    if (!groups.has(root)) groups.set(root, []);
    groups.get(root).push(key);
  }
  const sortedGroups = [...groups.values()].map((members) => members.sort()).sort((a, b) => a[0].localeCompare(b[0]));
  const junctions = sortedGroups.map((endpointMembers, index) => ({ id: `junction:${index + 1}`, endpointKeys: endpointMembers }));
  const junctionByEndpoint = {};
  for (const junction of junctions) {
    for (const key of junction.endpointKeys) junctionByEndpoint[key] = junction.id;
  }
  const segments = graph.segments.map((segment) => {
    const startEndpoint = endpointKey(segment.id, 'start');
    const endEndpoint = endpointKey(segment.id, 'end');
    return {
      segmentId: segment.id,
      startEndpoint,
      endEndpoint,
      startJunction: junctionByEndpoint[startEndpoint],
      endJunction: junctionByEndpoint[endEndpoint]
    };
  });
  return { junctions, junctionByEndpoint, segments, physicalLinks };
}
