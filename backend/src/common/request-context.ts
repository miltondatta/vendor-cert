import { AsyncLocalStorage } from 'node:async_hooks';
import type { NextFunction, Request, Response } from 'express';

/** What the audit trail records about where a request came from. Empty outside HTTP, for example in the worker. */
const storage = new AsyncLocalStorage<{ sourceIp?: string }>();

export const requestContext = (request: Request, _response: Response, next: NextFunction): void =>
  storage.run({ sourceIp: request.ip }, next);

export const sourceIp = (): string | undefined => storage.getStore()?.sourceIp;
