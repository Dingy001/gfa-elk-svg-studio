export function getEdgePorts(edge, geometryMap) {
  const sourceGeometry = geometryMap[edge.from];
  const targetGeometry = geometryMap[edge.to];
  if (!sourceGeometry || !targetGeometry) {
    throw new Error(`Missing oriented geometry for ${edge.from} -> ${edge.to}`);
  }
  return {
    sourceGeometry,
    targetGeometry,
    sourcePort: sourceGeometry.ports.head,
    targetPort: targetGeometry.ports.tail
  };
}
