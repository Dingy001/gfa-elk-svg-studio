import { createSeededRandom, mixSeed, normalizeLayoutSeed } from './random-seed.js';

export const DEFAULT_EXPANDED_RANDOMIZATION_OPTIONS = Object.freeze({
  randomizeInitialGeometry: true,
  randomRotationStrength: 0.55,
  randomBendStrength: 0.9,
  randomDisplacementStrength: 0.6
});

const distance = (first, second) => Math.hypot(second.x - first.x, second.y - first.y);

function interpolate(first, second, fraction) {
  return {
    x: first.x + (second.x - first.x) * fraction,
    y: first.y + (second.y - first.y) * fraction
  };
}

function polylineArcLength(points) {
  return points.slice(1).reduce((sum, point, index) => sum + distance(points[index], point), 0);
}

function samplePolylineByArcLength(points, fraction) {
  if (points.length === 0) return { x: 0, y: 0 };
  if (points.length === 1 || fraction <= 0) return { x: points[0].x, y: points[0].y };
  if (fraction >= 1) return { x: points.at(-1).x, y: points.at(-1).y };
  const lengths = points.slice(1).map((point, index) => distance(points[index], point));
  const totalLength = lengths.reduce((sum, value) => sum + value, 0);
  if (totalLength < 1e-9) return { x: points[0].x, y: points[0].y };
  let remaining = totalLength * fraction;
  for (let index = 0; index < lengths.length; index += 1) {
    if (remaining <= lengths[index] || index === lengths.length - 1) {
      return interpolate(points[index], points[index + 1], lengths[index] < 1e-9 ? 0 : remaining / lengths[index]);
    }
    remaining -= lengths[index];
  }
  return { x: points.at(-1).x, y: points.at(-1).y };
}

function normalizeSegmentPoints(points, drawnLength) {
  const arcLength = polylineArcLength(points);
  if (arcLength < 1e-9) return;
  const midpoint = samplePolylineByArcLength(points, 0.5);
  const scale = drawnLength / arcLength;
  for (const point of points) {
    point.x = midpoint.x + (point.x - midpoint.x) * scale;
    point.y = midpoint.y + (point.y - midpoint.y) * scale;
  }
}

export function expandedCoordinateChecksum(expandedLayout) {
  let hash = 2166136261;
  const points = [...(expandedLayout?.points ?? [])].sort((first, second) => first.id.localeCompare(second.id));
  for (const point of points) {
    const value = `${point.id}:${point.x.toFixed(6)}:${point.y.toFixed(6)}`;
    for (const character of value) {
      hash ^= character.codePointAt(0);
      hash = Math.imul(hash, 16777619) >>> 0;
    }
  }
  return hash.toString(16).padStart(8, '0');
}

export function expandedSegmentCentroids(expandedLayout) {
  const groups = new Map();
  for (const point of expandedLayout?.points ?? []) {
    if (!groups.has(point.segmentId)) groups.set(point.segmentId, []);
    groups.get(point.segmentId).push(point);
  }
  return Object.fromEntries([...groups].map(([segmentId, points]) => [segmentId, {
    x: points.reduce((sum, point) => sum + point.x, 0) / points.length,
    y: points.reduce((sum, point) => sum + point.y, 0) / points.length
  }]));
}

export function compareExpandedLayouts(firstLayout, secondLayout) {
  const firstCentroids = expandedSegmentCentroids(firstLayout);
  const secondCentroids = expandedSegmentCentroids(secondLayout);
  const segmentIds = Object.keys(firstCentroids).filter((id) => secondCentroids[id]).sort();
  const differences = [];
  for (let firstIndex = 0; firstIndex < segmentIds.length; firstIndex += 1) {
    for (let secondIndex = firstIndex + 1; secondIndex < segmentIds.length; secondIndex += 1) {
      const firstId = segmentIds[firstIndex];
      const secondId = segmentIds[secondIndex];
      differences.push(distance(firstCentroids[firstId], firstCentroids[secondId]) - distance(secondCentroids[firstId], secondCentroids[secondId]));
    }
  }
  const score = differences.length > 0
    ? Math.sqrt(differences.reduce((sum, value) => sum + value * value, 0) / differences.length)
    : 0;
  return { score, pairCount: differences.length, segmentIds };
}

export function randomizeExpandedInitialGeometry(expandedGraph, options = {}) {
  if (!expandedGraph?.points || !expandedGraph?.segments) throw new TypeError('randomizeExpandedInitialGeometry expects initialized expanded points');
  const settings = { ...DEFAULT_EXPANDED_RANDOMIZATION_OPTIONS, ...options };
  const layoutSeed = normalizeLayoutSeed(settings.layoutSeed);
  const points = expandedGraph.points.map((point) => ({ ...point }));
  if (settings.randomizeInitialGeometry !== false) {
    for (const segment of Object.values(expandedGraph.segments)) {
      const segmentPoints = points
        .filter((point) => point.segmentId === segment.segmentId)
        .sort((first, second) => first.index - second.index);
      if (segmentPoints.length < 2) continue;
      const random = createSeededRandom(mixSeed(layoutSeed, segment.segmentId, 'expanded-initial-geometry'));
      const midpoint = samplePolylineByArcLength(segmentPoints, 0.5);
      const angle = (random() * 2 - 1) * settings.randomRotationStrength;
      const cosine = Math.cos(angle);
      const sine = Math.sin(angle);
      for (const point of segmentPoints) {
        const x = point.x - midpoint.x;
        const y = point.y - midpoint.y;
        point.x = midpoint.x + x * cosine - y * sine;
        point.y = midpoint.y + x * sine + y * cosine;
      }

      const chordX = segmentPoints.at(-1).x - segmentPoints[0].x;
      const chordY = segmentPoints.at(-1).y - segmentPoints[0].y;
      const chordLength = Math.hypot(chordX, chordY);
      const fallbackAngle = random() * Math.PI * 2;
      const normal = chordLength < 1e-9
        ? { x: Math.cos(fallbackAngle), y: Math.sin(fallbackAngle) }
        : { x: -chordY / chordLength, y: chordX / chordLength };
      const deformationScale = Math.min(
        expandedGraph.assemblyEdgeLength * 5,
        Math.max(expandedGraph.nodeSegmentLength, segment.drawnLength * 0.2)
      );
      const firstMode = (random() * 2 - 1) * settings.randomBendStrength * deformationScale;
      const secondMode = (random() * 2 - 1) * settings.randomBendStrength * deformationScale * 0.45;
      const displacementMagnitude = settings.randomDisplacementStrength * deformationScale * random();
      const displacementAngle = random() * Math.PI * 2;
      const displacement = {
        x: Math.cos(displacementAngle) * displacementMagnitude,
        y: Math.sin(displacementAngle) * displacementMagnitude
      };
      const denominator = segmentPoints.length - 1;
      segmentPoints.forEach((point, index) => {
        const t = index / denominator;
        const bend = firstMode * Math.sin(Math.PI * t) + secondMode * Math.sin(2 * Math.PI * t);
        point.x += normal.x * bend + displacement.x;
        point.y += normal.y * bend + displacement.y;
      });
      normalizeSegmentPoints(segmentPoints, segment.drawnLength);
    }
  }

  const pointById = Object.fromEntries(points.map((point) => [point.id, point]));
  const randomized = {
    ...expandedGraph,
    points,
    pointById,
    randomization: {
      enabled: settings.randomizeInitialGeometry !== false,
      layoutSeed,
      randomRotationStrength: settings.randomRotationStrength,
      randomBendStrength: settings.randomBendStrength,
      randomDisplacementStrength: settings.randomDisplacementStrength
    }
  };
  randomized.randomization.coordinateChecksum = expandedCoordinateChecksum(randomized);
  return randomized;
}
