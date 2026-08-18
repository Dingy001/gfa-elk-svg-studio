const KNOWN_SEGMENT_TAGS = new Set(['LN', 'DP', 'KC', 'RC', 'FC', 'LB', 'L2', 'CL', 'C2']);
const NUMERIC_TYPES = new Set(['i', 'f']);

function parseTag(field, lineNumber, warnings) {
  const firstColon = field.indexOf(':');
  const secondColon = field.indexOf(':', firstColon + 1);
  if (firstColon <= 0 || secondColon <= firstColon + 1) {
    warnings.push({ line: lineNumber, code: 'MALFORMED_TAG', message: `Malformed tag: ${field}` });
    return { raw: field, name: null, type: null, value: field };
  }

  const name = field.slice(0, firstColon).toUpperCase();
  const type = field.slice(firstColon + 1, secondColon);
  const rawValue = field.slice(secondColon + 1);
  let value = rawValue;
  if (NUMERIC_TYPES.has(type)) {
    const parsed = Number(rawValue);
    if (Number.isFinite(parsed)) value = parsed;
    else warnings.push({ line: lineNumber, code: 'INVALID_NUMERIC_TAG', message: `Invalid numeric tag: ${field}` });
  }
  return { raw: field, name, type, value, rawValue };
}

export function parseCigarOverlap(cigar) {
  if (!cigar || cigar === '*') return 0;
  const operations = [...cigar.matchAll(/(\d+)([MIDNSHP=X])/gi)];
  if (operations.length === 0 || operations.map((match) => match[0]).join('') !== cigar) return 0;
  return operations.reduce((total, match) => {
    const operation = match[2].toUpperCase();
    return ['M', 'D', 'N', '=', 'X'].includes(operation) ? total + Number(match[1]) : total;
  }, 0);
}

export function parseGFA(input, options = {}) {
  if (typeof input !== 'string') throw new TypeError('parseGFA expects a string');
  const warnings = [];
  const headers = [];
  const segments = [];
  const links = [];
  const ignoredRecords = [];
  const seenSegments = new Set();
  const lines = input.replace(/^\uFEFF/, '').split(/\r?\n/);

  lines.forEach((rawLine, zeroBasedLine) => {
    const lineNumber = zeroBasedLine + 1;
    if (!rawLine || rawLine.startsWith('#')) return;
    const fields = rawLine.split('\t');
    const recordType = fields[0];

    if (recordType === 'H') {
      const tagsRaw = fields.slice(1).map((field) => parseTag(field, lineNumber, warnings));
      headers.push({ lineNumber, tagsRaw, raw: rawLine });
      return;
    }

    if (recordType === 'S') {
      if (fields.length < 3 || !fields[1]) {
        warnings.push({ line: lineNumber, code: 'MALFORMED_SEGMENT', message: 'S record requires id and sequence' });
        return;
      }
      const id = fields[1];
      if (seenSegments.has(id)) {
        warnings.push({ line: lineNumber, code: 'DUPLICATE_SEGMENT', message: `Duplicate segment id: ${id}` });
        return;
      }
      seenSegments.add(id);
      const sequenceField = fields[2];
      const tagsRaw = fields.slice(3).map((field) => parseTag(field, lineNumber, warnings));
      const tags = {};
      const allTags = {};
      for (const tag of tagsRaw) {
        if (!tag.name) continue;
        allTags[tag.name] = tag.value;
        if (KNOWN_SEGMENT_TAGS.has(tag.name)) tags[tag.name] = tag.value;
      }
      const sequence = sequenceField === '*' ? null : sequenceField;
      const length = sequence == null
        ? (Number.isFinite(Number(tags.LN)) ? Math.max(0, Number(tags.LN)) : 0)
        : sequence.length;
      segments.push({ id, sequence, length, tags, allTags, tagsRaw, lineNumber, raw: rawLine });
      return;
    }

    if (recordType === 'L') {
      if (fields.length < 6) {
        warnings.push({ line: lineNumber, code: 'MALFORMED_LINK', message: 'L record requires 5 fields after L' });
        return;
      }
      const [, from, fromOrientation, to, toOrientation, cigar, ...tagFields] = fields;
      if (!['+', '-'].includes(fromOrientation) || !['+', '-'].includes(toOrientation)) {
        warnings.push({ line: lineNumber, code: 'INVALID_ORIENTATION', message: `Invalid link orientation on line ${lineNumber}` });
        return;
      }
      const tagsRaw = tagFields.map((field) => parseTag(field, lineNumber, warnings));
      links.push({
        from,
        fromOrientation,
        to,
        toOrientation,
        cigar,
        overlapLength: parseCigarOverlap(cigar),
        tagsRaw,
        lineNumber,
        raw: rawLine
      });
      return;
    }

    if (['P', 'W', 'C', 'J'].includes(recordType)) {
      ignoredRecords.push({ type: recordType, lineNumber, raw: rawLine });
      return;
    }

    warnings.push({ line: lineNumber, code: 'UNKNOWN_RECORD', message: `Unknown GFA record type: ${recordType}` });
    ignoredRecords.push({ type: recordType, lineNumber, raw: rawLine });
  });

  if (options.strict && warnings.length > 0) {
    throw new Error(`GFA parsing produced ${warnings.length} warning(s)`);
  }

  return {
    format: 'GFA1',
    metadata: { parsedAt: new Date().toISOString(), lineCount: lines.length },
    headers,
    segments,
    links,
    ignoredRecords,
    warnings
  };
}
