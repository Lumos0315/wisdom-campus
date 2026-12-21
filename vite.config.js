import { defineConfig } from 'vite';
import { resolve } from 'path';
import fs from 'fs';

function copyStaticAssetsPlugin() {
  const dirsToCopy = ['assets', 'fonts'];
  const runtimeJsFiles = [
    'js/modules.js',
    'js/guides.js',
    'js/ai-config.js',
    'js/community-config.js',
    'js/core.js',
    'js/metabolism.js',
    'js/living-modules.js',
    'js/handbook-seed.js'
  ];
  const filesToCopy = ['favicon.ico', 'robots.txt', 'manifest.json', 'sitemap.xml', '404.html', 'sw.js'];
  const evalJsonFiles = [
    'eval/ai-draft-baseline-results.json',
    'eval/ai-draft-eval-results.json',
    'eval/cases.json',
    'eval/routing-eval-results.json',
    'eval/routing-adversarial-results.json',
    'eval/refusal-eval-results.json'
  ];

  function copyRecursive(src, dest) {
    if (!fs.existsSync(src)) return;
    const stat = fs.statSync(src);
    if (stat.isDirectory()) {
      fs.mkdirSync(dest, { recursive: true });
      for (const entry of fs.readdirSync(src)) {
        copyRecursive(resolve(src, entry), resolve(dest, entry));
      }
    } else {
      fs.mkdirSync(resolve(dest, '..'), { recursive: true });
      fs.copyFileSync(src, dest);
    }
  }

  return {
    name: 'wc-copy-static-assets',
    closeBundle() {
      const rootDir = __dirname;
      const distDir = resolve(rootDir, 'dist');
      for (const d of dirsToCopy) {
        copyRecursive(resolve(rootDir, d), resolve(distDir, d));
      }
      for (const f of runtimeJsFiles) {
        if (fs.existsSync(resolve(rootDir, f))) {
          copyRecursive(resolve(rootDir, f), resolve(distDir, f));
        }
      }
      for (const f of filesToCopy) {
        if (fs.existsSync(resolve(rootDir, f))) {
          copyRecursive(resolve(rootDir, f), resolve(distDir, f));
        }
      }
      for (const f of evalJsonFiles) {
        if (fs.existsSync(resolve(rootDir, f))) {
          copyRecursive(resolve(rootDir, f), resolve(distDir, f));
        }
      }
    }
  };
}

export default defineConfig({
  root: '.',
  base: './',
  server: {
    port: 3000,
    strictPort: false
  },
  preview: {
    port: 3000
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    target: 'es2022',
    modulePreload: {
      resolveDependencies: (_filename, deps) =>
        deps.filter(dep => !/(echarts|jspdf|html2canvas|china-provinces-geo|pdf-export)/i.test(dep))
    },
    rollupOptions: {
      input: {
        main: resolve(__dirname, 'index.html'),
        eval: resolve(__dirname, 'eval/index.html'),
        transparency: resolve(__dirname, 'transparency/index.html')
      },
      output: {
        manualChunks(id) {
          if (id.includes('node_modules/echarts')) return 'echarts';
        }
      }
    }
  },
  plugins: [copyStaticAssetsPlugin()]
});
