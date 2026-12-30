// Recebe o que o YouTube manda e toca pelo Music Assistant, usando o Home Assistant.
import { Player, PLAYER_STATUSES as S, AUTOPLAY_MODES } from 'yt-cast-receiver';

const espera = ms => new Promise(r => setTimeout(r, ms));
const FIM = 15;       // s: trocou de musica faltando menos que isso = acabou
const ADIANTA = 25;   // s: quando deixar a proxima ja na fila

export class Casa {
  constructor({ url, token, entidade, conectar }) { Object.assign(this, { url, token, entidade, conectar }); }
  async #pede(caminho, corpo) {
    const r = await fetch(this.url + caminho, {
      method: corpo ? 'POST' : 'GET', body: corpo && JSON.stringify(corpo),
      headers: { Authorization: `Bearer ${this.token}`, 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(45000)
    });
    if (!r.ok) throw Error(`HA respondeu ${r.status} em ${caminho}`);
    return r.json();
  }
  servico(dominio, nome, dados = {}, entidade = this.entidade) {
    return this.#pede(`/api/services/${dominio}/${nome}`, { entity_id: entidade, ...dados });
  }
  async estado() {
    const e = await this.#pede(`/api/states/${this.entidade}`), a = e.attributes || {};
    let pos = a.media_position || 0;
    if (e.state === 'playing' && a.media_position_updated_at) pos += (Date.now() - Date.parse(a.media_position_updated_at)) / 1000;
    const dur = a.media_duration || 0;
    return { estado: e.state, id: a.media_content_id || '', pos: Math.max(0, dur ? Math.min(pos, dur) : pos), dur,
      vol: Math.round((a.volume_level ?? 0.5) * 100), mudo: !!a.is_volume_muted };
  }
}

export class Tocador extends Player {
  constructor(casa, { provedor, passo = 1500, esperaTocar = 60000, atrasoParar = 1200 }) {
    super();
    Object.assign(this, { casa, provedor, esperaTocar, atrasoParar });
    this.meu = false; this.conteudo = null; this.naFila = null; this.pedido = 0; this.jaTocando = null;
    this.ult = { pos: 0, dur: 0, vol: 50, mudo: false, em: Date.now(), estado: 'idle' };
    this.relogio = setInterval(() => this.vigiar(), passo);
  }
  uri(id) { return `${this.provedor}://track/${id}`; }
  async ler() { const e = await this.casa.estado(); this.ult = { ...e, em: Date.now() }; return e; }

  async doPlay(video, posicao) {
    clearTimeout(this.parada);
    if (this.jaTocando === video.id) { this.jaTocando = null; this.meu = true; return true; }
    const n = ++this.pedido;
    this.meu = false; this.naFila = null;
    try {
      let antes = await this.ler();
      if (antes.estado === 'unavailable' && this.casa.conectar) {
        this.logger.info('[ytcast] caixa desconectada, conectando');
        const [d, s] = this.casa.conectar.split('.');
        await this.casa.servico(d, 'turn_on', {}, `${d}.${s}`);
        for (let i = 0; i < 30 && antes.estado === 'unavailable'; i++) { await espera(2000); antes = await this.ler(); if (n !== this.pedido) return false; }
      }
      if (antes.estado === 'unavailable') { this.logger.error('[ytcast] caixa nao conectou'); return false; }
      await this.casa.servico('music_assistant', 'play_media', { media_id: this.uri(video.id), media_type: 'track', enqueue: 'replace' });
      for (const fim = Date.now() + this.esperaTocar; Date.now() < fim; await espera(700)) {
        if (n !== this.pedido) return false;
        const e = await this.ler();
        if (e.estado === 'playing' && e.id && (e.id.includes(video.id) || e.id !== antes.id)) {
          this.conteudo = e.id;
          if (posicao > 5) { await this.casa.servico('media_player', 'media_seek', { seek_position: posicao }); await this.ler(); }
          if (n !== this.pedido) return false;
          this.meu = true;
          return true;
        }
      }
      this.logger.error(`[ytcast] ${video.id} nao comecou a tocar`);
    } catch (e) { this.logger.error('[ytcast] falha ao tocar:', e.message); }
    return false;
  }
  async #manda(servico, dados) {
    try { await this.casa.servico('media_player', servico, dados); await this.ler(); return true; }
    catch (e) { this.logger.error(`[ytcast] ${servico}:`, e.message); return false; }
  }
  doPause() { return this.#manda('media_pause'); }
  doResume() { return this.#manda('media_play'); }
  doSeek(p) { return this.#manda('media_seek', { seek_position: p }); }
  async doSetVolume(v) {
    const ok = await this.#manda('volume_set', { volume_level: v.level / 100 });
    if (ok && v.muted !== this.ult.mudo) await this.#manda('volume_mute', { is_volume_muted: v.muted });
    return ok;
  }
  // Parar espera um instante: ao trocar de video o YouTube manda parar e tocar em seguida.
  // So para o que foi este programa que tocou.
  async doStop() {
    this.pedido++;
    if (this.meu) {
      clearTimeout(this.parada);
      this.parada = setTimeout(() => this.#manda('media_stop'), this.atrasoParar);
    }
    this.meu = false; this.naFila = null;
    return true;
  }
  async doGetVolume() { return { level: this.ult.vol, muted: this.ult.mudo }; }
  async doGetDuration() { return Math.round(this.ult.dur); }
  async doGetPosition() {
    const { pos, dur, em, estado } = this.ult;
    const p = pos + (estado === 'playing' ? (Date.now() - em) / 1000 : 0);
    return Math.round(dur ? Math.min(p, dur) : p);
  }
  proximo() { return this.queue.getState().next || (this.autoplayMode === AUTOPLAY_MODES.ENABLED ? this.queue.autoplay : null); }

  async vigiar() {
    if (!this.meu || this.vigiando) return;
    this.vigiando = true;
    try {
      const antes = this.ult, n = this.pedido, e = await this.ler();
      if (!this.meu || n !== this.pedido) return;
      const parado = !['playing', 'paused', 'buffering'].includes(e.estado);
      if (parado || e.id !== this.conteudo) {
        const veioDaFila = !parado && this.naFila && e.id.includes(this.naFila);
        const acabou = antes.dur > 0 && antes.pos >= antes.dur - FIM;
        this.meu = false;
        await this.notifyExternalStateChange(S.STOPPED);
        if (veioDaFila) { this.conteudo = e.id; this.jaTocando = this.naFila; this.naFila = null; await this.next(); }
        else if (acabou && !(await this.next()) && !parado) await this.#manda('media_stop');
        return;   // se nao foi nenhum dos dois, outra pessoa escolheu outra coisa: deixa tocar
      }
      if (e.estado === 'paused' && this.status === S.PLAYING) await this.notifyExternalStateChange(S.PAUSED);
      else if (e.estado === 'playing' && this.status === S.PAUSED) await this.notifyExternalStateChange(S.PLAYING);
      else if (Math.abs(e.vol - antes.vol) > 1 || Math.abs(e.dur - antes.dur) > 2) await this.notifyExternalStateChange();
      if (e.estado === 'playing' && !this.naFila && e.dur > 0 && e.dur - e.pos < ADIANTA) {
        const v = this.proximo();
        if (v) { this.naFila = v.id; await this.casa.servico('music_assistant', 'play_media', { media_id: this.uri(v.id), media_type: 'track', enqueue: 'replace_next' }); }
      }
    } catch (e) { this.logger.warn('[ytcast] vigia:', e.message); }
    finally { this.vigiando = false; }
  }
}
