import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { parseGFA, parseCigarOverlap } from '../src/core/gfa-parser.js';

const fixture = (name) => readFile(new URL(`./fixtures/${name}`, import.meta.url), 'utf8');

test('parses GFA1 headers, segments, links, tags and overlap', async () => {
  const parsed = parseGFA(await fixture('linear.gfa'));
  assert.equal(parsed.headers.length, 1);
  assert.equal(parsed.segments.length, 3);
  assert.equal(parsed.links.length, 2);
  assert.equal(parsed.segments[0].length, 8);
  assert.equal(parsed.segments[1].tags.KC, 40);
  assert.equal(parsed.links[0].overlapLength, 2);
});

test('sequence star uses LN and keeps unknown tags losslessly', () => {
  const parsed = parseGFA('S\tA\t*\tLN:i:10000\tZZ:Z:kept');
  assert.equal(parsed.segments[0].length, 10000);
  assert.equal(parsed.segments[0].sequence, null);
  assert.equal(parsed.segments[0].allTags.ZZ, 'kept');
  assert.equal(parsed.segments[0].tagsRaw[1].raw, 'ZZ:Z:kept');
});

test('ignores known future records and warns for unknown records without crashing', () => {
  const parsed = parseGFA('P\tp\tA+\t*\nW\tx\nZ\tunknown');
  assert.equal(parsed.ignoredRecords.length, 3);
  assert.equal(parsed.warnings.length, 1);
  assert.equal(parsed.warnings[0].code, 'UNKNOWN_RECORD');
});

test('preserves complex CIGAR while calculating reference overlap', () => {
  assert.equal(parseCigarOverlap('5M2I4M1D'), 10);
  assert.equal(parseCigarOverlap('*'), 0);
  assert.equal(parseCigarOverlap('not-a-cigar'), 0);
});
