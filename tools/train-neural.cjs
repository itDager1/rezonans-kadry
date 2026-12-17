'use strict';
// Обучение и сборка автономного классификатора. Нужен только Node.js.
const fs = require('node:fs');
const path = require('node:path');
const data = require('./train-data.cjs');
const concepts = require('./lexicon.cjs');
const extra = require('./extra-train-v3.json');
const contexts = require('./contexts.cjs');
const subtypes = require('./other-labels.json');
const labels = ['hire', 'docs', 'adapt', 'team', 'clarify', 'job', 'contact', 'terms', 'outside'];
const H = 24, K = labels.length;
let state = 12743;
const random = () => (state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 4294967296;

function split(text) {
  const raw = String(text || '').slice(0, 4000).match(/[а-яёa-z]+/gi) || [];
  const tokens = [];
  for (const word of raw) {
    const key = word.toLowerCase().replace(/ё/g, 'е');
    if (key.length < 3 || key.length > 32 || /^(как|что|это|уже|или|нам|мне|нему|вам|ими|ними|тебе|нуж(ен|н.{0,2})|помогите|хочу|для|всех|так|при|можно|чтобы|хотим|надо|после|когда|каки.|где|еще|кто|если|свои|свой|наш.{0,3}|все|его|меня|очень|только|без|есть|себя|нас|почему|через|два|двух|три|тогда)$/.test(key)) continue;
    tokens.push({raw: word, key});
  }
  return tokens;
}

function grams(word) {
  const s = '^' + word + '$';
  const list = ['#' + word.slice(0, 5), '#' + word.slice(0, 7)];
  for (let n = 3; n <= 4; n++)
    for (let i = 0; i + n <= s.length; i++) list.push(s.slice(i, i + n));
  return list;
}

function vector(tokens, vocab) {
  const values = new Map();
  for (const {key} of tokens) {
    const xs = grams(key);
    for (const g of xs) {
      if (!Object.hasOwn(vocab, g)) continue;
      const idx = vocab[g];
      const value = (g[0] === '#' ? 1.8 : 1) / Math.sqrt(xs.length);
      values.set(idx, (values.get(idx) || 0) + value);
    }
  }
  for (const tag of concepts(tokens.map(t => t.key))) {
    const weight = /^(?:@dropout|@ramp|@start|@exit|@silence)$/.test(tag) ? 2.5 : 1.55;
    if (Object.hasOwn(vocab, tag)) values.set(vocab[tag], weight);
  }
  let norm = 0;
  for (const value of values.values()) norm += value * value;
  norm = Math.sqrt(Math.max(norm, 0.6));
  return Array.from(values, ([idx, value]) => [idx, value / norm]);
}

function forward(x, network) {
  const {w, b, u, c} = network;
  const h = b.slice();
  for (const [i, v] of x) {
    const off = i * h.length;
    for (let j = 0; j < h.length; j++) h[j] += v * w[off + j];
  }
  const logits = c.slice();
  for (let j = 0; j < h.length; j++) {
    h[j] = Math.tanh(h[j]);
    for (let k = 0; k < c.length; k++) logits[k] += h[j] * u[j * c.length + k];
  }
  const max = Math.max(...logits);
  const p = logits.map(s => Math.exp(s - max));
  const sum = p.reduce((a, b) => a + b);
  return {h, logits, p: p.map(v => v / sum)};
}

// Один пропуск, замена, вставка или перестановка соседних букв.
function near(a, b) {
  if (Math.abs(a.length - b.length) > 1) return false;
  if (a.length > b.length) [a, b] = [b, a];
  let n = 0;
  while (n < a.length && a[n] === b[n]) n++;
  if (a.length < b.length) return a.slice(n) === b.slice(n + 1);
  return a.slice(n + 1) === b.slice(n + 1) ||
    (a[n] === b[n + 1] && a[n + 1] === b[n] && a.slice(n + 2) === b.slice(n + 2));
}

function install(pack) {
  const {labels, vocab, words, b, c} = pack;
  // Без зависимости от atob в Node vm.
  function unpack([scale, str]) {
    const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
    const weights = new Float32Array(Math.floor(str.length * 6 / 8));
    let offset = 0, acc = 0, bits = 0;
    for (const ch of str) {
      acc = (acc << 6) | alphabet.indexOf(ch);
      bits += 6;
      if (bits >= 8) {
        bits -= 8;
        weights[offset++] = (((acc >>> bits) & 255) - 127) * scale;
      }
    }
    return weights;
  }
  const net = {w: unpack(pack.w), b, u: unpack(pack.u), c};
  const dict = new Set(words);
  const prefixes = new Set();
  for (const word of words) {
    for (let i=4; i<=word.length; i++) prefixes.add(word.slice(0,i));
  }
  function stemLength(s) {
    let n=3;
    while (n<s.length && prefixes.has(s.slice(0,n+1))) n++;
    return n;
  }
  function correct(word) {
    if (word.length < 5 || dict.has(word)) return word;
    // Сначала проверяем перестановку. При неизвестном окончании ещё можно
    // восстановить начало слова, если существует единственный вариант.
    const solutions = new Set();
    const prefix = stemLength(word);
    let longest = Math.max(4, prefix+1);
    for (let i=0; i+1<word.length; i++) {
      const t = word.slice(0,i) + word[i+1] + word[i] + word.slice(i+2);
      if (t === word) continue;
      if (dict.has(t)) return t;
      const length = stemLength(t);
      if (length < i+2 || length < longest || (length < 7 && !concepts([t]).length)) continue;
      if (length > longest) solutions.clear();
      longest = length;
      solutions.add(t);
    }
    if (solutions.size === 1) return [...solutions][0];
    let best;
    for (const w of words) {
      if (w.length < 5 || !near(w, word)) continue;
      if (best) return word;
      best = w;
    }
    return best || word;
  }
  function dual(text, base) {
    // Вторую услугу предлагаем, только если две части независимо подтверждены сетью.
    const found = new Set();
    for (const part of String(text).slice(0,4000).split(/[;+\n]+|\s+(?:и|плюс|затем|также|ещё|еще|а также)\s+/iu).slice(0,16)) {
      const tokens = split(part).map(({key})=>({key:correct(key)}));
      if (!tokens.length || !concepts(tokens.map(t=>t.key)).length) continue;
      const {p} = forward(vector(tokens,vocab),net);
      const best = Math.max(...p);
      if (best >= 0.65) found.add(labels[p.indexOf(best)]);
    }
    return found.has(base.id) && found.has(base.alternate);
  }
  window.neuralMatch = function neuralMatch(text, onClarify) {
    const tokens = split(text);
    const fixed = tokens.map(({key, raw}) => ({key: correct(key), raw}));
    const x = vector(fixed, vocab);
    if (!x.length) return null;
    const {p, logits} = forward(x, net);
    const [a, b] = [0, 1, 2, 3].sort((i, j) => p[j] - p[i]);
    const base = typeof window.matchService === 'function' ?
      window.matchService(fixed.map(t => t.key).join(' '), text,
        part => split(part).map(({key}) => correct(key)).join(' ')) : null;
    const sub = [4,5,6,7,8].sort((i,j) => p[j]-p[i])[0];
    const refusal = p.slice(4).reduce((s,v) => s+v, 0);
    if (refusal > 0.65 || (fixed.length === 1 && p[a] < 0.55)) {
      onClarify?.(p[sub] >= 0.6 ? labels[sub] : 'clarify');
      return null;
    }
    let id = labels[a], alternate = null;
    if (base?.id) {
      if (base.alternate && [base.id, base.alternate].includes(id) && dual(text, base)) {
        id = labels[a] === base.alternate ? base.alternate : base.id;
        alternate = id === base.id ? base.alternate : base.id;
      } else if (p[a] < 0.80 && !base.alternate) {
        id = base.id;
      }
    } else {
      if (p[a] < 0.56 || p[a] - p[b] < 0.25) return null;
      const recognized = fixed.some(({key}) => {
        if (/^(сотрудни|персонал|команд|работник|работа(ет|ют|ем|ю)$|кадр|отдел|компани|руковод|началь|специалист|коллектив|вопрос|консультаци)/.test(key)) return false;
        return dict.has(key) || (key.length >= 5 && Object.hasOwn(vocab, '#' + key.slice(0, 5)));
      });
      if (!concepts(fixed.map(t=>t.key)).length && (!recognized || p[a] < 0.81)) return null;
    }
    // Объясняем рекомендацию словами пользователя. Измеряем изменение
    // выхода сети при исключении каждого слова. Не выводим исправления.
    const terms = new Map();
    const target = labels.indexOf(id);
    for (let i = 0; i < Math.min(fixed.length, 48); i++) {
      const {key, raw} = fixed[i];
      const score = logits[target] - forward(vector(fixed.filter((_, n) => n !== i), vocab), net).logits[target];
      const fromBase = base?.terms.includes(key) && (base.id === id || base.alternate === id);
      // Если синонимы дублируют признак, измеряем также вклад слова самого по себе.
      const support = forward(vector([fixed[i]], vocab), net).p[target];
      if (score > 0.18 || support > 0.78 || fromBase)
        terms.set(raw, score + support + (fromBase ? 0.8 : 0));
    }
    if (!terms.size) return null;
    return {id, alternate, terms: [...terms].sort((a, b) => b[1] - a[1]).slice(0, 4).map(t => t[0])};
  };
}

const docs = Object.keys(data).flatMap(label => {
  const rows = [...data[label].trim().split(/\r?\n/), ...extra[label], ...contexts[label]];
  if (rows.length !== 165 || rows.length !== subtypes.length) throw Error('Размер данных ' + label);
  return rows.map((s, i) => {
    const y = labels.indexOf(label === 'other' ? subtypes[i] : label);
    if (y < 0 || (label === 'other' && y < 4)) throw Error('Метка ' + i);
    return {tokens: split(s), y};
  });
});
const words = [...new Set(docs.flatMap(d => d.tokens.map(t => t.key)))];
const vocab = Object.create(null);
let dim = 0;
for (const word of words) for (const g of grams(word)) if (!Object.hasOwn(vocab, g)) vocab[g] = dim++;
for (const {tokens} of docs) for (const tag of concepts(tokens.map(t=>t.key))) {
  if (!Object.hasOwn(vocab,tag)) vocab[tag] = dim++;
}
const zeros = n => new Float64Array(n);
const init = (n, scale) => zeros(n).map(() => (random() * 2 - 1) * scale);
const net = {w: init(dim * H, 0.065), b: zeros(H), u: init(H * K, 0.4), c: zeros(K)};
const {w, b, u, c} = net;
const train = docs.map(({tokens, y}) => ({x: vector(tokens, vocab), y}));
const lr = 0.075, penalty = 0.00015;
for (let epoch = 0; epoch < 68; epoch++) {
  // Перемешивание Фишера — Йетса с фиксированным начальным состоянием.
  for (let i = train.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [train[i], train[j]] = [train[j], train[i]];
  }
  const step = lr / (1 + epoch * .018);
  // L2 для обеих матриц. Штраф применяем один раз за полную эпоху.
  const decay = Math.exp(-penalty * step * train.length);
  for (let i = 0; i < w.length; i++) w[i] *= decay;
  for (let i = 0; i < u.length; i++) u[i] *= decay;
  for (const {x, y} of train) {
    const {h, p} = forward(x, net);
    p[y] -= 1;
    for (let k = 0; k < K; k++) c[k] -= step * p[k];
    for (let j = 0; j < H; j++) {
      let grad = 0;
      for (let k = 0; k < K; k++) {
        const idx = j * K + k;
        grad += p[k] * u[idx];
        u[idx] -= step * p[k] * h[j];
      }
      h[j] = step * grad * (1 - h[j] * h[j]);
      b[j] -= h[j];
    }
    for (const [i, v] of x) for (let j = 0; j < H; j++) w[i * H + j] -= h[j] * v;
  }
}
function quantize(array) {
  const scale = array.reduce((mx, v) => Math.max(mx, Math.abs(v)), 0) / 127;
  const bytes = Uint8Array.from(array, v => 127 + Math.round(v / scale));
  return [scale, Buffer.from(bytes).toString('base64').replace(/=+$/, '')];
}
const pack = {labels, vocab, words, w: quantize(w), u: quantize(u), b: [...b], c: [...c]};
const output = [
  '// Обучено tools/train-neural.cjs. Автономный MLP, вход → tanh → softmax.',
  "(() => { 'use strict';", ...[split, grams, concepts, vector, forward, near, install].map(String),
  'install(' + JSON.stringify(pack) + ');', '})();', ''
].join('\n').replace(/\r\n/g, '\n');
const size = Buffer.byteLength(output);
if (size >= 1000000) throw Error('Размер модели превысил 1 МБ');
fs.writeFileSync(path.join(__dirname, '../site/neural.js'), output);
console.log({examples: train.length, vocabulary: words.length, dim, hidden: H, output: K, bytes: size});

