import { defineConfig } from 'vite';
import { extensions, classicEmberSupport, ember } from '@embroider/vite';
import { babel } from '@rollup/plugin-babel';
import {
  copyFileSync,
  createReadStream,
  existsSync,
  mkdirSync,
  readdirSync,
  statSync,
} from 'node:fs';
import { extname, join } from 'node:path';

/**
 * Serves the offline speech recognition files (SenseVoice, ~255 MB,
 * downloaded by `npm run fetch:sense-voice` into vendor/sherpa-onnx) at
 * /sherpa-onnx/. They live outside public/ so that development and test
 * builds don't copy them every time; production builds do.
 */
function senseVoiceAssets() {
  const dir = 'vendor/sherpa-onnx';
  const types = {
    '.js': 'text/javascript',
    '.wasm': 'application/wasm',
    '.data': 'application/octet-stream',
  };
  let outDir = 'dist';
  let mode = 'development';

  return {
    name: 'sense-voice-assets',
    configResolved(config) {
      outDir = config.build.outDir;
      mode = config.mode;
    },
    configureServer(server) {
      server.middlewares.use('/sherpa-onnx/', (req, res, next) => {
        const name = decodeURIComponent((req.url ?? '').split('?')[0]).replace(
          /^\/+/,
          '',
        );
        // The files are flat: refuse anything that looks like a path.
        if (
          !name ||
          name.includes('/') ||
          name.includes('\\') ||
          name.includes('..')
        ) {
          return next();
        }
        const file = join(dir, name);
        if (!existsSync(file)) return next();
        res.setHeader(
          'Content-Type',
          types[extname(name)] ?? 'application/octet-stream',
        );
        res.setHeader('Content-Length', String(statSync(file).size));
        createReadStream(file).pipe(res);
      });
    },
    closeBundle() {
      if (mode !== 'production') return;
      if (!existsSync(dir)) {
        this.warn(
          'vendor/sherpa-onnx is missing: offline speech recognition will be unavailable. Run `npm run fetch:sense-voice` first.',
        );
        return;
      }
      const dest = join(outDir, 'sherpa-onnx');
      mkdirSync(dest, { recursive: true });
      for (const name of readdirSync(dir)) {
        copyFileSync(join(dir, name), join(dest, name));
      }
    },
  };
}

export default defineConfig({
  // Must match rootURL in config/environment.js (both read ROOT_URL).
  base: process.env.ROOT_URL || '/',
  plugins: [
    classicEmberSupport(),
    ember(),
    senseVoiceAssets(),
    // extra plugins here
    babel({
      babelHelpers: 'runtime',
      extensions,
    }),
  ],
});
