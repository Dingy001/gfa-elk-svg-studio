import { resolveSegmentDepth } from './depth.js';

function fallbackStyle(id, orientation) {
  return { label: `${id}${orientation}`, color: null };
}

export function createCanonicalSegment(parsedSegment) {
  const depthInfo = resolveSegmentDepth(parsedSegment);
  return {
    id: parsedSegment.id,
    sequence: parsedSegment.sequence,
    length: parsedSegment.length,
    sequenceLength: parsedSegment.sequence?.length ?? 0,
    depth: depthInfo.depth,
    depthSource: depthInfo.sourceTag,
    tags: { ...parsedSegment.tags },
    allTags: { ...parsedSegment.allTags },
    tagsRaw: parsedSegment.tagsRaw.map((tag) => ({ ...tag })),
    orientationStyle: {
      '+': {
        ...fallbackStyle(parsedSegment.id, '+'),
        label: parsedSegment.tags.LB ?? `${parsedSegment.id}+`,
        color: parsedSegment.tags.CL ?? null
      },
      '-': {
        ...fallbackStyle(parsedSegment.id, '-'),
        label: parsedSegment.tags.L2 ?? `${parsedSegment.id}-`,
        color: parsedSegment.tags.C2 ?? null
      }
    }
  };
}

export function createOrientedNodes(segment) {
  return ['+', '-'].map((orientation) => ({
    id: `${segment.id}${orientation}`,
    segmentId: segment.id,
    orientation,
    length: segment.length,
    depth: segment.depth,
    depthSource: segment.depthSource,
    label: segment.orientationStyle[orientation].label,
    color: segment.orientationStyle[orientation].color,
    incoming: [],
    outgoing: [],
    degree: 0
  }));
}
