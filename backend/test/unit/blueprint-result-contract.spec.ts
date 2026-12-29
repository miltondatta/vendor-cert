import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { readBlueprintResult } from '../../src/modules/ai/blueprint-result.contract';
import { SimulatedAiProvider } from '../../src/modules/ai/provider/simulated-ai-provider.service';

interface StoredVersion {
  id: string;
  domains?: Record<string, unknown>[];
}
const backup = JSON.parse(
  readFileSync(
    join(__dirname, '../../../demo-seed-backup-2026-12-27/certifications/blueprints.json'),
    'utf8',
  ),
) as { versions: StoredVersion[] }[];
const historical = backup.flatMap((b) => b.versions).filter((v) => v.domains?.length);

/** Every scalar in a JSON value, so that a dropped one shows. */
function scalars(value: unknown): string[] {
  if (value === null || value === undefined) return [];
  if (typeof value === 'object') return Object.values(value).flatMap(scalars);
  return [String(value)];
}

describe('blueprint result contract', () => {
  it('there are historical records to check', () => {
    expect(historical.length).toBeGreaterThan(0);
  });

  it.each(historical.map((v) => [v.id, v] as const))(
    'reads the historical record %s without losing anything',
    (_id, version) => {
      const result = readBlueprintResult(version);
      expect(result.issues).toEqual([]);
      expect(result.state).toBe('valid');
      expect(result.domains).toHaveLength(version.domains!.length);
      const kept = new Set(scalars(result.domains));
      expect(scalars(version.domains).filter((v) => !kept.has(v))).toEqual([]);
    },
  );

  it('reads what the AI provider returns, and reads its own stored form back unchanged', async () => {
    const { output } = await new SimulatedAiProvider().discoverBlueprint(
      {
        certificationName: 'X',
        sourceTexts: [
          { fileName: 'a.txt', text: '1. One (60%)\n   Explain the first.\n2. Two (40%)' },
        ],
      },
      'simulated-v1',
      'c',
    );
    const result = readBlueprintResult(output);
    expect(result.state).toBe('valid');
    expect(result.domains[0]).toMatchObject({
      name: output.domains[0]!.name,
      inferred: true,
      weight: { state: 'known', value: 60, origin: 'ai-extraction', verification: 'unverified' },
    });
    expect(result.domains[0]!.topics).toHaveLength(output.domains[0]!.objectives.length);
    expect(readBlueprintResult(JSON.parse(JSON.stringify(result)))).toEqual(result);
  });

  it('keeps properties it does not know', () => {
    const { domains, state } = readBlueprintResult({
      domains: [
        { code: '1', name: 'A', legacyRef: 'X-9', weight: { state: 'known', value: 5, b: 1 } },
      ],
    });
    expect(state).toBe('valid');
    expect(domains[0]!.extra).toEqual({ legacyRef: 'X-9' });
    expect(domains[0]!.weight.extra).toEqual({ b: 1 });
  });

  it('accepts both kinds of flag', () => {
    expect(
      readBlueprintResult({ domains: [], flags: ['old', { type: 'gap', message: 'new' }] }).flags,
    ).toEqual([
      { type: 'note', message: 'old' },
      { type: 'gap', message: 'new' },
    ]);
  });

  it('an empty draft is empty, not invalid; a Decimal total arrives as text', () => {
    expect(readBlueprintResult({ domains: [], flags: [], weightingTotal: null }).state).toBe(
      'empty',
    );
    expect(readBlueprintResult({ domains: [], weightingTotal: '100.00' }).weightingTotal).toBe(100);
  });

  it.each([
    ['no domains at all', {}],
    ['domains that are text', { domains: 'broken' }],
    ['a domain that is null', { domains: [null] }],
    ['a domain without a name', { domains: [{ code: '1' }] }],
    ['a weight that is text', { domains: [{ name: 'A', weight: 'forty' }] }],
    ['a weight over 100', { domains: [{ name: 'A', weightPct: 140 }] }],
    ['a known field without a value', { domains: [{ name: 'A', weight: { state: 'known' } }] }],
    ['an unknown field state', { domains: [{ name: 'A', weight: { state: 'maybe' } }] }],
    ['topics that are an object', { domains: [{ name: 'A', topics: {} }] }],
    ['a flag that is a number', { domains: [], flags: [4] }],
    ['a total that is not a number', { domains: [], weightingTotal: 'x' }],
  ])('%s: reported as invalid with a reason, never thrown', (_name, source) => {
    const result = readBlueprintResult(source);
    expect(result.state).toBe('invalid');
    expect(result.issues.length).toBeGreaterThan(0);
  });

  it('keeps the readable domains, and the value it could not use, of an invalid result', () => {
    const { domains } = readBlueprintResult({
      domains: [{ name: 'Good' }, null, { name: 'Bad', weight: { state: 'known', value: 'x' } }],
    });
    expect(domains.map((d) => d.name)).toEqual(['Good', 'Bad']);
    expect(domains[1]!.weight).toMatchObject({ value: null, extra: { value: 'x' } });
  });
});
