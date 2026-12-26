import esbuild from 'esbuild';
import postcss from 'postcss';
import tailwindcss from 'tailwindcss';
import autoprefixer from 'autoprefixer';
import fs from 'node:fs/promises';
import path from 'node:path';

const isWatch = process.argv.includes('--watch');
const distDir = path.resolve('dist');

const inlineCssPlugin = {
  name: 'inline-tailwind-css',
  setup(build) {
    build.onResolve({ filter: /\?inline$/ }, (args) => ({
      path: path.resolve(args.resolveDir, args.path.replace(/\?inline$/, '')),
      namespace: 'inline-css',
    }));

    build.onLoad({ filter: /.*/, namespace: 'inline-css' }, async (args) => {
      const css = await fs.readFile(args.path, 'utf8');
      const result = await postcss([tailwindcss, autoprefixer]).process(css, {
        from: args.path,
      });
      return {
        contents: `export default ${JSON.stringify(result.css)};`,
        loader: 'js',
      };
    });
  },
};

async function copyStaticAssets() {
  await fs.mkdir(distDir, { recursive: true });
  await fs.copyFile(
    path.resolve('src/manifest.json'),
    path.join(distDir, 'manifest.json')
  );

  const publicAssetsDir = path.resolve('public/assets');
  const targetAssets = path.join(distDir, 'assets');
  await fs.mkdir(targetAssets, { recursive: true });

  try {
    const entries = await fs.readdir(publicAssetsDir);
    for (const entry of entries) {
      await fs.copyFile(
        path.join(publicAssetsDir, entry),
        path.join(targetAssets, entry)
      );
    }
  } catch {
    // public/assets is optional if opencv.wasm is not yet placed
  }

  // Copy plugin icon from images/BhuMitra.png into dist/assets/
  try {
    await fs.copyFile(
      path.resolve('images/BhuMitra.png'),
      path.join(targetAssets, 'BhuMitra.png')
    );
  } catch {
    // Ignore if icon file is missing
  }

  // Copy local pdfjs-dist worker so Shajra PDFs render 100% offline without remote CDN
  const pdfWorkerSrc = path.resolve(
    'node_modules/pdfjs-dist/build/pdf.worker.min.mjs'
  );
  try {
    await fs.copyFile(
      pdfWorkerSrc,
      path.join(targetAssets, 'pdf.worker.min.mjs')
    );
  } catch {
    // Ignore if pdfjs-dist worker not present
  }
}

async function runBuild() {
  await copyStaticAssets();

  const commonOptions = {
    bundle: true,
    sourcemap: true,
    target: ['chrome114', 'firefox115'],
    logLevel: 'info',
  };

  const builds = [
    esbuild.build({
      ...commonOptions,
      entryPoints: ['src/background/serviceWorker.ts'],
      outfile: 'dist/background/serviceWorker.js',
      format: 'esm',
    }),
    esbuild.build({
      ...commonOptions,
      entryPoints: ['src/content/pageBridge.ts'],
      outfile: 'dist/content/pageBridge.js',
      format: 'esm',
    }),
    esbuild.build({
      ...commonOptions,
      entryPoints: ['src/content/injector.ts'],
      outfile: 'dist/content/injector.js',
      format: 'iife',
      plugins: [inlineCssPlugin],
    }),
  ];

  await Promise.all(builds);
  console.log('भूमित्र (BhuMitra) build complete -> dist/');
}

if (isWatch) {
  runBuild().catch((err) => {
    console.error(err);
    process.exit(1);
  });
} else {
  runBuild().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
