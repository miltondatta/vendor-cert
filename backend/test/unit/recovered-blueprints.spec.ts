import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  type BackupSource,
  type BackupVersion,
  convertVersion,
  hasContent,
  inOrder,
} from '../../scripts/recovered-blueprints';
import { informationOf } from '../../src/modules/certification-templates/official-templates.service';
import {
  TEMPLATE_FIELD_PATHS,
  hasValue,
} from '../../src/modules/certification-templates/template-fields';

const BACKUP = resolve(__dirname, '../../../demo-seed-backup-2026-12-27/certifications');
const read = <T>(name: string) =>
  JSON.parse(readFileSync(resolve(BACKUP, `${name}.json`), 'utf8')) as T[];
const sources = new Map(read<BackupSource>('blueprint-sources').map((s) => [s.id, s]));
const blueprints = read<{ id: string; versions: BackupVersion[] }>('blueprints');
const versionsOf = (id: string) =>
  inOrder(blueprints.find((b) => b.id === id)!.versions).map((v) => convertVersion(v, sources));
const real = [...versionsOf('BP-PMP'), ...versionsOf('BP-CCNA')];

describe('recovered blueprints', () => {
  it('has content for PMP and CCNA only; the empty records are not blueprints', () => {
    const withContent = blueprints.filter((b) => b.versions.some(hasContent)).map((b) => b.id);
    expect(withContent).toEqual(expect.arrayContaining(['BP-PMP', 'BP-CCNA']));
    for (const id of ['BP-AWS-SAA', 'BP-AZ-104', 'BP-SECPLUS', 'BP-ITIL4F']) {
      expect(withContent).not.toContain(id);
    }
  });

  it('keeps the recorded numbers, weights and order', () => {
    const [old, current] = versionsOf('BP-PMP');
    expect([old!.importRef, current!.importRef]).toEqual(['BPV-PMP-2021', 'BPV-PMP-2026']);
    expect(current!.values).toMatchObject({
      totalQuestions: 180,
      scoredQuestions: 170,
      unscoredQuestions: 10,
      durationMinutes: 240,
    });
    expect(old!.domains.map((d) => d.weightPct)).toEqual([42, 50, 8]);
    expect(current!.domains.map((d) => d.weightPct)).toEqual([33, 41, 26]);
    const ccna = versionsOf('BP-CCNA');
    expect(ccna.map((v) => v.domains.map((d) => d.weightPct))).toEqual([
      [20, 20, 25, 10, 15, 10],
      [25, 25, 20, 20, 10],
    ]);
    expect(real.map((v) => v.domains.flatMap((d) => d.topics).length)).toEqual([35, 26, 53, 29]);
  });

  it('claims nothing as official or verified', () => {
    for (const field of real.flatMap((v) => v.fields)) {
      expect(field.origin).not.toBe('official_source');
      expect(['unverified', 'conflict']).toContain(field.verification);
    }
    for (const version of real) expect(informationOf(version.fields).verifiedOfficial).toBe(0);
  });

  it('declares each field once, and has a value exactly where it says so', () => {
    for (const { fields, values, examDetails, domains } of real) {
      const paths = fields.map((f) => f.fieldPath);
      expect(new Set(paths).size).toBe(paths.length);
      for (const { fieldPath, state } of fields) {
        expect(TEMPLATE_FIELD_PATHS).toContain(fieldPath);
        const present = hasValue(
          fieldPath,
          { questionTypes: [], languages: [], ...values, examDetails } as never,
          domains,
          [],
        );
        if (state === 'known') expect([fieldPath, present]).toEqual([fieldPath, true]);
        if (['unknown', 'not_disclosed', 'not_applicable'].includes(state)) {
          expect([fieldPath, present]).toEqual([fieldPath, false]);
        }
      }
    }
  });

  it('names the official formats that have no question type here, instead of guessing', () => {
    const types = versionsOf('BP-PMP')[1]!.fields.find((f) => f.fieldPath === 'questionTypes')!;
    expect(types.origin).toBe('platform_recommendation');
    expect(types.note).toMatch(/No equivalent: .*Point and Click/);
  });

  it('refuses a citation the backup does not have', () => {
    expect(() =>
      convertVersion(blueprints.find((b) => b.id === 'BP-PMP')!.versions[0]!, new Map()),
    ).toThrow(/does not have/);
  });
});
