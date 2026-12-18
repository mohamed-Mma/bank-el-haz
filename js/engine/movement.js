// حركة اللاعبين والراتب عند المرور على البداية
import { pay } from '../systems/economy.js';

export function movePlayer(state, player, steps, events) {
  const size = state.defs.layout.length;
  const from = player.position;
  let to = from + steps;
  let passedStart = false;
  if (to >= size) {
    passedStart = true;
    to = to % size;
  }
  player.position = to;
  events.push({ type: 'move', playerId: player.id, from, to, steps, passedStart });
  state.log.push({ turn: state.turnNumber, text: `${player.name} تحرك ${steps} خانة إلى ${tileName(state, to)}`, kind: 'move' });
  if (passedStart && state.rules.passStartBonus) {
    pay(state, 'bank', player.id, state.rules.salary, 'salary', 'راتب المرور على البداية', events);
    state.log.push({ turn: state.turnNumber, text: `${player.name} مرّ على البداية وقبض ${state.rules.salary} جنيه`, kind: 'money' });
  }
  return { from, to, passedStart };
}

export function sendToJail(state, player, events, reason) {
  const jailTile = state.defs.jailTile ?? 20;
  player.position = jailTile;
  player.inJail = true;
  player.jailTurns = 0;
  events.push({ type: 'jail', playerId: player.id, reason: reason || '' });
  state.log.push({ turn: state.turnNumber, text: `${player.name} دخل السجن (${reason || 'حكم'})`, kind: 'jail' });
}

export function tileName(state, index) {
  const tile = state.defs.layout[index];
  if (!tile) return 'خانة ' + index;
  if (tile.type === 'property') {
    const def = state.defs.properties[tile.ref];
    return def ? def.ar : tile.ref;
  }
  return tile.ar || tile.type;
}
