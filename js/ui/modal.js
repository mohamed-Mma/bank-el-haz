// نافذة منبثقة عامة
const stack = [];

export function ensureModalHost() {
  let host = document.getElementById('modal-host');
  if (!host) {
    host = document.createElement('div');
    host.id = 'modal-host';
    document.body.appendChild(host);
  }
  return host;
}

export function openModal({ title = '', body = '', footer = '', wide = false, closable = true, onClose = null, className = '' }) {
  const host = ensureModalHost();
  const backdrop = document.createElement('div');
  backdrop.className = 'modal-backdrop open';
  const modal = document.createElement('div');
  modal.className = 'modal' + (wide ? ' wide' : '') + (className ? ' ' + className : '');
  modal.setAttribute('role', 'dialog');
  modal.setAttribute('aria-modal', 'true');
  if (title) modal.setAttribute('aria-label', title);
  modal.innerHTML = `
    ${closable ? '<button class="modal-close" type="button" aria-label="إغلاق">✕</button>' : ''}
    ${title ? `<h2>${title}</h2>` : ''}
    <div class="modal-body">${body}</div>
    ${footer ? `<div class="modal-footer">${footer}</div>` : ''}
  `;
  backdrop.appendChild(modal);
  host.appendChild(backdrop);
  const entry = { backdrop, modal, onClose };
  stack.push(entry);

  if (closable) {
    modal.querySelector('.modal-close').addEventListener('click', () => closeModal(entry));
    backdrop.addEventListener('click', (e) => { if (e.target === backdrop) closeModal(entry); });
  }
  return entry;
}

export function closeModal(entry) {
  const target = entry || stack[stack.length - 1];
  if (!target) return;
  target.backdrop.remove();
  const i = stack.indexOf(target);
  if (i >= 0) stack.splice(i, 1);
  if (typeof target.onClose === 'function') target.onClose();
}

export function closeAllModals() {
  while (stack.length) closeModal(stack[stack.length - 1]);
}

export function modalOpen() {
  return stack.length > 0;
}

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && stack.length) closeModal();
});

export function toast(message, kind = '', ms = 2600) {
  let host = document.getElementById('toasts');
  if (!host) {
    host = document.createElement('div');
    host.id = 'toasts';
    document.body.appendChild(host);
  }
  const el = document.createElement('div');
  el.className = 'toast ' + kind;
  el.textContent = message;
  host.appendChild(el);
  setTimeout(() => {
    el.style.transition = 'opacity .3s ease';
    el.style.opacity = '0';
    setTimeout(() => el.remove(), 320);
  }, ms);
}
