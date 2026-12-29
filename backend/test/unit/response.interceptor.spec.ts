import type { CallHandler, ExecutionContext } from '@nestjs/common';
import { firstValueFrom, of } from 'rxjs';
import { describe, expect, it } from 'vitest';
import { ResponseInterceptor } from '../../src/common/interceptors/response.interceptor';

const context = {
  switchToHttp: () => ({ getRequest: () => ({ id: 'request-1' }) }),
} as unknown as ExecutionContext;

const respond = (value: unknown) =>
  firstValueFrom(
    new ResponseInterceptor().intercept(context, { handle: () => of(value) } as CallHandler),
  );

describe('ResponseInterceptor', () => {
  it('wraps the result in the standard envelope', async () => {
    expect(await respond({ id: 'a' })).toMatchObject({
      success: true,
      data: { id: 'a' },
      meta: { requestId: 'request-1' },
    });
  });

  it('leaves out the stored invitation token hash, however deeply nested', async () => {
    const row = { id: 'm1', invitationTokenHash: 'secret-hash' };
    const answer = await respond({
      data: [row],
      person: { academyMembers: [{ ...row, academy: { id: 'a1' } }] },
    });
    expect(JSON.stringify(answer)).not.toMatch(/invitationTokenHash|secret-hash/);
    expect(answer.data).toEqual({
      data: [{ id: 'm1' }],
      person: { academyMembers: [{ id: 'm1', academy: { id: 'a1' } }] },
    });
  });

  it('passes dates, empty results and other objects through unchanged', async () => {
    const at = new Date();
    const bytes = Buffer.from('x');
    expect((await respond({ at, bytes, none: null })).data).toEqual({ at, bytes, none: null });
    expect((await respond(undefined)).data).toBeUndefined();
  });
});
