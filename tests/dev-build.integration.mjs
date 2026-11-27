// Explicit entrypoint: do not build concurrently with the regular test suite.
process.env.API_VERIFY_BUILD_ISOLATION = '1';
await import('./dev-watch.test.js');
