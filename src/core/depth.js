const COUNT_TAGS = ['KC', 'RC', 'FC'];

export function resolveSegmentDepth(segment) {
  const tags = segment?.tags ?? {};
  const direct = Number(tags.DP);
  if (tags.DP != null && Number.isFinite(direct)) {
    return { depth: direct, sourceTag: 'DP' };
  }

  for (const sourceTag of COUNT_TAGS) {
    if (tags[sourceTag] == null) continue;
    const count = Number(tags[sourceTag]);
    if (!Number.isFinite(count)) continue;
    if (Number(segment.length) > 0) {
      return { depth: count / Number(segment.length), sourceTag };
    }
    return { depth: 1, sourceTag };
  }

  return { depth: 1, sourceTag: null };
}
