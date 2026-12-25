import { ArgumentsHost, HttpException, HttpStatus } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { AllExceptionsFilter } from '../../src/common/filters/all-exceptions.filter';

function createHost(request: Partial<Record<string, unknown>> = {}) {
  const json = vi.fn();
  const status = vi.fn().mockReturnValue({ json });
  const response = { status };
  const req = { id: 'test-request-id', method: 'GET', url: '/x', ...request };

  const host = {
    switchToHttp: () => ({
      getResponse: () => response,
      getRequest: () => req,
    }),
  } as unknown as ArgumentsHost;

  return { host, status, json };
}

describe('AllExceptionsFilter', () => {
  it('maps a known HttpException to the standard error envelope', () => {
    const filter = new AllExceptionsFilter();
    const { host, status, json } = createHost();

    filter.catch(new HttpException('Not found', HttpStatus.NOT_FOUND), host);

    expect(status).toHaveBeenCalledWith(404);
    expect(json).toHaveBeenCalledWith(
      expect.objectContaining({
        success: false,
        error: expect.objectContaining({ message: 'Not found' }),
        meta: expect.objectContaining({ requestId: 'test-request-id' }),
      }),
    );
  });

  it('maps an unknown thrown value to a generic 500 without leaking details', () => {
    const filter = new AllExceptionsFilter();
    const { host, status, json } = createHost();

    filter.catch(new Error('something internal and sensitive'), host);

    expect(status).toHaveBeenCalledWith(500);
    const body = json.mock.calls[0]![0];
    expect(body.error.code).toBe('INTERNAL_SERVER_ERROR');
    expect(body.error.message).not.toContain('sensitive');
  });

  it('falls back to "unknown" when no request id is present', () => {
    const filter = new AllExceptionsFilter();
    const { host, json } = createHost({ id: undefined });

    filter.catch(new HttpException('Bad request', HttpStatus.BAD_REQUEST), host);

    const body = json.mock.calls[0]![0];
    expect(body.meta.requestId).toBe('unknown');
  });
});
