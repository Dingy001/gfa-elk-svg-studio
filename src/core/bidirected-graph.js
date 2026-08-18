import { createCanonicalSegment, createOrientedNodes } from './graph-model.js';
import { invertOrientation, orientedNodeId } from './reverse-complement.js';

function directedIdentity(from, fromOrientation, to, toOrientation) {
  return `${JSON.stringify([from, fromOrientation])}>${JSON.stringify([to, toOrientation])}`;
}

export function physicalEdgeIdentity(link) {
  const forward = directedIdentity(link.from, link.fromOrientation, link.to, link.toOrientation);
  const reverse = directedIdentity(
    link.to,
    invertOrientation(link.toOrientation),
    link.from,
    invertOrientation(link.fromOrientation)
  );
  return [forward, reverse].sort().join('|rc|');
}

function makeEdge(id, pairId, from, fromOrientation, to, toOrientation, link, rcOf = null) {
  return {
    id,
    pairId,
    from: orientedNodeId(from, fromOrientation),
    to: orientedNodeId(to, toOrientation),
    fromSegment: from,
    toSegment: to,
    fromOrientation,
    toOrientation,
    cigar: link.cigar,
    overlapLength: link.overlapLength,
    reverseComplementOf: rcOf
  };
}

export function buildBidirectedGraph(parsed) {
  if (!parsed || !Array.isArray(parsed.segments) || !Array.isArray(parsed.links)) {
    throw new TypeError('buildBidirectedGraph expects parseGFA output');
  }

  const warnings = [...(parsed.warnings ?? [])];
  const segments = parsed.segments.map(createCanonicalSegment);
  const segmentIds = new Set(segments.map((segment) => segment.id));
  const orientedNodes = segments.flatMap(createOrientedNodes);
  const nodeById = new Map(orientedNodes.map((node) => [node.id, node]));
  const edgePairs = [];
  const edges = [];
  const pairByIdentity = new Map();

  parsed.links.forEach((link, linkIndex) => {
    if (!segmentIds.has(link.from) || !segmentIds.has(link.to)) {
      warnings.push({
        line: link.lineNumber,
        code: 'MISSING_LINK_SEGMENT',
        message: `Link references missing segment: ${link.from} -> ${link.to}`
      });
      return;
    }

    const identity = physicalEdgeIdentity(link);
    const duplicate = pairByIdentity.get(identity);
    if (duplicate) {
      duplicate.sourceLinkIndices.push(linkIndex);
      return;
    }

    const pairId = `pair-${edgePairs.length + 1}`;
    const forwardId = `${pairId}:forward`;
    const forwardEdge = makeEdge(
      forwardId,
      pairId,
      link.from,
      link.fromOrientation,
      link.to,
      link.toOrientation,
      link
    );
    const rcFromOrientation = invertOrientation(link.toOrientation);
    const rcToOrientation = invertOrientation(link.fromOrientation);
    const ownReverseComplement = forwardEdge.from === orientedNodeId(link.to, rcFromOrientation)
      && forwardEdge.to === orientedNodeId(link.from, rcToOrientation);
    let reverseComplementEdge;

    if (ownReverseComplement) {
      forwardEdge.reverseComplementOf = forwardEdge.id;
      reverseComplementEdge = forwardEdge;
      edges.push(forwardEdge);
    } else {
      const reverseId = `${pairId}:reverse`;
      reverseComplementEdge = makeEdge(
        reverseId,
        pairId,
        link.to,
        rcFromOrientation,
        link.from,
        rcToOrientation,
        link,
        forwardId
      );
      forwardEdge.reverseComplementOf = reverseId;
      edges.push(forwardEdge, reverseComplementEdge);
    }

    const pair = {
      id: pairId,
      identity,
      forwardEdge,
      reverseComplementEdge,
      isOwnReverseComplement: ownReverseComplement,
      cigar: link.cigar,
      overlapLength: link.overlapLength,
      sourceLinkIndices: [linkIndex]
    };
    edgePairs.push(pair);
    pairByIdentity.set(identity, pair);
  });

  for (const edge of edges) {
    const source = nodeById.get(edge.from);
    const target = nodeById.get(edge.to);
    source.outgoing.push(edge.id);
    target.incoming.push(edge.id);
  }
  for (const node of orientedNodes) {
    node.degree = new Set([...node.incoming, ...node.outgoing]).size;
  }

  return {
    metadata: { ...parsed.metadata, format: parsed.format },
    headers: parsed.headers,
    segments,
    orientedNodes,
    links: parsed.links.map((link) => ({ ...link })),
    edges,
    edgePairs,
    warnings
  };
}
