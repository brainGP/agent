export function startPort(value = 3000) {
  const port = Number(value);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('PORT must be an integer from 1 to 65535.');
  }
  return port;
}

export async function listen(server, { host, port, fallback = false, onBusy = () => {} }) {
  for (let candidate = port; candidate <= 65535; candidate++) {
    try {
      await new Promise((resolve, reject) => {
        const error = (error) => {
          server.off('listening', ready);
          reject(error);
        };
        const ready = () => {
          server.off('error', error);
          resolve();
        };
        server.once('error', error);
        server.once('listening', ready);
        server.listen({ host, port: candidate, exclusive: true });
      });
      return candidate;
    } catch (error) {
      if (!fallback || error.code !== 'EADDRINUSE' || candidate === 65535) throw error;
      onBusy(candidate);
    }
  }
}
