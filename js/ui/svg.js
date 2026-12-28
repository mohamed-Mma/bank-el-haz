// مكتبة مكوّنات SVG: كل عنصر دالة مستقلة تُرجع عنصر SVG قابلاً للتحرير
// لا تُستخدم أي صور نقطية في رسومات اللعبة
let uid = 0;
const id = (p) => `${p}${++uid}`;

const wrap = (w, h, body, extra = '') =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" ${extra}>${body}</svg>`;

/* ----------------------------- العملة والنقود ----------------------------- */
export function coin(size = 24) {
  const g = id('coinGrad');
  return wrap(32, 32, `
    <defs><radialGradient id="${g}" cx="35%" cy="30%">
      <stop offset="0" stop-color="#fff6c4"/><stop offset="55%" stop-color="#f0c437"/><stop offset="100%" stop-color="#b8860b"/>
    </radialGradient></defs>
    <circle cx="16" cy="16" r="14" fill="url(#${g})" stroke="#8a6408" stroke-width="1.6"/>
    <circle cx="16" cy="16" r="10.5" fill="none" stroke="#8a6408" stroke-width="1.2" opacity=".7"/>
    <text x="16" y="21" text-anchor="middle" font-size="12" font-weight="700" fill="#7a5606">£</text>`,
  `width="${size}" height="${size}" role="img" aria-label="عملة"`);
}

export function coinsStack(size = 46) {
  const g = id('stackGrad');
  return wrap(60, 50, `
    <defs><linearGradient id="${g}" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#ffe98a"/><stop offset="1" stop-color="#c9971a"/></linearGradient></defs>
    <ellipse cx="30" cy="40" rx="24" ry="8" fill="#000" opacity=".18"/>
    <g stroke="#8a6408" stroke-width="1.2" fill="url(#${g})">
      <ellipse cx="30" cy="34" rx="20" ry="7"/><rect x="10" y="27" width="40" height="7" fill="#e0b52a"/>
      <ellipse cx="30" cy="27" rx="20" ry="7"/>
      <rect x="12" y="20" width="36" height="7" fill="#e8bf33"/><ellipse cx="30" cy="20" rx="18" ry="6.5"/>
      <rect x="15" y="14" width="30" height="6" fill="#f0ca45"/><ellipse cx="30" cy="14" rx="15" ry="5.5"/>
    </g>`,
  `width="${size}" height="${size * 0.83}" role="img" aria-label="أكوام عملات"`);
}

export function banknote(size = 54) {
  const g = id('noteGrad');
  return wrap(80, 44, `
    <defs><linearGradient id="${g}" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#bfe3c8"/><stop offset="1" stop-color="#6fae86"/></linearGradient></defs>
    <rect x="1" y="1" width="78" height="42" rx="4" fill="url(#${g})" stroke="#3c6b50" stroke-width="1.4"/>
    <rect x="6" y="6" width="68" height="32" rx="2" fill="none" stroke="#3c6b50" stroke-width="1" opacity=".6"/>
    <circle cx="40" cy="22" r="10" fill="#e9f5ec" stroke="#3c6b50" stroke-width="1"/>
    <text x="40" y="27" text-anchor="middle" font-size="11" font-weight="700" fill="#2f5b43">١٠٠</text>
    <rect x="10" y="10" width="10" height="24" rx="2" fill="#f5fbf6" opacity=".8"/>
    <rect x="60" y="10" width="10" height="24" rx="2" fill="#f5fbf6" opacity=".8"/>`,
  `width="${size}" height="${size * 0.55}" role="img" aria-label="ورقة نقدية"`);
}

export function banknotesFan(size = 120) {
  return wrap(160, 130, `
    <g transform="translate(80 78) rotate(-18) translate(-80 -22)">${banknoteInner('#a9d6b8')}</g>
    <g transform="translate(80 74) rotate(-6) translate(-80 -22)">${banknoteInner('#b9dfc6')}</g>
    <g transform="translate(80 70) rotate(6) translate(-80 -22)">${banknoteInner('#c9e8d2')}</g>
    <g transform="translate(80 66) rotate(18) translate(-80 -22)">${banknoteInner('#dcf2e3')}</g>`,
  `width="${size}" height="${size * 0.81}" role="img" aria-label="رزمة نقود"`);
}
function banknoteInner(fill) {
  return `<rect x="4" y="4" width="152" height="36" rx="4" fill="${fill}" stroke="#3c6b50" stroke-width="1.4"/>
  <rect x="10" y="10" width="140" height="24" rx="2" fill="none" stroke="#3c6b50" stroke-width="0.9" opacity=".55"/>
  <circle cx="80" cy="22" r="9" fill="#eef8f1" stroke="#3c6b50" stroke-width="0.9"/>
  <text x="80" y="26" text-anchor="middle" font-size="9" font-weight="700" fill="#2f5b43">١٠٠</text>`;
}

export function goldBars(size = 90) {
  const g = id('goldBar');
  return wrap(110, 70, `
    <defs><linearGradient id="${g}" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#ffe89a"/><stop offset="1" stop-color="#c08b12"/></linearGradient></defs>
    <ellipse cx="55" cy="62" rx="46" ry="7" fill="#000" opacity=".18"/>
    <g stroke="#8a6408" stroke-width="1.2" fill="url(#${g})">
      <path d="M18 46l8-12h40l8 12z"/><rect x="18" y="46" width="56" height="10" rx="1"/>
      <path d="M40 34l7-11h34l7 11z"/><rect x="40" y="34" width="48" height="10" rx="1"/>
    </g>
    <text x="46" y="54" font-size="8" fill="#7a5606" font-weight="700">999</text>`,
  `width="${size}" height="${size * 0.64}" role="img" aria-label="سبائك ذهب"`);
}

/* ------------------------------ البنك والصرح ------------------------------ */
export function bankBuilding(size = 300) {
  const wall = id('wallGrad');
  const roof = id('roofGrad');
  return wrap(320, 260, `
    <defs>
      <linearGradient id="${wall}" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="#fff6dd"/><stop offset="1" stop-color="#e8cf9a"/></linearGradient>
      <linearGradient id="${roof}" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="#f6e2b0"/><stop offset="1" stop-color="#c8a55f"/></linearGradient>
    </defs>
    <ellipse cx="160" cy="246" rx="130" ry="12" fill="#001a4d" opacity=".35"/>
    <!-- الدرج -->
    <rect x="52" y="212" width="216" height="14" rx="3" fill="#d9c48c" stroke="#a98a4c" stroke-width="1.2"/>
    <rect x="64" y="224" width="192" height="12" rx="3" fill="#cbb478" stroke="#a98a4c" stroke-width="1.2"/>
    <!-- القاعدة -->
    <rect x="70" y="118" width="180" height="96" fill="url(#${wall})" stroke="#a98a4c" stroke-width="1.6"/>
    <!-- الجملون -->
    <path d="M60 118L160 62l100 56z" fill="url(#${roof})" stroke="#a98a4c" stroke-width="1.8"/>
    <path d="M80 116L160 74l80 42z" fill="#fdf3d8" stroke="#b99a58" stroke-width="1"/>
    <!-- لافتة BANK -->
    <rect x="120" y="90" width="80" height="22" rx="3" fill="#12275c" stroke="#f3d67c" stroke-width="2"/>
    <text x="160" y="106" text-anchor="middle" font-size="13" font-weight="800" letter-spacing="2" fill="#f3d67c" font-family="Georgia,serif">BANK</text>
    <!-- الأعمدة -->
    ${[86, 118, 190, 222].map((x) => `<g><rect x="${x}" y="126" width="14" height="78" rx="2" fill="#fdf6e2" stroke="#a98a4c" stroke-width="1.2"/>
      <rect x="${x - 3}" y="120" width="20" height="8" rx="2" fill="#f0dcaa" stroke="#a98a4c" stroke-width="1"/>
      <rect x="${x - 3}" y="202" width="20" height="8" rx="2" fill="#f0dcaa" stroke="#a98a4c" stroke-width="1"/></g>`).join('')}
    <!-- الباب -->
    <rect x="142" y="150" width="36" height="54" rx="3" fill="#1b3f8f" stroke="#a98a4c" stroke-width="1.6"/>
    <path d="M142 150h36l-18-14z" fill="#12275c"/>
    <line x1="160" y1="152" x2="160" y2="204" stroke="#7fa4e0" stroke-width="1.2"/>
    <!-- شبابيك -->
    <rect x="96" y="146" width="24" height="26" rx="2" fill="#7fb2e8" stroke="#a98a4c" stroke-width="1.2"/>
    <rect x="200" y="146" width="24" height="26" rx="2" fill="#7fb2e8" stroke="#a98a4c" stroke-width="1.2"/>
    <path d="M108 146v26M96 159h24M212 146v26M200 159h24" stroke="#a98a4c" stroke-width="1"/>`,
  `width="${size}" height="${size * 0.81}" role="img" aria-label="مبنى البنك"`);
}

export function column(height = 120) {
  return wrap(40, 140, `
    <rect x="4" y="12" width="32" height="10" rx="2" fill="#f6e8c4" stroke="#a98a4c" stroke-width="1.2"/>
    <rect x="8" y="22" width="24" height="100" fill="#fdf6e2" stroke="#a98a4c" stroke-width="1.2"/>
    <path d="M12 24v96M20 24v96M28 24v96" stroke="#dcc28a" stroke-width="1.4"/>
    <rect x="4" y="122" width="32" height="10" rx="2" fill="#f6e8c4" stroke="#a98a4c" stroke-width="1.2"/>`,
  `width="${height * 0.28}" height="${height}" role="img" aria-label="عمود"`);
}

export function treasureChest(size = 110) {
  const g = id('chestGrad');
  const g2 = id('chestGrad2');
  return wrap(130, 110, `
    <defs>
      <linearGradient id="${g}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#c8823a"/><stop offset="1" stop-color="#8a4f1c"/></linearGradient>
      <linearGradient id="${g2}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffe98a"/><stop offset="1" stop-color="#c9971a"/></linearGradient>
    </defs>
    <ellipse cx="65" cy="102" rx="52" ry="6" fill="#001a4d" opacity=".3"/>
    <g fill="url(#${g2})" stroke="#8a6408" stroke-width="1">
      <circle cx="42" cy="44" r="7"/><circle cx="58" cy="38" r="6"/><circle cx="74" cy="42" r="7"/><circle cx="88" cy="38" r="5.5"/>
      <circle cx="50" cy="52" r="6"/><circle cx="66" cy="50" r="6.5"/><circle cx="82" cy="52" r="6"/>
    </g>
    <path d="M20 56q45-26 90 0v8H20z" fill="url(#${g})" stroke="#5e3410" stroke-width="1.6"/>
    <rect x="18" y="62" width="94" height="34" rx="4" fill="url(#${g})" stroke="#5e3410" stroke-width="1.6"/>
    <rect x="18" y="62" width="94" height="8" fill="#a8642a" opacity=".8"/>
    <rect x="56" y="60" width="18" height="22" rx="3" fill="#f3d67c" stroke="#8a6408" stroke-width="1.4"/>
    <circle cx="65" cy="71" r="3" fill="#7a5606"/>`,
  `width="${size}" height="${size * 0.85}" role="img" aria-label="صندوق كنز"`);
}

export function tree(size = 70) {
  return wrap(60, 110, `
    <rect x="26" y="66" width="8" height="40" rx="3" fill="#6b4a24"/>
    <g fill="#2f9e58" stroke="#1e6b3a" stroke-width="1.2">
      <ellipse cx="30" cy="46" rx="20" ry="26"/><ellipse cx="18" cy="62" rx="13" ry="16"/><ellipse cx="42" cy="62" rx="13" ry="16"/>
    </g>
    <g fill="#57c47c" opacity=".8"><circle cx="24" cy="38" r="5"/><circle cx="36" cy="50" r="4"/></g>`,
  `width="${size * 0.55}" height="${size}" role="img" aria-label="شجرة"`);
}

/* -------------------------------- النرد --------------------------------- */
export function die(value = 5, size = 56, tone = '#d84343') {
  const pips = {
    1: [[50, 50]],
    2: [[30, 30], [70, 70]],
    3: [[28, 28], [50, 50], [72, 72]],
    4: [[30, 30], [70, 30], [30, 70], [70, 70]],
    5: [[28, 28], [72, 28], [50, 50], [28, 72], [72, 72]],
    6: [[30, 26], [70, 26], [30, 50], [70, 50], [30, 74], [70, 74]]
  };
  const g = id('dieGrad');
  return wrap(100, 100, `
    <defs><linearGradient id="${g}" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#fff"/><stop offset="1" stop-color="#e6d7d7"/></linearGradient></defs>
    <rect x="8" y="8" width="84" height="84" rx="16" fill="url(#${g})" stroke="${tone}" stroke-width="4"/>
    ${(pips[value] || pips[5]).map(([x, y]) => `<circle cx="${x}" cy="${y}" r="8" fill="${tone}"/>`).join('')}`,
  `width="${size}" height="${size}" role="img" aria-label="نرد"`);
}

export function dicePair(size = 70) {
  return wrap(120, 100, `
    <g transform="translate(2 12) rotate(-10 30 30)">${dieInner(3, '#d84343', 60)}</g>
    <g transform="translate(56 22) rotate(12 30 30)">${dieInner(5, '#2f6fd0', 60)}</g>`,
  `width="${size}" height="${size * 0.83}" role="img" aria-label="زوج نرد"`);
}
function dieInner(value, tone, size) {
  const pips = {
    1: [[50, 50]], 2: [[30, 30], [70, 70]], 3: [[28, 28], [50, 50], [72, 72]],
    4: [[30, 30], [70, 30], [30, 70], [70, 70]], 5: [[28, 28], [72, 28], [50, 50], [28, 72], [72, 72]],
    6: [[30, 26], [70, 26], [30, 50], [70, 50], [30, 74], [70, 74]]
  };
  return `<rect x="8" y="8" width="84" height="84" rx="16" fill="#fdfbfb" stroke="${tone}" stroke-width="5"/>
    ${(pips[value] || pips[5]).map(([x, y]) => `<circle cx="${x}" cy="${y}" r="8" fill="${tone}"/>`).join('')}`;
}

/* ------------------------------- القطع -------------------------------- */
export function token(color = '#d84343', size = 26) {
  const g = id('tokGrad');
  return wrap(40, 52, `
    <defs><linearGradient id="${g}" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#ffffff" stop-opacity=".55"/><stop offset="1" stop-color="${color}"/></linearGradient></defs>
    <ellipse cx="20" cy="46" rx="13" ry="4" fill="#000" opacity=".25"/>
    <path d="M20 6c7 0 11 5 11 11 0 4-2 6-2 10 0 5 5 7 5 14H6c0-7 5-9 5-14 0-4-2-6-2-10C9 11 13 6 20 6z"
      fill="url(#${g})" stroke="#fff" stroke-width="6" stroke-linejoin="round"/>
    <path d="M20 6c7 0 11 5 11 11 0 4-2 6-2 10 0 5 5 7 5 14H6c0-7 5-9 5-14 0-4-2-6-2-10C9 11 13 6 20 6z"
      fill="${color}" stroke="#10151f" stroke-width="1.6"/>
    <circle cx="20" cy="16" r="3.4" fill="#fff" opacity=".85"/>`,
  `width="${size}" height="${size * 1.3}" role="img" aria-label="قطعة لاعب"`);
}

export function house(size = 22) {
  return wrap(40, 34, `
    <path d="M20 3l17 14H3z" fill="#c0392b" stroke="#7b241c" stroke-width="1.6"/>
    <rect x="8" y="17" width="24" height="14" fill="#f7e9d7" stroke="#7b241c" stroke-width="1.6"/>
    <rect x="17" y="22" width="6" height="9" fill="#8e5b3a"/>`,
  `width="${size}" height="${size * 0.85}" role="img" aria-label="بيت"`);
}

export function hotel(size = 26) {
  return wrap(52, 34, `
    <path d="M26 2l23 12H3z" fill="#8e44ad" stroke="#5b2c6f" stroke-width="1.6"/>
    <rect x="6" y="14" width="40" height="17" fill="#f4e8f7" stroke="#5b2c6f" stroke-width="1.6"/>
    <g fill="#5b2c6f"><rect x="11" y="18" width="5" height="5"/><rect x="20" y="18" width="5" height="5"/><rect x="29" y="18" width="5" height="5"/><rect x="38" y="18" width="5" height="5"/></g>
    <rect x="23" y="24" width="7" height="7" fill="#8e44ad"/>`,
  `width="${size}" height="${size * 0.65}" role="img" aria-label="فندق"`);
}

/* ------------------------------ رموز وأيقونات ------------------------------ */
export function icon(name, size = 24, color = 'currentColor') {
  const paths = {
    dice: `<rect x="3" y="3" width="18" height="18" rx="4" fill="none" stroke="${color}" stroke-width="2"/><circle cx="8.5" cy="8.5" r="1.6" fill="${color}"/><circle cx="15.5" cy="15.5" r="1.6" fill="${color}"/><circle cx="12" cy="12" r="1.6" fill="${color}"/>`,
    money: `<rect x="2" y="6" width="20" height="12" rx="2" fill="none" stroke="${color}" stroke-width="2"/><circle cx="12" cy="12" r="3" fill="none" stroke="${color}" stroke-width="2"/>`,
    scales: `<path d="M12 3v18M7 21h10M4 8h16M4 8l-2 6h4zM20 8l2 6h-4z" fill="none" stroke="${color}" stroke-width="2" stroke-linecap="round"/>`,
    luck: `<path d="M12 3l2.6 6.4L21 10l-5 4.2L17.6 21 12 17.4 6.4 21 8 14.2 3 10l6.4-.6z" fill="none" stroke="${color}" stroke-width="2" stroke-linejoin="round"/>`,
    jail: `<rect x="4" y="3" width="16" height="18" rx="2" fill="none" stroke="${color}" stroke-width="2"/><path d="M9 3v18M15 3v18" stroke="${color}" stroke-width="2"/>`,
    start: `<path d="M4 20V6l8 5 8-5v14z" fill="none" stroke="${color}" stroke-width="2" stroke-linejoin="round"/>`,
    trophy: `<path d="M8 4h8v6a4 4 0 0 1-8 0zM8 5H5v3a3 3 0 0 0 3 3M16 5h3v3a3 3 0 0 1-3 3M10 17h4v3h-4zM8 20h8" fill="none" stroke="${color}" stroke-width="2" stroke-linecap="round"/>`,
    arrow: `<path d="M12 20V4M6 10l6-6 6 6" fill="none" stroke="${color}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>`,
    bank: `<path d="M3 10l9-6 9 6M5 10v9M9 10v9M15 10v9M19 10v9M3 21h18" fill="none" stroke="${color}" stroke-width="2" stroke-linecap="round"/>`,
    users: `<circle cx="9" cy="8" r="3.2" fill="none" stroke="${color}" stroke-width="2"/><path d="M3 20a6 6 0 0 1 12 0" fill="none" stroke="${color}" stroke-width="2"/><path d="M16 5.5a3 3 0 0 1 0 5.5M17 14a5 5 0 0 1 4 6" fill="none" stroke="${color}" stroke-width="2"/>`,
    sound: `<path d="M4 9h4l5-4v14l-5-4H4z" fill="none" stroke="${color}" stroke-width="2" stroke-linejoin="round"/><path d="M17 8a5 5 0 0 1 0 8" fill="none" stroke="${color}" stroke-width="2"/>`,
    mute: `<path d="M4 9h4l5-4v14l-5-4H4z" fill="none" stroke="${color}" stroke-width="2" stroke-linejoin="round"/><path d="M17 9l4 6M21 9l-4 6" stroke="${color}" stroke-width="2"/>`,
    history: `<circle cx="12" cy="12" r="9" fill="none" stroke="${color}" stroke-width="2"/><path d="M12 7v5l4 2" fill="none" stroke="${color}" stroke-width="2" stroke-linecap="round"/>`,
    home: `<path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z" fill="none" stroke="${color}" stroke-width="2" stroke-linejoin="round"/>`,
    close: `<path d="M6 6l12 12M18 6L6 18" stroke="${color}" stroke-width="2" stroke-linecap="round"/>`,
    wifi: `<path d="M3 9a15 15 0 0 1 18 0M6 13a10 10 0 0 1 12 0M9.5 17a5 5 0 0 1 5 0" fill="none" stroke="${color}" stroke-width="2" stroke-linecap="round"/><circle cx="12" cy="20" r="1.4" fill="${color}"/>`
  };
  return wrap(24, 24, paths[name] || paths.dice, `width="${size}" height="${size}" role="img" aria-hidden="true"`);
}

/* ------------------------------ كروت اللعب ------------------------------ */
export function cardArt(key, size = 130) {
  const art = {
    scales: `<path d="M65 22v70M40 96h50M30 40h70M30 40l-14 34h28zM100 40l14 34H86z" fill="none" stroke="#8a6408" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>
      <circle cx="65" cy="20" r="6" fill="#f3d67c" stroke="#8a6408" stroke-width="3"/>`,
    gavel: `<g transform="rotate(-20 65 65)"><rect x="38" y="34" width="54" height="20" rx="6" fill="#c89b5a" stroke="#7a4f1e" stroke-width="3"/>
      <rect x="60" y="52" width="10" height="44" rx="4" fill="#a87b3f" stroke="#7a4f1e" stroke-width="3"/></g>
      <rect x="34" y="92" width="62" height="10" rx="4" fill="#7a4f1e"/>`,
    fine: `<rect x="30" y="24" width="70" height="80" rx="6" fill="#fff8ec" stroke="#b0803a" stroke-width="3"/>
      <path d="M42 44h46M42 58h46M42 72h30" stroke="#b0803a" stroke-width="3" stroke-linecap="round"/>
      <circle cx="84" cy="88" r="14" fill="#d84343"/><path d="M78 88l5 5 9-10" stroke="#fff" stroke-width="3" fill="none"/>`,
    document: `<path d="M36 18h44l20 20v66H36z" fill="#fff8ec" stroke="#b0803a" stroke-width="3" stroke-linejoin="round"/>
      <path d="M80 18v20h20" fill="none" stroke="#b0803a" stroke-width="3"/>
      <path d="M48 56h44M48 70h44M48 84h28" stroke="#b0803a" stroke-width="3" stroke-linecap="round"/>`,
    summons: `<rect x="28" y="26" width="74" height="72" rx="6" fill="#fff" stroke="#2f6fd0" stroke-width="3"/>
      <path d="M40 46h50M40 60h50M40 74h34" stroke="#2f6fd0" stroke-width="3" stroke-linecap="round"/>
      <circle cx="86" cy="86" r="12" fill="#2f6fd0"/><path d="M82 86h8M86 82v8" stroke="#fff" stroke-width="2.6"/>`,
    stamp: `<rect x="34" y="60" width="62" height="26" rx="4" fill="#b0803a" stroke="#6b4a1e" stroke-width="3"/>
      <rect x="52" y="26" width="26" height="34" rx="6" fill="#c89b5a" stroke="#6b4a1e" stroke-width="3"/>
      <path d="M40 94h50" stroke="#6b4a1e" stroke-width="4" stroke-linecap="round"/>`,
    trophy: `<path d="M46 22h38v22a19 19 0 0 1-38 0z" fill="#f3d67c" stroke="#8a6408" stroke-width="3"/>
      <path d="M46 26H32v8a14 14 0 0 0 14 14M84 26h14v8a14 14 0 0 1-14 14" fill="none" stroke="#8a6408" stroke-width="3"/>
      <rect x="58" y="62" width="14" height="18" fill="#c89b5a" stroke="#8a6408" stroke-width="3"/>
      <rect x="44" y="80" width="42" height="10" rx="3" fill="#8a6408"/>`,
    broken: `<path d="M40 24h50l-6 20 10 6-14 12 6 16-22-8-22 8 6-16L34 50l10-6z" fill="#f4c7c7" stroke="#a33" stroke-width="3" stroke-linejoin="round"/>
      <path d="M58 44l14 18M72 44L58 62" stroke="#a33" stroke-width="3" stroke-linecap="round"/>`,
    calendar: `<rect x="28" y="28" width="74" height="66" rx="6" fill="#fff" stroke="#2f6fd0" stroke-width="3"/>
      <rect x="28" y="28" width="74" height="16" rx="6" fill="#2f6fd0"/>
      <path d="M46 20v14M84 20v14" stroke="#2f6fd0" stroke-width="4" stroke-linecap="round"/>
      <path d="M44 60h12M64 60h12M84 60h6M44 76h12M64 76h12" stroke="#2f6fd0" stroke-width="3" stroke-linecap="round"/>`,
    crown: `<path d="M26 80l8-42 20 18 11-28 11 28 20-18 8 42z" fill="#f3d67c" stroke="#8a6408" stroke-width="3" stroke-linejoin="round"/>
      <rect x="26" y="80" width="78" height="12" rx="3" fill="#c89b5a" stroke="#8a6408" stroke-width="3"/>
      <circle cx="65" cy="60" r="5" fill="#d84343"/>`,
    handshake: `<path d="M20 58l18-14 16 10-8 8 10 8 8-8 14 10 18-14" fill="none" stroke="#2f9e58" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>
      <circle cx="65" cy="66" r="7" fill="#2f9e58" opacity=".25"/>`,
    house: `<path d="M65 24l36 30H29z" fill="#c0392b" stroke="#7b241c" stroke-width="3"/>
      <rect x="40" y="54" width="50" height="40" fill="#f7e9d7" stroke="#7b241c" stroke-width="3"/>
      <rect x="58" y="70" width="14" height="24" fill="#8e5b3a"/>`,
    bank: `<path d="M22 48l43-26 43 26z" fill="#f3d67c" stroke="#8a6408" stroke-width="3"/>
      <path d="M30 52v34M48 52v34M66 52v34M84 52v34M100 52v34" stroke="#8a6408" stroke-width="4"/>
      <rect x="22" y="86" width="86" height="10" rx="3" fill="#8a6408"/>`,
    clover: `<g fill="#2f9e58" stroke="#1e6b3a" stroke-width="2.5">
      <circle cx="52" cy="46" r="15"/><circle cx="78" cy="46" r="15"/><circle cx="52" cy="72" r="15"/><circle cx="78" cy="72" r="15"/></g>
      <path d="M65 72c2 14 8 18 16 22" fill="none" stroke="#1e6b3a" stroke-width="5" stroke-linecap="round"/>`,
    gift: `<rect x="28" y="46" width="74" height="48" rx="4" fill="#e08a2e" stroke="#a35f16" stroke-width="3"/>
      <rect x="24" y="34" width="82" height="16" rx="4" fill="#f0a24a" stroke="#a35f16" stroke-width="3"/>
      <path d="M65 34v60" stroke="#a35f16" stroke-width="4"/>
      <path d="M65 34c-10-16-26-10-20 0M65 34c10-16 26-10 20 0" fill="none" stroke="#a35f16" stroke-width="4"/>`,
    chart: `<path d="M26 94V26M26 94h76" stroke="#1e6b3a" stroke-width="4" stroke-linecap="round"/>
      <path d="M36 76l18-20 14 12 20-30" fill="none" stroke="#2f9e58" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>
      <circle cx="88" cy="38" r="6" fill="#2f9e58"/>`,
    chartDown: `<path d="M26 26v68h76" stroke="#8a2f2f" stroke-width="4" stroke-linecap="round"/>
      <path d="M36 44l18 20 14-12 20 30" fill="none" stroke="#d84343" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>`,
    cloud: `<ellipse cx="60" cy="60" rx="30" ry="20" fill="#9fb4c7" stroke="#6d8299" stroke-width="3"/>
      <ellipse cx="80" cy="50" rx="20" ry="15" fill="#b9c9d8" stroke="#6d8299" stroke-width="3"/>
      <path d="M50 88l-4 12M70 88l-4 12M90 84l-4 12" stroke="#2f6fd0" stroke-width="4" stroke-linecap="round"/>`,
    star: `<path d="M65 20l13 28 31 4-23 21 6 30-27-15-27 15 6-30-23-21 31-4z" fill="#f3d67c" stroke="#8a6408" stroke-width="3" stroke-linejoin="round"/>`,
    plane: `<path d="M20 62l84-34-24 44-14-10-10 16-6-20z" fill="#7fb2e8" stroke="#2f6fd0" stroke-width="3" stroke-linejoin="round"/>
      <path d="M42 52l22 14" stroke="#2f6fd0" stroke-width="3"/>`,
    tag: `<path d="M30 40l34-14 34 14v34l-34 20-34-20z" fill="#f0a24a" stroke="#a35f16" stroke-width="3" stroke-linejoin="round"/>
      <circle cx="64" cy="44" r="6" fill="#fff8ec" stroke="#a35f16" stroke-width="3"/>
      <text x="64" y="72" text-anchor="middle" font-size="20" font-weight="800" fill="#7a3f0e">50%</text>`,
    heart: `<path d="M65 96S26 72 26 48a20 20 0 0 1 39-8 20 20 0 0 1 39 8c0 24-39 48-39 48z" fill="#e36a7a" stroke="#a33a4a" stroke-width="3"/>`,
    double: `<text x="65" y="62" text-anchor="middle" font-size="46" font-weight="900" fill="#f3d67c" stroke="#8a6408" stroke-width="2">x2</text>
      <circle cx="65" cy="66" r="36" fill="none" stroke="#8a6408" stroke-width="3" stroke-dasharray="8 6"/>`,
    banknote: `<g transform="rotate(-8 65 60)"><rect x="20" y="42" width="90" height="40" rx="5" fill="#bfe3c8" stroke="#3c6b50" stroke-width="3"/>
      <circle cx="65" cy="62" r="12" fill="#eef8f1" stroke="#3c6b50" stroke-width="2"/><text x="65" y="67" text-anchor="middle" font-size="12" font-weight="700" fill="#2f5b43">١٠٠</text></g>`,
    bill: `<rect x="34" y="20" width="62" height="76" rx="4" fill="#fff8ec" stroke="#b0803a" stroke-width="3"/>
      <path d="M44 40h42M44 54h42M44 68h24" stroke="#b0803a" stroke-width="3" stroke-linecap="round"/>
      <circle cx="80" cy="84" r="12" fill="#e08a2e"/><path d="M75 84h10M80 79v10" stroke="#fff" stroke-width="2.6"/>`,
    refresh: `<path d="M94 58a30 30 0 1 1-10-22" fill="none" stroke="#2f9e58" stroke-width="6" stroke-linecap="round"/>
      <path d="M92 22v18H74" fill="none" stroke="#2f9e58" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/>`,
    coin: `<circle cx="65" cy="62" r="32" fill="#f3d67c" stroke="#8a6408" stroke-width="4"/>
      <circle cx="65" cy="62" r="22" fill="none" stroke="#8a6408" stroke-width="3"/>
      <text x="65" y="72" text-anchor="middle" font-size="26" font-weight="800" fill="#7a5606">£</text>`,
    chest: `<rect x="24" y="54" width="82" height="40" rx="4" fill="#c8823a" stroke="#5e3410" stroke-width="3"/>
      <path d="M24 54q41-24 82 0v8H24z" fill="#b06f2c" stroke="#5e3410" stroke-width="3"/>
      <rect x="58" y="52" width="16" height="20" rx="3" fill="#f3d67c" stroke="#8a6408" stroke-width="3"/>
      <circle cx="40" cy="46" r="7" fill="#f3d67c" stroke="#8a6408" stroke-width="2"/>
      <circle cx="88" cy="44" r="6" fill="#f3d67c" stroke="#8a6408" stroke-width="2"/>`
  };
  return wrap(130, 110, `<rect width="130" height="110" rx="10" fill="#fffdf5"/>${art[key] || art.star}`,
    `width="${size}" height="${size * 0.85}" role="img" aria-label="رسمة الكرت"`);
}

/* ------------------------------ شعار اللعبة ------------------------------ */
export function logoTitle(width = 320) {
  const gold = id('logoGold');
  const shadow = id('logoShadow');
  return wrap(420, 190, `
    <defs>
      <linearGradient id="${gold}" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="#fff4b8"/><stop offset="45%" stop-color="#f6c945"/><stop offset="100%" stop-color="#d79b13"/>
      </linearGradient>
      <filter id="${shadow}" x="-12%" y="-12%" width="124%" height="140%">
        <feDropShadow dx="0" dy="5" stdDeviation="2.5" flood-color="#00102e" flood-opacity=".6"/>
      </filter>
    </defs>
    <g filter="url(#${shadow})" font-family="'Cairo','Tajawal',system-ui,sans-serif" text-anchor="middle" direction="rtl">
      <text x="210" y="92" font-size="76" font-weight="900" fill="url(#${gold})" stroke="#8f0f16" stroke-width="7" stroke-linejoin="round" paint-order="stroke">بنك الحظ</text>
      <text x="210" y="150" font-size="42" font-weight="800" fill="#ffe9a3" stroke="#0b2450" stroke-width="5" stroke-linejoin="round" paint-order="stroke">بنك السعادة</text>
    </g>`,
  `width="${width}" height="${width * 0.45}" role="img" aria-label="بنك الحظ"`);
}

/* ------------------------------ إطار اللوحة ------------------------------ */
export function borderPattern() {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="0" height="0" style="position:absolute" aria-hidden="true">
    <defs>
      <pattern id="redBorderPattern" width="26" height="26" patternUnits="userSpaceOnUse">
        <rect width="26" height="26" fill="#b3121b"/>
        <path d="M13 3c3 3 3 7 0 10-3-3-3-7 0-10z" fill="#e8443f" opacity=".85"/>
        <path d="M0 13c3 3 3 7 0 10-3-3-3-7 0-10z" fill="#8f0c14"/>
        <path d="M26 13c3 3 3 7 0 10-3-3-3-7 0-10z" fill="#8f0c14"/>
        <circle cx="13" cy="20" r="2.4" fill="#f6c945" opacity=".8"/>
        <circle cx="6.5" cy="6.5" r="1.8" fill="#f6c945" opacity=".55"/>
        <circle cx="19.5" cy="6.5" r="1.8" fill="#f6c945" opacity=".55"/>
      </pattern>
    </defs></svg>`;
}

/* ------------------------------ خانة اللوحة ------------------------------ */
export function tileFrame({ color = '#2f7fbf', corner = false, label = '', index = 0, kind = 'property' } = {}) {
  const band = corner ? '' : `<rect x="6" y="6" width="88" height="18" rx="4" fill="${color}" stroke="rgba(0,0,0,.25)" stroke-width="1.4"/>`;
  return wrap(100, 100, `
    <rect x="1" y="1" width="98" height="98" rx="6" fill="#fffdf6" stroke="#8a7a5c" stroke-width="2"/>
    ${band}
    <rect x="8" y="8" width="84" height="84" rx="4" fill="none" stroke="rgba(0,0,0,.08)" stroke-width="1"/>
    <text x="94" y="96" text-anchor="end" font-size="11" fill="rgba(0,0,0,.35)" font-family="system-ui">${index}</text>`);
}

/* --------------------------- لوحة المركز (خلفية) --------------------------- */
export function centerField() {
  const grad = id('fieldGrad');
  const tex = id('fieldTexture');
  return wrap(600, 600, `
    <defs>
      <radialGradient id="${grad}" cx="50%" cy="42%" r="70%">
        <stop offset="0" stop-color="#2b6fd6"/><stop offset="60%" stop-color="#1c53b0"/><stop offset="100%" stop-color="#123a80"/>
      </radialGradient>
      <pattern id="${tex}" width="60" height="60" patternUnits="userSpaceOnUse">
        <path d="M0 30q15-12 30 0t30 0" fill="none" stroke="#ffffff" stroke-opacity=".05" stroke-width="2"/>
        <circle cx="15" cy="14" r="1.6" fill="#ffffff" fill-opacity=".07"/>
        <circle cx="45" cy="46" r="1.6" fill="#ffffff" fill-opacity=".07"/>
      </pattern>
    </defs>
    <rect width="600" height="600" fill="url(#${grad})"/>
    <rect width="600" height="600" fill="url(#${tex})"/>`);
}

export function cornerEmblem(kind = 'start') {
  const map = {
    start: { icon: 'start', color: '#f6c945', label: 'البداية' },
    rest: { icon: 'rest', color: '#7fb2e8', label: 'استراحة' },
    jail: { icon: 'jail', color: '#c0392b', label: 'السجن' },
    gotoJail: { icon: 'arrow', color: '#d84343', label: 'اذهب للسجن' }
  };
  const m = map[kind] || map.start;
  return wrap(100, 100, `
    <rect x="1" y="1" width="98" height="98" rx="6" fill="#fffdf6" stroke="#8a7a5c" stroke-width="2"/>
    <circle cx="50" cy="42" r="28" fill="${m.color}" opacity=".16"/>
    <g transform="translate(38 30) scale(1)">${icon(m.icon, 24, m.color).replace(/^<svg[^>]*>|<\/svg>$/g, '')}</g>
    <text x="50" y="88" text-anchor="middle" font-size="13" font-weight="700" fill="#4a3b22" font-family="'Cairo',system-ui">${m.label}</text>`);
}

export { wrap as svgWrap };
