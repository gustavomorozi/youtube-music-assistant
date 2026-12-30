import { readFileSync } from 'node:fs';
import YouTubeCastReceiver, { Constants, PLAYER_STATUSES, DefaultDataStore } from 'yt-cast-receiver';
import { Casa, Tocador } from './tocador.mjs';

const c = JSON.parse(readFileSync(new URL('./config.json', import.meta.url)));
const token = readFileSync(`${process.env.CREDENTIALS_DIRECTORY}/ha_token`, 'utf8').trim();
const tocador = new Tocador(new Casa({ ...c, token }), c);
const guarda = new DefaultDataStore();
await new Promise(r => setTimeout(r, 1000)); // ele abre os arquivos sozinho, sem avisar quando terminou
const receptor = new YouTubeCastReceiver(tocador, {
  dial: { port: c.porta }, device: { name: c.nome, screenName: c.nome, brand: 'Music Assistant', model: 'ytcast' },
  // Celular dormiu ou saiu do Wi-Fi: a musica continua. So para se a pessoa desconectar.
  app: { resetPlayerOnDisconnectPolicy: Constants.RESET_PLAYER_ON_DISCONNECT_POLICIES.ALL_EXPLICITLY_DISCONNECTED },
  dataStore: guarda, logLevel: Constants.LOG_LEVELS.INFO
});
receptor.on('senderConnect', s => console.log('[ytcast] entrou', s.app?.name || s.client?.name || ''));
receptor.on('senderDisconnect', () => console.log('[ytcast] saiu'));
receptor.on('terminate', e => { console.error('[ytcast] encerrou:', e?.message); process.exit(1); });
await receptor.start();
console.log('[ytcast] pronto');
// O YouTube deixa de aceitar um identificador velho; reinicia parado, a cada 4 dias, e a peca renova.
setInterval(() => {
  if (process.uptime() > 4 * 86400 && !receptor.getConnectedSenders().length && ![PLAYER_STATUSES.PLAYING, PLAYER_STATUSES.PAUSED, PLAYER_STATUSES.LOADING].includes(tocador.status)) process.exit(0);
}, 3600e3);
process.on('SIGTERM', async () => { await Promise.race([receptor.stop().catch(() => {}), new Promise(r => setTimeout(r, 4000))]); process.exit(0); });
