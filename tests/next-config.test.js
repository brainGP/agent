import test from 'node:test';
import assert from 'node:assert/strict';
import { resolve, relative } from 'node:path';
import {
  PHASE_DEVELOPMENT_SERVER,
  PHASE_PRODUCTION_BUILD,
  PHASE_PRODUCTION_SERVER,
} from 'next/constants.js';
import config from '../frontend/next.config.mjs';

test('dev caches are separate from production cleanup and isolated by port', () => {
  const original = process.env.API_NEXT_DEV_PORT;
  try {
    process.env.API_NEXT_DEV_PORT = '3000';
    const dev = resolve('frontend', config(PHASE_DEVELOPMENT_SERVER).distDir);
    const build = resolve('frontend', config(PHASE_PRODUCTION_BUILD).distDir);
    assert(relative(build, dev).startsWith('..'));
    assert(relative(dev, build).startsWith('..'));
    assert.equal(config(PHASE_PRODUCTION_BUILD).distDir, '.next');
    assert.equal(config(PHASE_PRODUCTION_SERVER).distDir, '.next');
    process.env.API_NEXT_DEV_PORT = '3001';
    assert.notEqual(resolve('frontend', config(PHASE_DEVELOPMENT_SERVER).distDir), dev);
    delete process.env.API_NEXT_DEV_PORT;
    assert.equal(config(PHASE_DEVELOPMENT_SERVER).distDir, '.next-dev/default');
    process.env.API_NEXT_DEV_PORT = '../bad';
    assert.equal(config(PHASE_DEVELOPMENT_SERVER).distDir, '.next-dev/default');
  } finally {
    if (original === undefined) delete process.env.API_NEXT_DEV_PORT;
    else process.env.API_NEXT_DEV_PORT = original;
  }
});
