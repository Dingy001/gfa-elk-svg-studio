export const ELK_PRESETS = Object.freeze({
  bandage: Object.freeze({
    'elk.algorithm': 'stress',
    'elk.spacing.nodeNode': '24',
    'elk.stress.desiredEdgeLength': '48',
    'elk.stress.dimension': '2',
    'elk.stress.epsilon': '0.0001',
    'elk.randomSeed': '42'
  }),
  compact: Object.freeze({
    'elk.algorithm': 'stress',
    'elk.spacing.nodeNode': '16',
    'elk.stress.desiredEdgeLength': '34',
    'elk.stress.dimension': '2',
    'elk.randomSeed': '42'
  }),
  cycle: Object.freeze({
    'elk.algorithm': 'force',
    'elk.spacing.nodeNode': '34',
    'elk.force.iterations': '700',
    'elk.force.repulsion': '0.7',
    'elk.randomSeed': '42'
  }),
  linear: Object.freeze({
    'elk.algorithm': 'layered',
    'elk.direction': 'RIGHT',
    'elk.spacing.nodeNode': '28',
    'elk.layered.spacing.nodeNodeBetweenLayers': '46',
    'elk.layered.spacing.edgeNodeBetweenLayers': '22',
    'elk.layered.cycleBreaking.strategy': 'GREEDY',
    'elk.layered.nodePlacement.strategy': 'NETWORK_SIMPLEX',
    'elk.layered.considerModelOrder.strategy': 'NODES_AND_EDGES'
  })
});

export function resolveElkPreset(name = 'bandage', overrides = {}) {
  return { ...(ELK_PRESETS[name] ?? ELK_PRESETS.bandage), ...overrides };
}
