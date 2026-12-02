// Online multiplayer over WebRTC (PeerJS). Star topology: the host's browser is the room; everyone connects to it and
// the host relays messages. PeerJS's free public broker is only used to introduce peers; game data then flows
// peer-to-peer. Test/self-host: add ?peerhost=host&peerport=9000&peerpath=/ to the URL to use your own PeerJS server.

const ALPH = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const PREFIX = 'fpvforge-room-';
export const randomCode = () => [...Array(5)].map(() => ALPH[Math.floor(Math.random() * ALPH.length)]).join('');

function peerOptions() {
  const q = new URLSearchParams(location.search), o = { debug: 0 };
  if (q.get('peerhost')) { o.host = q.get('peerhost'); o.port = +(q.get('peerport') || 9000); o.path = q.get('peerpath') || '/'; o.secure = q.get('peersecure') === '1'; }
  o.config = { iceServers: [{ urls: 'stun:stun.l.google.com:19302' }, { urls: 'stun:global.stun.twilio.com:3478' }] };
  return o;
}

export class Net {
  constructor(handlers) {
    this.h = handlers; // { status(text, kind), players(map), state(id, s), session(s), chat(name, text), msg(id, m) }
    this.peer = null; this.isHost = false; this.code = null; this.myId = null;
    this.conns = new Map();   // host: peerId -> conn ; client: 'host' -> conn
    this.players = new Map(); // id -> { id, name, profile, s, t, ping }
    this.session = null;
  }
  get active() { return !!this.peer && (this.isHost || this.conns.size > 0); }
  _peer(id) {
    if (typeof Peer === 'undefined') throw new Error('Multiplayer library failed to load');
    return new Peer(id, peerOptions());
  }
  host(name, profile, tries = 0) {
    this.leave(true);
    const code = randomCode();
    this.isHost = true; this.code = code; this.name = name; this.profile = profile;
    this.h.status('Creating room…', 'busy');
    const peer = this.peer = this._peer(PREFIX + code);
    peer.on('open', id => {
      this.myId = id;
      this.players.set(id, { id, name, profile, s: null, t: 0, host: true });
      this.h.status(`Room ${code} is open. Share the code with your friends.`, 'ok'); this.h.players(this.players);
    });
    peer.on('connection', conn => this._hostConn(conn));
    peer.on('error', e => {
      if (e.type === 'unavailable-id' && tries < 3) return this.host(name, profile, tries + 1);
      this.h.status(netError(e), 'err');
    });
    peer.on('disconnected', () => { if (this.peer === peer && !peer.destroyed) peer.reconnect(); });
    return code;
  }
  _hostConn(conn) {
    conn.on('data', m => {
      if (!m || typeof m !== 'object') return;
      const id = conn.peer;
      if (m.t === 'hello') {
        if (this.players.size >= 8) { conn.send({ t: 'full' }); setTimeout(() => conn.close(), 300); return; }
        this.conns.set(id, conn);
        const p = { id, name: String(m.name || 'Pilot').slice(0, 16), profile: m.profile, s: null, t: 0 };
        this.players.set(id, p);
        conn.send({ t: 'welcome', id, players: [...this.players.values()].map(pl => ({ id: pl.id, name: pl.name, profile: pl.profile, host: pl.host })), session: this.session });
        this._bcast({ t: 'join', id, name: p.name, profile: p.profile }, id);
        this.h.players(this.players); this.h.chat(null, `${p.name} joined`);
        return;
      }
      if (!this.players.has(id)) return;
      if (m.t === 'st') { const p = this.players.get(id); p.s = m.s; p.t = performance.now(); this.h.state(id, m.s); this._bcast({ t: 'st', id, s: m.s }, id); }
      else if (m.t === 'chat') { const p = this.players.get(id); const text = String(m.text || '').slice(0, 140); this.h.chat(p.name, text); this._bcast({ t: 'chat', name: p.name, text }, id); }
      else if (m.t === 'ping') conn.send({ t: 'pong', ts: m.ts });
      else if (m.t === 'ev') { this.h.msg(id, m); this._bcast({ ...m, id }, id); }
      else if (m.t === 'prof') { const p = this.players.get(id); p.profile = m.profile; p.name = String(m.name || p.name).slice(0, 16); this._bcast({ t: 'prof', id, profile: m.profile, name: p.name }, id); this.h.players(this.players); }
    });
    const gone = () => {
      const id = conn.peer; if (!this.conns.has(id)) return;
      this.conns.delete(id); const p = this.players.get(id); this.players.delete(id);
      this._bcast({ t: 'leave', id }); this.h.players(this.players); if (p) this.h.chat(null, `${p.name} left`);
    };
    conn.on('close', gone); conn.on('error', gone);
  }
  join(code, name, profile) {
    this.leave(true);
    code = String(code || '').trim().toUpperCase();
    if (code.length < 4) { this.h.status('Enter the room code your friend shared', 'err'); return; }
    this.isHost = false; this.code = code; this.name = name; this.profile = profile;
    this.h.status(`Joining ${code}…`, 'busy');
    const peer = this.peer = this._peer(undefined);
    peer.on('open', id => {
      this.myId = id;
      const conn = peer.connect(PREFIX + code, { reliable: true, serialization: 'json' });
      const timer = setTimeout(() => { if (!this.conns.size) this.h.status(`Couldn't reach room ${code}. Check the code; the host must keep the game open.`, 'err'); }, 12000);
      conn.on('open', () => { clearTimeout(timer); this.conns.set('host', conn); conn.send({ t: 'hello', name, profile }); });
      conn.on('data', m => this._clientMsg(m));
      conn.on('close', () => { if (this.peer === peer) { this.h.status('Disconnected from the room', 'err'); this.players.clear(); this.h.players(this.players); this.conns.clear(); } });
    });
    peer.on('error', e => this.h.status(e.type === 'peer-unavailable' ? `Room ${code} not found. Check the code (the host must be in the game).` : netError(e), 'err'));
  }
  _clientMsg(m) {
    if (!m || typeof m !== 'object') return;
    if (m.t === 'welcome') {
      this.players.clear();
      for (const p of m.players) this.players.set(p.id, { ...p, s: null, t: 0 });
      this.session = m.session; this.h.status(`Joined room ${this.code}`, 'ok'); this.h.players(this.players);
      if (m.session) this.h.session(m.session);
      this._pingTimer = setInterval(() => this._send({ t: 'ping', ts: performance.now() }), 2000);
    } else if (m.t === 'full') this.h.status('That room is full (8 pilots max)', 'err');
    else if (m.t === 'join') { this.players.set(m.id, { id: m.id, name: m.name, profile: m.profile, s: null, t: 0 }); this.h.players(this.players); this.h.chat(null, `${m.name} joined`); }
    else if (m.t === 'leave') { const p = this.players.get(m.id); this.players.delete(m.id); this.h.players(this.players); if (p) this.h.chat(null, `${p.name} left`); }
    else if (m.t === 'st') { const p = this.players.get(m.id); if (p) { p.s = m.s; p.t = performance.now(); } this.h.state(m.id, m.s); }
    else if (m.t === 'session') { this.session = m.s; this.h.session(m.s); }
    else if (m.t === 'chat') this.h.chat(m.name, m.text);
    else if (m.t === 'pong') { this.ping = Math.round(performance.now() - m.ts); }
    else if (m.t === 'ev') this.h.msg(m.id, m);
    else if (m.t === 'prof') { const p = this.players.get(m.id); if (p) { p.profile = m.profile; p.name = m.name; this.h.players(this.players); } }
  }
  _send(m) { const c = this.conns.get('host'); if (c && c.open) c.send(m); }
  _bcast(m, except) { for (const [id, c] of this.conns) if (id !== except && c.open) c.send(m); }
  sendState(s) {
    if (!this.peer) return;
    if (this.isHost) { const me = this.players.get(this.myId); if (me) me.s = s; this._bcast({ t: 'st', id: this.myId, s }); }
    else this._send({ t: 'st', s });
  }
  setSession(s) { if (!this.isHost) return; this.session = s; this._bcast({ t: 'session', s }); this.h.session(s); }
  chat(text) {
    text = String(text || '').trim().slice(0, 140); if (!text) return;
    this.h.chat(this.name, text);
    if (this.isHost) this._bcast({ t: 'chat', name: this.name, text }); else this._send({ t: 'chat', text });
  }
  event(m) { // game events (race finish, battle score) to everyone
    m = { ...m, t: 'ev' };
    if (this.isHost) { this.h.msg(this.myId, m); this._bcast({ ...m, id: this.myId }); } else { this._send(m); this.h.msg(this.myId, m); }
  }
  updateProfile(name, profile) {
    this.name = name; this.profile = profile;
    const me = this.players.get(this.myId); if (me) { me.name = name; me.profile = profile; }
    if (this.isHost) this._bcast({ t: 'prof', id: this.myId, profile, name }); else this._send({ t: 'prof', profile, name });
  }
  leave(quiet) {
    clearInterval(this._pingTimer);
    for (const c of this.conns.values()) try { c.close(); } catch (e) { }
    this.conns.clear(); this.players.clear(); this.session = null;
    if (this.peer) try { this.peer.destroy(); } catch (e) { }
    this.peer = null; this.isHost = false; this.code = null;
    if (!quiet) { this.h.status('Not in a room', ''); this.h.players(this.players); }
  }
}
function netError(e) {
  const t = e && e.type;
  if (t === 'network' || t === 'server-error' || t === 'socket-error' || t === 'socket-closed') return 'Can\'t reach the multiplayer service. Check your internet connection and try again.';
  if (t === 'browser-incompatible') return 'This browser doesn\'t support WebRTC multiplayer.';
  return 'Multiplayer error: ' + (e && (e.message || t) || 'unknown');
}
