import { PHASE_DEVELOPMENT_SERVER } from 'next/constants.js';
import '../backend/config.js';
import { projectRoot } from '../backend/paths.js';

/** @param {string} phase @returns {import('next').NextConfig} */
export default function config(phase) {
  const port = process.env.API_NEXT_DEV_PORT;
  return {
    poweredByHeader: false,
    outputFileTracingRoot: projectRoot,
    // Production builds clean their entire output directory. Dev caches must
    // be siblings of .next, never nested inside it. Keep one cache per port.
    distDir:
      phase === PHASE_DEVELOPMENT_SERVER
        ? port && /^\d+$/.test(port)
          ? `.next-dev/instances/${port}`
          : '.next-dev/default'
        : '.next',
    reactStrictMode: true,
    serverExternalPackages: ['pg', 'mongodb', 'google-auth-library'],
    outputFileTracingExcludes: {
      '/*': [
        '../.env*',
        './.env*',
        '../deploy/.env*',
        '../.vercel/**/*',
        '../backend/data/whisper-model*/**/*',
        '../backend/data/mongodb/**/*',
        '../backend/data/*.sqlite*',
        '../backend/data/language/**/*',
        '../server/data/**/*',
        '../.venv/**/*',
        '../.cache/**/*',
      ],
      '/api/**/*': [
        '../.venv/**/*',
        '../.cache/**/*',
        '../server/data/whisper-model*/**/*',
        '../server/data/mongodb/**/*',
        '../server/data/*.sqlite*',
        '../server/data/language/**/*',
      ],
      '/health/**/*': [
        '../.venv/**/*',
        '../.cache/**/*',
        '../server/data/whisper-model*/**/*',
        '../server/data/mongodb/**/*',
        '../server/data/*.sqlite*',
      ],
    },
    outputFileTracingIncludes: {
      '/api/**/*': ['../backend/data/planning-examples.json', '../backend/voice/model.json'],
    },
    async headers() {
      return [
        { source: '/:path*', headers: [{ key: 'X-Content-Type-Options', value: 'nosniff' }] },
      ];
    },
  };
}
