import { defineConfig } from 'tsdown';
export default defineConfig({
  clean:true, entry:{index:'src/maps/index.ts'}, outDir:'dist/maps',
  platform:'browser', target:'es2015', format:['esm'], dts:{resolver:'tsc'},
  outExtensions:()=>({js:'.mjs',dts:'.d.ts'}),
});
