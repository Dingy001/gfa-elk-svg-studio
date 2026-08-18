export const DEFAULT_GEOMETRY_OPTIONS = Object.freeze({
  meanNodeLength: 40,
  minTotalGraphLength: 500,
  minimumNodeLength: 5,
  nodeWidth: 14,
  depthAffectsWidth: false,
  depthWidthPower: 0.35,
  minNodeWidth: 8,
  maxNodeWidth: 28,
  strandGap: 8,
  pairPadding: 6,
  arrowTipLength: 9,
  tailRoundRadius: 5,
  singleJunctionGeometry: true,
  junctionRadius: 16,
  compactEdgeExtension: 7,
  compactSelfLoopRadius: 12,
  junctionLayoutMaxSegments: 160,
  junctionSegmentUnit: 58,
  junctionMaxDummyNodes: 7,
  junctionSolverIterations: 900,
  junctionSpringStrength: 0.055,
  junctionRepulsion: 5200,
  junctionGravity: 0.012,
  junctionLoopScale: 0.48,
  singleNodeWidthScale: 1.45,
  singleCurveSmoothing: 0.78,
  renderPathMode: 'polyline',
  slackAwareSlackThreshold: 3,
  slackAwareKinkThresholdDeg: 45,
  slackAwareEndpointEpsilon: 1e-8,
  junctionNodeSpacing: 22,
  minEdgeExtension: 18,
  maxEdgeExtension: 120,
  edgeCurvature: 0.35,
  edgePairOffset: 0,
  selfLoopRadius: 35,
  reversePairExtension: 28,
  componentGap: 80,
  rotateSegments: true,
  optimizePortDirections: true,
  graphPadding: 50
});

export function resolveGeometryOptions(options = {}) {
  const resolved = { ...DEFAULT_GEOMETRY_OPTIONS, ...options };
  if (Number.isFinite(options.strandSeparation) && !Number.isFinite(options.strandGap)) {
    resolved.strandGap = Math.max(0, options.strandSeparation - resolved.nodeWidth);
  }
  return resolved;
}
