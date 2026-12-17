import type {
  WordGenerationOptions,
  WordImageDimensions,
  WordImageInput,
} from './types';
import { assertWordNotAborted, validateWordImage } from './validate-word-image';

export async function parseWordImage(
  image: WordImageInput,
  options: WordGenerationOptions = {},
): Promise<WordImageDimensions> {
  assertWordNotAborted(options.signal);
  if (
    !(image.bytes instanceof Uint8Array) ||
    !['png', 'jpeg'].includes(image.format)
  )
    throw new TypeError('Invalid image bytes or format');
  const snapshot = {
    bytes: Uint8Array.from(image.bytes),
    format: image.format,
  };
  const dimensions = await validateWordImage(snapshot, options.signal);
  assertWordNotAborted(options.signal);
  return dimensions;
}
