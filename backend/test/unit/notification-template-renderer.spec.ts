import { describe, expect, it } from 'vitest';
import { renderNotificationTemplate } from '../../src/modules/notifications/notification-template-renderer';

/**
 * Brief Part A §6 — "prevent template injection". Proves the renderer is
 * a plain literal-substitution function: it never evaluates the payload
 * as code, substitutes only well-formed `{{identifier}}` placeholders,
 * supports dotted paths into nested payload objects, and leaves an
 * unknown placeholder untouched rather than silently blanking it.
 */
describe('renderNotificationTemplate (unit — pure, no I/O)', () => {
  it('substitutes a simple placeholder', () => {
    expect(renderNotificationTemplate('Hello {{name}}!', { name: 'Ada' })).toBe('Hello Ada!');
  });

  it('substitutes a dotted path into a nested object', () => {
    expect(
      renderNotificationTemplate('Order {{order.id}} total {{order.total}}', {
        order: { id: 'ORD-1', total: '42.00' },
      }),
    ).toBe('Order ORD-1 total 42.00');
  });

  it('leaves an unknown placeholder untouched rather than blanking it', () => {
    expect(renderNotificationTemplate('Hi {{name}}, code {{missing}}', { name: 'Ada' })).toBe(
      'Hi Ada, code {{missing}}',
    );
  });

  it('never evaluates the payload as code — a malicious-looking value is inserted as plain text only', () => {
    const malicious = '{{constructor.constructor("return process")()}}';
    const result = renderNotificationTemplate('{{comment}}', { comment: malicious });
    expect(result).toBe(malicious);
  });

  it('is resilient to a payload value that itself contains placeholder-like syntax — no second substitution pass', () => {
    const result = renderNotificationTemplate('{{a}}', { a: '{{b}}', b: 'should not appear' });
    expect(result).toBe('{{b}}');
  });

  it('treats a missing payload as an empty object — every placeholder left untouched', () => {
    expect(renderNotificationTemplate('{{name}}', undefined)).toBe('{{name}}');
  });
});
