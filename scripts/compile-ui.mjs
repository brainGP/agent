import { build } from 'esbuild';
// Compile the same client components for DOM interaction tests. The router is
// replaced only in this test bundle; Next's production build is tested separately.
await build({
  entryPoints: ['scripts/test-support/ui-entry.jsx'],
  bundle: true,
  outfile: '.build/frontend-fixture.js',
  format: 'iife',
  platform: 'browser',
  jsx: 'automatic',
  alias: { 'next/navigation': './scripts/test-support/next-router.jsx' },
  define: { 'process.env.NODE_ENV': '"production"' },
});
