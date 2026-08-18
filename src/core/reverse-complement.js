const COMPLEMENTS = Object.freeze({
  A: 'T', C: 'G', G: 'C', T: 'A', U: 'A',
  R: 'Y', Y: 'R', S: 'S', W: 'W', K: 'M', M: 'K',
  B: 'V', V: 'B', D: 'H', H: 'D', N: 'N',
  a: 't', c: 'g', g: 'c', t: 'a', u: 'a',
  r: 'y', y: 'r', s: 's', w: 'w', k: 'm', m: 'k',
  b: 'v', v: 'b', d: 'h', h: 'd', n: 'n'
});

export function invertOrientation(orientation) {
  if (orientation === '+') return '-';
  if (orientation === '-') return '+';
  throw new TypeError(`Invalid GFA orientation: ${orientation}`);
}

export function orientedNodeId(segmentId, orientation) {
  return `${segmentId}${orientation}`;
}

export function reverseComplementSequence(sequence) {
  if (sequence == null || sequence === '*') return sequence;
  let result = '';
  for (let index = sequence.length - 1; index >= 0; index -= 1) {
    const base = sequence[index];
    result += COMPLEMENTS[base] ?? base;
  }
  return result;
}

export function reverseComplementLink(link) {
  return {
    from: link.to,
    fromOrientation: invertOrientation(link.toOrientation),
    to: link.from,
    toOrientation: invertOrientation(link.fromOrientation),
    cigar: link.cigar,
    overlapLength: link.overlapLength
  };
}
