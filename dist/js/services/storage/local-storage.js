// التخزين المحلي: الإعدادات، اللغة، الصوت، سرعة الحركة، آخر وضع لعب
const KEY = 'bank-el-haz-v1';

function readAll() {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? JSON.parse(raw) : {};
  } catch (e) {
    return {};
  }
}

function writeAll(obj) {
  try {
    localStorage.setItem(KEY, JSON.stringify(obj));
    return true;
  } catch (e) {
    return false;
  }
}

export const Storage = {
  get(key, fallback = null) {
    const all = readAll();
    return Object.prototype.hasOwnProperty.call(all, key) ? all[key] : fallback;
  },
  set(key, value) {
    const all = readAll();
    all[key] = value;
    return writeAll(all);
  },
  remove(key) {
    const all = readAll();
    delete all[key];
    return writeAll(all);
  },
  clear() {
    try {
      localStorage.removeItem(KEY);
      return true;
    } catch (e) {
      return false;
    }
  },
  available() {
    try {
      const k = '__beh_test__';
      localStorage.setItem(k, '1');
      localStorage.removeItem(k);
      return true;
    } catch (e) {
      return false;
    }
  }
};

export const Settings = {
  defaults: {
    sound: true,
    volume: 0.7,
    animationSpeed: 'normal',   // slow | normal | fast
    reducedMotion: false,
    language: 'ar',
    lastMode: 'local',
    playerName: '',
    startBalance: 1500,
    maxTurns: 0,
    tutorialSeen: false
  },
  all() {
    return { ...Settings.defaults, ...(Storage.get('settings') || {}) };
  },
  set(patch) {
    const next = { ...Settings.all(), ...patch };
    Storage.set('settings', next);
    return next;
  }
};

export const HistoryStore = {
  list() {
    return Storage.get('history', []) || [];
  },
  add(entry) {
    const list = HistoryStore.list();
    list.unshift(entry);
    Storage.set('history', list.slice(0, 20));
    return list;
  },
  clear() {
    Storage.set('history', []);
  }
};
