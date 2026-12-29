import { OrganizationApplicationStatus as Status } from '@prisma/client';
import { describe, expect, it } from 'vitest';
import {
  cleanName,
  detectType,
} from '../../src/modules/organization-applications/application-documents.service';
import {
  canMove,
  missingItems,
} from '../../src/modules/organization-applications/application-policy';
import { newReference } from '../../src/modules/organization-applications/application-records.service';

const ALLOWED = [
  'draft>pending_review',
  'draft>withdrawn',
  'pending_review>under_review',
  'pending_review>withdrawn',
  'under_review>more_info_required',
  'under_review>approved',
  'under_review>rejected',
  'more_info_required>resubmitted',
  'resubmitted>under_review',
];

describe('Application status changes', () => {
  const all = Object.values(Status);
  it.each(all.flatMap((from) => all.map((to) => [from, to] as const)))('%s → %s', (from, to) => {
    expect(canMove(from, to)).toBe(ALLOWED.includes(`${from}>${to}`));
  });
});

describe('What an application still needs', () => {
  const complete = {
    kind: 'corporate',
    organizationName: 'Acme',
    organizationCode: 'ACME',
    contactName: 'A',
    contactEmail: 'a@example.com',
    contactPhone: '1',
    addressLine: 'Street',
    country: 'NL',
    businessRegistrationRef: '123',
  };
  const document = {
    name: 'r.pdf',
    category: 'registration',
    status: 'pending_check',
    supersededAt: null,
  };
  const missing = (change: object, documents: object[] = [document]) =>
    missingItems({ ...complete, ...change } as never, documents as never);

  it('nothing when complete', () => expect(missing({})).toEqual([]));
  it('names empty and blank fields', () =>
    expect(missing({ contactPhone: null, country: '  ' })).toEqual(['Contact phone', 'Country']));
  it('a corporate code only for a Corporate', () => {
    expect(missing({ organizationCode: null })).toEqual(['Corporate code']);
    expect(missing({ kind: 'academy', organizationCode: null })).toEqual([]);
  });
  it('a current registration document', () => {
    const expected = ['Document: Business registration'];
    expect(missing({}, [])).toEqual(expected);
    expect(missing({}, [{ ...document, category: 'other' }])).toEqual(expected);
    expect(missing({}, [{ ...document, supersededAt: new Date() }])).toEqual(expected);
  });
  it('a replacement for every document that was sent back', () => {
    const back = { ...document, category: 'tax', name: 't.pdf', status: 'needs_replacement' };
    expect(missing({}, [document, back])).toEqual(['Replace or remove the document "t.pdf"']);
    expect(missing({}, [document, { ...back, supersededAt: new Date() }])).toEqual([]);
  });
});

describe('Uploaded files', () => {
  it('knows a file by its content, not by what it is called', () => {
    expect(detectType(Buffer.from('%PDF-1.7 …'))).toBe('application/pdf');
    expect(detectType(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0]))).toBe(
      'image/png',
    );
    expect(detectType(Buffer.from([0xff, 0xd8, 0xff, 0xe0]))).toBe('image/jpeg');
    for (const other of ['<html><script>', '<svg onload=x>', 'MZ', '', ' %PDF-']) {
      expect(detectType(Buffer.from(other))).toBeNull();
    }
  });
  it('drops paths and control characters from names, and reads UTF-8', () => {
    const sent = (name: string) => Buffer.from(name, 'utf8').toString('latin1');
    expect(cleanName(sent('../../etc/passwd'))).toBe('passwd');
    expect(cleanName(sent('C:\\x\\a\r\nb.pdf'))).toBe('ab.pdf');
    expect(cleanName(sent('Zürich – été.pdf'))).toBe('Zürich – été.pdf');
    expect(cleanName('')).toBe('document');
  });
});

it('gives references that can be read out', () => {
  const some = Array.from({ length: 200 }, newReference);
  expect(new Set(some).size).toBe(200);
  for (const reference of some) expect(reference).toMatch(/^APP-[2-9A-HJ-NP-Z]{8}$/);
});
