import { calculateGraphStats } from '../core/statistics.js';
import { resolveGeometryOptions } from '../geometry/geometry-options.js';
import { findConnectedComponents, packComponents } from './connected-components.js';
import { layoutComponentWithELK } from './elk-layout.js';
import { postprocessGeometry } from './geometry-postprocess.js';
import { layoutJunctionGraph } from './junction-layout.js';
import { applySlackAwareInitializerSelection, buildExpandedLayoutGraph, initialiseExpandedPoints, solveExpandedPointLayout } from './expanded-graph.js';
import { expandedCoordinateChecksum, randomizeExpandedInitialGeometry } from './expanded-randomization.js';
import { normalizeLayoutSeed } from './random-seed.js';
import { buildSegmentPairs } from './segment-pair.js';

export const MAX_INTERACTIVE_NODES = 5000;

export async function layoutGraph(graph, options = {}) {
  if (!graph?.segments || !graph?.edgePairs) throw new TypeError('layoutGraph expects a bidirected graph');
  const statistics = options.statistics ?? calculateGraphStats(graph);
  const layoutSeed = normalizeLayoutSeed(options.layoutSeed ?? options.randomSeed);
  const randomizeInitialGeometry = options.randomizeInitialGeometry ?? true;
  const settings = resolveGeometryOptions(options);
  const segmentPairs = buildSegmentPairs(graph, { ...settings, statistics });
  const components = findConnectedComponents(graph);
  const componentLayouts = [];
  for (const component of components) {
    componentLayouts.push({
      ...component,
      ...(await layoutComponentWithELK(graph, component, {
        ...settings,
        ...options,
        randomSeed: layoutSeed,
        statistics,
        segmentPairs
      }))
    });
  }
  const packed = packComponents(componentLayouts, settings);
  const junctionLayout = await layoutJunctionGraph(graph, segmentPairs, { ...settings, ...options, randomSeed: layoutSeed });
  const expandedGraph = buildExpandedLayoutGraph(graph, { ...settings, segmentPairs });
  const slackAwareSelection = initialiseExpandedPoints(expandedGraph, junctionLayout);
  const currentRouteGraph = { ...expandedGraph, slackAwareSlackThreshold: Number.POSITIVE_INFINITY };
  const coarseExpandedLayout = initialiseExpandedPoints(currentRouteGraph, junctionLayout);
  const randomizedCurrentRouteLayout = randomizeExpandedInitialGeometry(coarseExpandedLayout, {
    ...options,
    layoutSeed,
    randomizeInitialGeometry
  });
  const initialExpandedLayout = applySlackAwareInitializerSelection(randomizedCurrentRouteLayout, slackAwareSelection);
  initialExpandedLayout.randomization.coordinateChecksum = expandedCoordinateChecksum(initialExpandedLayout);
  const solvedExpandedLayout = solveExpandedPointLayout(initialExpandedLayout);
  const expandedLayout = {
    ...solvedExpandedLayout,
    layoutSeed,
    initialCoordinateChecksum: initialExpandedLayout.randomization.coordinateChecksum,
    finalCoordinateChecksum: expandedCoordinateChecksum(solvedExpandedLayout)
  };
  const geometry = postprocessGeometry(graph, packed, statistics, {
    ...settings,
    ...options,
    segmentPairs,
    junctionLayout,
    expandedLayout
  });
  const warnings = [...geometry.warnings];
  if (junctionLayout?.warning) warnings.push(junctionLayout.warning);
  if (graph.orientedNodes.length > MAX_INTERACTIVE_NODES) {
    warnings.push(`Large graph: ${graph.orientedNodes.length} oriented nodes exceeds the interactive recommendation (${MAX_INTERACTIVE_NODES}).`);
  }
  return {
    preset: options.preset ?? 'bandage',
    layoutSeed,
    randomSeed: layoutSeed,
    randomizeInitialGeometry,
    statistics,
    components: packed.map(({ centers, elkGraph, ...component }) => component),
    centers: geometry.centers,
    segmentPairs: geometry.segmentPairs,
    orientedNodes: geometry.orientedNodes,
    singleNodes: geometry.singleNodes,
    edges: geometry.edges,
    singleEdges: geometry.singleEdges,
    bounds: geometry.bounds,
    boundsDouble: geometry.boundsDouble,
    boundsSingle: geometry.boundsSingle,
    geometryOptions: settings,
    junctionLayout,
    initialExpandedLayout,
    expandedLayout,
    warnings
  };
}

export { buildElkGraph } from './build-elk-graph.js';
export { applySlackAwareInitializerSelection, buildExpandedLayoutGraph, initialiseConstantCurvatureSegment, initialiseExpandedPoints, solveExpandedPointLayout } from './expanded-graph.js';
export { compareExpandedLayouts, expandedCoordinateChecksum, expandedSegmentCentroids, randomizeExpandedInitialGeometry } from './expanded-randomization.js';
export { buildSegmentPairs } from './segment-pair.js';
