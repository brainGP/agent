import { basename, dirname, join } from 'node:path';
import { existsSync } from 'node:fs';

// npm workspace commands run from the package directory; root commands and
// deployed functions may run from the repository/container root.
const cwd = process.cwd();
export const projectRoot =
  process.env.PROJECT_ROOT ||
  (['frontend', 'backend'].includes(basename(cwd)) ? dirname(cwd) : cwd);
export const frontendRoot = join(projectRoot, 'frontend');
export const backendRoot = join(projectRoot, 'backend');
// Preserve pre-workspace local databases/models without moving open DB files.
export const runtimeDataRoot = existsSync(join(projectRoot, 'server/data'))
  ? join(projectRoot, 'server/data')
  : join(backendRoot, 'data');
