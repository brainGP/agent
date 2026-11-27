export function mongoConnection(env = process.env) {
  const canonical = env.MONGODB_URI?.trim() || '';
  const alias = env.MONGO_URL?.trim() || '';
  if (canonical && alias && canonical !== alias)
    throw new Error('MONGO_URL and MONGODB_URI conflict. Configure just one MongoDB URL.');
  const legacy = env.DATABASE_URL?.trim() || '';
  return canonical || alias || (/^mongodb(?:\+srv)?:/.test(legacy) ? legacy : '');
}
