import { database } from './database.js';
export { DEFAULT_SETTINGS } from './settings.js';
export const { repository } =
  database.kind === 'mongodb'
    ? await import('./repositories/mongo.js')
    : await import('./repositories/sql.js');
