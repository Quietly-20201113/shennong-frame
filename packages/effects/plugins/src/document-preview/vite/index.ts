import type { Plugin } from 'vite';
import { fileURLToPath } from 'node:url';
import { ASSET_MODULE_ID, RESOLVED_ASSET_MODULE_ID, assetNamespace, createAssetMiddleware, createAssetModule } from './asset-delivery';
import { loadPdfAssetManifest } from './asset-manifest';

export function shennongDocumentPreviewAssets(): Plugin {
  let base = '/';
  let isBuild = false;
  let verified: Awaited<ReturnType<typeof loadPdfAssetManifest>>;
  return {
    name: 'shennong-document-preview-assets',
    async configResolved(config) {
      base = config.base;
      isBuild = config.command === 'build';
      // This path exists only in the compiled optional Node entry, not browser runtime.
      verified = await loadPdfAssetManifest(fileURLToPath(new URL('../assets/pdfjs/6.4.299/', import.meta.url)));
      createAssetModule(base, verified.manifestSha256);
    },
    resolveId(id) { if (id === ASSET_MODULE_ID) return RESOLVED_ASSET_MODULE_ID; },
    load(id) { if (id === RESOLVED_ASSET_MODULE_ID) return createAssetModule(base, verified.manifestSha256, verified.manifest.files); },
    buildStart() {
      if (!isBuild) return;
      for (const [path, bytes] of verified.assets) this.emitFile({ type: 'asset', fileName: `${assetNamespace(verified.manifestSha256)}${path}`, source: bytes });
    },
    configureServer(server) {
      const middleware = createAssetMiddleware(base, verified.manifestSha256, verified.assets);
      server.middlewares.use(middleware);
      const remove = () => {
        const stack = server.middlewares.stack;
        const index = stack.findIndex((entry) => entry.handle === middleware);
        if (index !== -1) stack.splice(index, 1);
        verified.assets.clear();
      };
      server.httpServer?.once('close', remove);
    },
  };
}
