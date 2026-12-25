/**
 * Brief §6 — "prevent template injection". A deliberately minimal,
 * non-evaluating substitution: only `{{identifier}}` placeholders (plain
 * word characters/dots, never arbitrary expressions) are replaced, by a
 * single literal string lookup into the flattened payload — never
 * `eval`/`new Function`/a real templating engine's expression language.
 * An unknown placeholder is left untouched (not blanked), so a bad
 * variable name in a template surfaces as a visible bug in review rather
 * than being invisibly swallowed.
 */
const PLACEHOLDER_PATTERN = /\{\{\s*([a-zA-Z0-9_.]+)\s*\}\}/g;

function flatten(payload: Record<string, unknown>, prefix = ''): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(payload)) {
    const path = prefix ? `${prefix}.${key}` : key;
    if (value !== null && typeof value === 'object' && !Array.isArray(value)) {
      Object.assign(out, flatten(value as Record<string, unknown>, path));
    } else {
      out[path] = value === null || value === undefined ? '' : String(value);
    }
  }
  return out;
}

export function renderNotificationTemplate(
  template: string,
  payload: Record<string, unknown> | undefined,
): string {
  const flat = flatten(payload ?? {});
  return template.replace(PLACEHOLDER_PATTERN, (match, key: string) =>
    Object.prototype.hasOwnProperty.call(flat, key) ? flat[key]! : match,
  );
}
