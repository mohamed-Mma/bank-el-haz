// مكالمة صوت وفيديو بين لاعبي الأونلاين (WebRTC عبر PeerJS، شبكة مباشرة بين الكل)
// كل لاعب داخل المكالمة بيعلن عن نفسه كل شوية عبر قناة اللعبة، فالمكالمة بتكمل حتى لو المضيف اتغيّر
import { getIceServers } from '../config.js';

const BEAT_MS = 4000;
const EXPIRE_MS = 15000;

let ui = null;
let signal = () => false;
let notify = () => {};
let myId = () => null;
let session = null; // null يعني إنت برا المكالمة

const ICON_MIC = '<path d="M12 3a3 3 0 0 0-3 3v5a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3zM5 11a7 7 0 0 0 14 0M12 18v3"/>';
const ICON_CAM = '<path d="M3 7h12v10H3zM15 10l6-3v10l-6-3"/>';
const ICON_CALL = '<path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A15 15 0 0 1 3 6a2 2 0 0 1 2-2z"/>';
const svg = (d) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;

export function initCall({ send, me, onError }) {
  signal = send;
  myId = me;
  notify = onError;
  const root = document.createElement('div');
  root.className = 'call';
  root.hidden = true;
  root.innerHTML = `
    <div class="call-tiles" hidden></div>
    <div class="call-bar">
      <button type="button" class="call-btn call-join">${svg(ICON_CALL)}</button>
      <button type="button" class="call-btn call-mic" hidden>${svg(ICON_MIC)}</button>
      <button type="button" class="call-btn call-cam" hidden>${svg(ICON_CAM)}</button>
    </div>`;
  document.getElementById('screen-game').appendChild(root);
  const q = (s) => root.querySelector(s);
  ui = { root, tiles: q('.call-tiles'), join: q('.call-join'), mic: q('.call-mic'), cam: q('.call-cam') };
  ui.join.addEventListener('click', () => (session ? leaveCall() : joinCall()));
  ui.mic.addEventListener('click', toggleMic);
  ui.cam.addEventListener('click', toggleCam);
  ui.tiles.addEventListener('click', playAll); // لو المتصفح منع التشغيل التلقائي
  paint();
}

function paint() {
  const on = !!session;
  const set = (btn, label, off) => {
    btn.title = label;
    btn.setAttribute('aria-label', label);
    btn.classList.toggle('off', off);
  };
  set(ui.join, on ? 'اخرج من المكالمة' : 'ادخل المكالمة', on);
  ui.mic.hidden = ui.cam.hidden = ui.tiles.hidden = !on;
  if (!on) return;
  set(ui.mic, session.mic ? 'اقفل المايك' : 'افتح المايك', !session.mic);
  set(ui.cam, session.cam ? 'اقفل الكاميرا' : 'افتح الكاميرا', !session.cam);
}

function makeTile(label, stream, mine) {
  const el = document.createElement('figure');
  el.className = 'call-tile novideo';
  const video = document.createElement('video');
  video.autoplay = true;
  video.playsInline = true;
  video.muted = mine; // ما تسمعش صوتك
  video.srcObject = stream;
  const cap = document.createElement('figcaption');
  cap.textContent = label;
  el.append(video, cap);
  ui.tiles.appendChild(el);
  return { el, video, cap };
}

function playAll() {
  ui.tiles.querySelectorAll('video').forEach((v) => v.play().catch(() => {}));
}

// مسار فيديو فاضي يحجز مكان الكاميرا، فنقدر نشغّلها بعدين من غير ما نعيد الاتصال
function blankTrack() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 2;
  const ctx = canvas.getContext('2d');
  const track = canvas.captureStream(1).getVideoTracks()[0];
  ctx.fillRect(0, 0, 2, 2);
  return track;
}

let joining = false;
async function joinCall() {
  if (joining || session) return;
  if (!window.Peer || !navigator.mediaDevices) {
    notify('المكالمة محتاجة متصفح حديث ورابط https');
    return;
  }
  joining = true;
  const ticket = generation;
  let mic;
  try {
    mic = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
  } catch (e) {
    notify('مش قادر أفتح المايك. اسمح للموقع يستخدمه وجرّب تاني');
    joining = false;
    return;
  }
  joining = false;
  if (ticket !== generation) { mic.getTracks().forEach((t) => t.stop()); return; } // خرجت من الغرفة وإنت مستني الإذن

  const blank = blankTrack();
  const stream = new MediaStream([mic.getAudioTracks()[0], blank]);
  const s = { stream, blank, camTrack: null, mic: true, cam: false, members: new Map(), pending: new Map(), peerId: null };
  session = s;
  s.self = makeTile('إنت', stream, true);
  s.peer = new window.Peer(undefined, { debug: 1, config: { iceServers: getIceServers() } });
  s.peer.on('open', (id) => {
    s.peerId = id;
    announce();
    s.timer = setInterval(tick, BEAT_MS);
  });
  s.peer.on('call', (call) => {
    const member = [...s.members.values()].find((m) => m.peerId === call.peer);
    if (member) answer(member, call);
    else s.pending.set(call.peer, call); // إعلانه لسه ما وصلش
  });
  s.peer.on('disconnected', () => { if (!s.peer.destroyed) s.peer.reconnect(); });
  s.peer.on('error', (err) => {
    if (err.type === 'peer-unavailable') return;
    if (!s.peerId) { notify('المكالمة ما اتصلتش، جرّب تاني'); leaveCall(); }
  });
  paint();
}

function announce() {
  if (session && session.peerId) signal({ peerId: session.peerId, mic: session.mic, cam: session.cam });
}

function tick() {
  announce();
  for (const [playerId, m] of session.members) if (Date.now() - m.seen > EXPIRE_MS) drop(playerId);
}

function drop(playerId) {
  const m = session.members.get(playerId);
  if (!m) return;
  session.members.delete(playerId);
  if (m.call) m.call.close();
  m.tile.el.remove();
}

function wire(member, call) {
  member.call = call;
  call.on('stream', (remote) => {
    if (member.call !== call) return;
    member.tile.video.srcObject = remote;
    member.tile.video.play().catch(() => {});
  });
  const gone = () => { if (member.call === call) member.call = null; }; // الإعلان الجاي يعيد المحاولة
  call.on('close', gone);
  call.on('error', gone);
  const pc = call.peerConnection;
  if (pc) pc.addEventListener('iceconnectionstatechange', () => {
    if (pc.iceConnectionState === 'failed') { gone(); call.close(); }
  });
}

function answer(member, call) {
  if (member.call) member.call.close();
  call.answer(session.stream);
  wire(member, call);
}

// رسالة مكالمة جاية من قناة اللعبة
export function onCallSignal(data) {
  const s = session;
  if (!s || !s.peerId || data.playerId === myId()) return;
  let m = s.members.get(data.playerId);
  if (!data.peerId) { drop(data.playerId); return; }
  if (m && m.peerId !== data.peerId) { drop(data.playerId); m = null; }
  const isNew = !m;
  if (isNew) {
    m = { peerId: data.peerId, call: null, tile: makeTile(data.name, null, false) };
    s.members.set(data.playerId, m);
    announce(); // عشان الوافد الجديد يعرفني على طول
  }
  m.seen = Date.now();
  m.tile.el.classList.toggle('novideo', !data.cam);
  m.tile.cap.textContent = data.mic ? data.name : `${data.name} (المايك مقفول)`;

  const waiting = s.pending.get(data.peerId);
  if (waiting) {
    s.pending.delete(data.peerId);
    answer(m, waiting);
  } else if (!m.call && s.peerId < data.peerId) { // طرف واحد بس هو اللي يتصل
    const call = s.peer.call(data.peerId, s.stream);
    if (call) wire(m, call);
  }
}

function toggleMic() {
  session.mic = !session.mic;
  session.stream.getAudioTracks().forEach((t) => { t.enabled = session.mic; });
  announce();
  paint();
}

function setVideoTrack(track) {
  const s = session;
  s.stream.getVideoTracks().forEach((t) => s.stream.removeTrack(t));
  s.stream.addTrack(track);
  s.self.video.srcObject = s.stream;
  for (const m of s.members.values()) {
    const sender = m.call && m.call.peerConnection && m.call.peerConnection.getSenders().find((x) => x.track && x.track.kind === 'video');
    if (sender) sender.replaceTrack(track).catch(() => {});
  }
}

let switching = false;
async function toggleCam() {
  const s = session;
  if (switching) return;
  switching = true;
  try {
    if (s.cam) {
      setVideoTrack(s.blank);
      s.camTrack.stop(); // يطفي لمبة الكاميرا فعلاً
      s.camTrack = null;
      s.cam = false;
    } else {
      const media = await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 320 }, height: { ideal: 240 }, facingMode: 'user' } });
      const track = media.getVideoTracks()[0];
      if (session !== s) { track.stop(); return; }
      s.camTrack = track;
      s.cam = true;
      setVideoTrack(track);
    }
    s.self.el.classList.toggle('novideo', !s.cam);
    announce();
    paint();
  } catch (e) {
    notify('مش قادر أفتح الكاميرا. اتأكد إنك سامح للموقع بيها');
  } finally {
    switching = false;
  }
}

let generation = 0;
export function leaveCall() {
  generation += 1;
  const s = session;
  if (!s) return;
  if (s.peerId) signal({ peerId: null });
  clearInterval(s.timer);
  for (const playerId of [...s.members.keys()]) drop(playerId);
  session = null;
  s.stream.getTracks().forEach((t) => t.stop());
  s.blank.stop();
  if (s.camTrack) s.camTrack.stop();
  s.peer.destroy();
  ui.tiles.textContent = '';
  paint();
}

export function showCall(visible) { if (ui) ui.root.hidden = !visible; }

export function resetCall() {
  leaveCall();
  showCall(false);
}
