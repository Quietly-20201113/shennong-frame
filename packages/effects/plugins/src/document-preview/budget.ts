export const MEBIBYTE = 1024 * 1024;
export const MAX_PREVIEW_INPUT_BYTES = 10 * MEBIBYTE;

export function resolvePreviewLimits<T extends object>(defaults: T, overrides: Partial<T> = {}): T {
  const resolved = { ...defaults };
  for (const [name, value] of Object.entries(overrides)) {
    if (!Object.hasOwn(defaults, name)) throw new RangeError(`Unknown document limit: ${name}`);
    // The property exists and both values are independently validated before assignment.
    const key = name as keyof T;
    const maximum = defaults[key];
    if (typeof value !== 'number' || typeof maximum !== 'number' || !Number.isSafeInteger(value) || value <= 0 || value > maximum)
      throw new RangeError(`Invalid document limit: ${name}`);
    Object.assign(resolved, { [name]: value });
  }
  return resolved;
}

export function snapshotPreviewBytes(bytes: ArrayBuffer, maximum: number) {
  if (!(bytes instanceof ArrayBuffer)) throw new TypeError('Document bytes must be an ArrayBuffer');
  if (bytes.byteLength === 0 || bytes.byteLength > maximum) throw new RangeError('Document input budget exceeded');
  return bytes.slice(0);
}
