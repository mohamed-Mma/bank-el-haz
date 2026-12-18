// يولّد ملفات SVG مستقلة من مكتبة المكوّنات (اختياري: الملفات مضمّنة في المستودع)
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import * as svg from '../js/ui/svg.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const out = (dir, name, content) => {
  const p = path.join(root, 'assets/svg', dir);
  fs.mkdirSync(p, { recursive: true });
  fs.writeFileSync(path.join(p, name + '.svg'), content);
  return 1;
};

let n = 0;
n += out('buildings', 'bank', svg.bankBuilding(320));
n += out('buildings', 'column', svg.column(140));
n += out('buildings', 'house', svg.house(40));
n += out('buildings', 'hotel', svg.hotel(44));
n += out('decorations', 'tree', svg.tree(110));
n += out('decorations', 'chest', svg.treasureChest(130));
n += out('decorations', 'logo', svg.logoTitle(420));
n += out('decorations', 'center-field', svg.centerField());
n += out('money', 'coin', svg.coin(32));
n += out('money', 'coins-stack', svg.coinsStack(60));
n += out('money', 'banknote', svg.banknote(80));
n += out('money', 'banknotes-fan', svg.banknotesFan(160));
n += out('money', 'gold-bars', svg.goldBars(110));
n += out('dice', 'die-1', svg.die(1, 100));
n += out('dice', 'die-2', svg.die(2, 100));
n += out('dice', 'die-3', svg.die(3, 100));
n += out('dice', 'die-4', svg.die(4, 100));
n += out('dice', 'die-5', svg.die(5, 100));
n += out('dice', 'die-6', svg.die(6, 100));
n += out('dice', 'dice-pair', svg.dicePair(120));
const tokens = { red: '#d84343', blue: '#2f6fd0', green: '#2f9e58', orange: '#e08a2e' };
for (const [k, v] of Object.entries(tokens)) n += out('tokens', 'token-' + k, svg.token(v, 40));
for (const name of ['dice', 'money', 'scales', 'luck', 'jail', 'start', 'trophy', 'arrow', 'bank', 'users', 'sound', 'mute', 'history', 'home', 'close', 'wifi']) {
  n += out('icons', 'icon-' + name, svg.icon(name, 24, '#12275c'));
}
const cardKeys = ['scales','gavel','fine','document','summons','stamp','trophy','broken','calendar','crown','handshake','house','bank','clover','gift','chart','chartDown','cloud','star','plane','tag','heart','double','banknote','bill','refresh','coin','chest'];
for (const k of cardKeys) n += out('cards', 'art-' + k, svg.cardArt(k, 130));
for (const c of ['start', 'rest', 'jail', 'gotoJail']) n += out('properties', 'corner-' + c, svg.cornerEmblem(c));
n += out('properties', 'tile-frame', svg.tileFrame({ color: '#2f7fbf' }));
fs.writeFileSync(path.join(root, 'assets/svg/decorations/border-pattern.svg'), svg.borderPattern());
n += 1;
console.log('generated', n, 'svg files');
