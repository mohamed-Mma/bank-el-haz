// شات اللعب الأونلاين. الكلام بيتعرض بـ textContent دايماً (مفيش حقن HTML)
const QUICK = ['دورك يا معلم', 'تبيع لي الدولة دي؟', 'موافق', 'لأ مش هينفع', 'حظك حلو!'];
let ui = null;
let unread = 0;
let send = () => false;

function setUnread(n) {
  unread = n;
  ui.badge.textContent = n > 9 ? '9+' : String(n);
  ui.badge.hidden = !n;
}

export function initChat(sendFn) {
  send = sendFn;
  const root = document.createElement('div');
  root.className = 'chat';
  root.hidden = true;
  root.innerHTML = `
    <div class="chat-box" hidden>
      <div class="chat-list" role="log" aria-live="polite"></div>
      <div class="chat-quick"></div>
      <div class="chat-form">
        <input type="text" maxlength="120" placeholder="اكتب رسالتك" aria-label="رسالة">
        <button class="btn gold sm chat-send" type="button">إرسال</button>
      </div>
    </div>
    <button class="chat-toggle" type="button" aria-expanded="false" aria-label="الشات">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><path d="M4 4h16v12H10l-5 4v-4H4z"/><path d="M8 9h8M8 12h5"/></svg>
      <span class="chat-badge" hidden></span>
    </button>`;
  document.getElementById('screen-game').appendChild(root);
  const q = (s) => root.querySelector(s);
  ui = { root, box: q('.chat-box'), list: q('.chat-list'), input: q('input'), toggle: q('.chat-toggle'), badge: q('.chat-badge') };

  const submit = (text) => {
    const clean = text.trim();
    return !!clean && send(clean) !== false;
  };
  const submitInput = () => { if (submit(ui.input.value)) ui.input.value = ''; };
  q('.chat-send').addEventListener('click', submitInput);
  ui.input.addEventListener('keydown', (e) => { if (e.key === 'Enter') submitInput(); });
  for (const text of QUICK) {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = text;
    b.addEventListener('click', () => submit(text));
    q('.chat-quick').appendChild(b);
  }
  ui.toggle.addEventListener('click', () => {
    ui.box.hidden = !ui.box.hidden;
    ui.toggle.setAttribute('aria-expanded', String(!ui.box.hidden));
    if (!ui.box.hidden) { setUnread(0); ui.list.scrollTop = ui.list.scrollHeight; ui.input.focus(); }
  });
}

export function addChatMessage(m, mine) {
  if (!ui) return;
  const row = document.createElement('p');
  const who = document.createElement('b');
  who.textContent = m.name + ': ';
  who.style.color = m.color;
  row.append(who, document.createTextNode(m.text));
  ui.list.appendChild(row);
  while (ui.list.children.length > 60) ui.list.firstChild.remove();
  ui.list.scrollTop = ui.list.scrollHeight;
  if (ui.box.hidden && !mine) setUnread(unread + 1);
}

export function showChat(visible) { if (ui) ui.root.hidden = !visible; }

export function resetChat() {
  if (!ui) return;
  ui.list.textContent = '';
  ui.box.hidden = true;
  ui.root.hidden = true;
  setUnread(0);
}
