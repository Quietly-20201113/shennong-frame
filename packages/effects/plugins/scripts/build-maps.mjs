import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { MAP_FRAME_DOCUMENT } from '../src/maps/map-frame.ts';
const root=fileURLToPath(new URL('../',import.meta.url));
writeFileSync(resolve(root,'dist/maps/frame.html'),MAP_FRAME_DOCUMENT);
