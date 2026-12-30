// Testes isolados: HA de mentira, nada toca de verdade.
import http from 'node:http'; import assert from 'node:assert';
import { Casa, Tocador } from './tocador.mjs'; import { PLAYER_STATUSES as S } from 'yt-cast-receiver';
const dorme = ms => new Promise(r => setTimeout(r, ms));
let st, cham;
const srv = http.createServer((q, r) => { let b = ''; q.on('data', d => b += d); q.on('end', () => {
  if (q.method === 'POST') { const s = q.url.split('/').slice(-2).join('.'), d = JSON.parse(b); cham.push([s, d]);
    if (s === 'music_assistant.play_media' && d.enqueue === 'replace') Object.assign(st, { state: 'playing', id: d.media_id, pos: 0, dur: 200 });
    if (s === 'media_player.media_pause') st.state = 'paused'; if (s === 'media_player.media_play') st.state = 'playing';
    if (s === 'media_player.media_stop') st.state = 'idle'; if (s === 'media_player.media_seek') st.pos = d.seek_position;
    if (s === 'media_player.volume_set') st.vol = d.volume_level; if (s === 'script.turn_on') st.state = 'idle'; r.end('[]'); }
  else r.end(JSON.stringify({ state: st.state, attributes: { media_content_id: st.id, media_position: st.pos, media_duration: st.dur, volume_level: st.vol } })); }); });
await new Promise(r => srv.listen(0, '127.0.0.1', r));
const casa = new Casa({ url: `http://127.0.0.1:${srv.address().port}`, token: 'x', entidade: 'media_player.t', conectar: 'script.c' });
const nomes = () => cham.map(c => c[0]);
async function novo(prox) {
  st = { state: 'idle', id: '', pos: 0, dur: 0, vol: .5 }; cham = [];
  const t = new Tocador(casa, { provedor: 'yt', passo: 40, esperaTocar: 2000, atrasoParar: 80 });
  t.setLogger({ info() {}, debug() {}, warn: console.log, error: console.log, setLevel() {} });
  t.proximo = () => prox && { id: prox };
  t.nexts = 0; t.next = async function () { this.nexts++; return prox ? this.play({ id: prox }) : false; };
  // play() da peca usa a fila dela (rede); aqui so o que interessa
  t.queue.setAsCurrent = () => {}; return t;
}
let ok = 0; async function caso(nome, prox, f) { const t = await novo(prox); try { await f(t); ok++; console.log('ok ', nome); } catch (e) { console.log('ERRO', nome, e.message); process.exitCode = 1; } clearInterval(t.relogio); clearTimeout(t.parada); }
await caso('toca, pausa, volta, busca e volume', null, async t => {
  assert(await t.play({ id: 'AAA' }, 30)); assert.equal(st.pos, 30); assert.equal(t.status, S.PLAYING);
  await t.pause(); assert.equal(st.state, 'paused'); await t.resume(); assert.equal(st.state, 'playing');
  await t.seek(90); assert.equal(st.pos, 90); await t.setVolume({ level: 20, muted: false }); assert.equal(st.vol, .2); });
await caso('trocar de video nao manda parar', null, async t => { await t.play({ id: 'AAA' }); await t.play({ id: 'BBB' }); await dorme(200); assert(!nomes().includes('media_player.media_stop')); assert(st.id.endsWith('BBB')); });
await caso('desconectar para a musica', null, async t => { await t.play({ id: 'AAA' }); await t.stop(); await dorme(200); assert.equal(st.state, 'idle'); });
await caso('proxima entra pela fila sem corte', 'BBB', async t => { await t.play({ id: 'AAA' }); st.pos = 190; await dorme(150);
  assert(cham.some(c => c[1].enqueue === 'replace_next' && c[1].media_id.endsWith('BBB'))); st.id = 'yt://track/BBB'; st.pos = 0; t.proximo = () => null; await dorme(200);
  assert.equal(t.nexts, 1); assert.equal(t.status, S.PLAYING); assert.equal(cham.filter(c => c[1].enqueue === 'replace').length, 1); assert(!nomes().includes('media_player.media_stop')); });
await caso('acabou sem proxima: para', null, async t => { await t.play({ id: 'AAA' }); st.pos = 195; await dorme(120); st.id = 'yt://track/parecida'; st.pos = 0; await dorme(200); assert.equal(st.state, 'idle'); assert.equal(t.status, S.STOPPED); });
await caso('outra pessoa trocou: nao mexe', 'BBB', async t => { await t.play({ id: 'AAA' }); st.pos = 60; await dorme(100); st.id = 'spotify_connect://x'; await dorme(150); assert.equal(t.status, S.STOPPED); await t.stop(); await dorme(150);
  assert.equal(t.nexts, 0); assert.equal(st.state, 'playing'); assert(!nomes().includes('media_player.media_stop')); });
await caso('caixa desligada: conecta e toca', null, async t => { st.state = 'unavailable'; assert(await t.play({ id: 'AAA' })); assert.equal(cham[0][0], 'script.turn_on'); assert.equal(cham[0][1].entity_id, 'script.c'); });
await caso('pausar por fora avisa o celular', null, async t => { await t.play({ id: 'AAA' }); await dorme(60); st.state = 'paused'; await dorme(120); assert.equal(t.status, S.PAUSED); st.state = 'playing'; await dorme(120); assert.equal(t.status, S.PLAYING); });
console.log(ok, 'de 8'); srv.close(); process.exit(ok === 8 ? 0 : 1);
