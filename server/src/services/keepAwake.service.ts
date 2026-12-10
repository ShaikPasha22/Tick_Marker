/**
 * Render's free tier stops a web service after 15 minutes without incoming traffic,
 * and the next visitor then waits ~50s for it to boot. To prevent that, the server
 * calls its own public /health URL every 10 minutes; the request goes through
 * Render's proxy, so it counts as traffic.
 *
 * Render sets RENDER_EXTERNAL_URL on every web service, so this does nothing locally.
 * On a paid Render plan services never sleep and this can be removed.
 */
const PING_INTERVAL_MS = 10 * 60 * 1000;
const PING_TIMEOUT_MS = 30 * 1000;

export const startKeepAwake = (): void => {
  const baseUrl = process.env.RENDER_EXTERNAL_URL;
  if (!baseUrl) return;

  const url = `${baseUrl.replace(/\/$/, '')}/health`;

  const ping = async () => {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(PING_TIMEOUT_MS) });
      if (!res.ok) console.warn(`⚠️  Keep-awake ping got HTTP ${res.status}`);
    } catch (error) {
      console.warn('⚠️  Keep-awake ping failed:', (error as Error).message);
    }
  };

  setInterval(ping, PING_INTERVAL_MS).unref();
  console.log(`⏰ Keep-awake: pinging ${url} every ${PING_INTERVAL_MS / 60000} min`);
};
