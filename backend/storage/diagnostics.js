export function isAtlasLocalOverride(uri) {
  try {
    const url = new URL(uri);
    return (
      url.protocol === 'mongodb+srv:' &&
      url.hostname.endsWith('.mongodb.net') &&
      url.searchParams.get('replicaSet') === 'rs0'
    );
  } catch {
    return false;
  }
}
export function mongoDiagnostic(error, uri) {
  if (isAtlasLocalOverride(uri))
    return 'The Atlas URL forces replicaSet=rs0, which belongs to the local setup. Remove that query parameter or copy the Atlas Drivers connection string again. Atlas SRV discovery supplies its own replica-set name.';
  const servers = [...(error.reason?.servers?.values?.() || [])];
  const codes = new Set([
    error.code,
    error.cause?.code,
    ...servers.flatMap((server) => [server.error?.code, server.error?.cause?.code]),
  ]);
  if (codes.has('EPERM') || codes.has('EACCES'))
    return 'MongoDB network access was denied by this environment. Run npm run db:check from your own terminal to verify the configured connection.';
  if (error.code === 18 || error.name === 'MongoAuthenticationError')
    return 'MongoDB authentication failed. Check the database user/password and URL-encode special characters in the password. Use a database user, not the Atlas account login.';
  if (codes.has('ENOTFOUND') || (codes.has('ECONNREFUSED') && error.syscall?.startsWith('query')))
    return 'MongoDB DNS discovery failed. Check DNS/network access and use the connection string provided by Atlas.';
  if (error.reason?.type === 'ReplicaSetNoPrimary')
    return 'MongoDB could not find a primary. Check the replicaSet option and advertised member addresses. For Atlas, use its Drivers URL and allow your current IP in Network Access; for local MongoDB, run npm run setup:mongodb.';
  if (error.name === 'MongoServerSelectionError')
    return 'MongoDB is unreachable. Check that the database is running, your network permits access, and Atlas Network Access includes your current IP. Then run npm run db:check.';
  if (error.name === 'MongoParseError' || error.name === 'MongoInvalidArgumentError')
    return 'MongoDB URL is invalid. Check MONGO_URL/MONGODB_URI formatting and URL-encode the username and password.';
  return 'MongoDB initialization failed. Verify the database connection and replica-set configuration with npm run db:check.';
}
