// Локальный демонстрационный сервер. Требуется Node.js 24.
import { randomBytes, timingSafeEqual } from 'node:crypto';
import { createReadStream, mkdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { realpath, stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import { homedir } from 'node:os';
import { extname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { pipeline } from 'node:stream/promises';
import { planFor } from './brief.mjs';

const root = realpathSync.native(import.meta.dirname);
let site;
const port = Number(process.env.PORT ?? 4173);
const host = '127.0.0.1';
const maxBody = 16 * 1024;
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const formats = new Map([
  ['.html', 'text/html; charset=utf-8'], ['.css', 'text/css; charset=utf-8'],
  ['.js', 'text/javascript; charset=utf-8'], ['.mjs', 'text/javascript; charset=utf-8'],
  ['.json', 'application/json; charset=utf-8'], ['.webmanifest', 'application/manifest+json'],
  ['.svg', 'image/svg+xml'], ['.ico', 'image/x-icon'], ['.png', 'image/png'],
  ['.jpg', 'image/jpeg'], ['.jpeg', 'image/jpeg'], ['.webp', 'image/webp'],
  ['.avif', 'image/avif'], ['.gif', 'image/gif'], ['.woff', 'font/woff'],
  ['.woff2', 'font/woff2'], ['.ttf', 'font/ttf'], ['.otf', 'font/otf'],
  ['.mp4', 'video/mp4'], ['.webm', 'video/webm'], ['.wasm', 'application/wasm'],
  ['.txt', 'text/plain; charset=utf-8'], ['.pdf', 'application/pdf']
]);

function inside(parent, path) {
  const rel = relative(parent, path);
  return !isAbsolute(rel) && rel !== '..' && !rel.startsWith('..' + sep);
}

function prepareStorage() {
  const dir = resolve(process.env.KADRY_DIR || join(homedir(), '.kadry'));
  if (inside(root, dir) || inside(site, dir)) throw new Error('unsafe-path');
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const full = realpathSync.native(dir);
  if (inside(root, full) || inside(site, full)) throw new Error('unsafe-path');
  return full;
}

function teamKey(file) {
  let token = process.env.KADRY_TOKEN;
  if (token === undefined) {
    try {
      token = randomBytes(18).toString('base64url');
      writeFileSync(file, token + '\n', { flag: 'wx', mode: 0o600 });
    } catch (error) {
      if (error.code !== 'EEXIST') throw error;
      token = readFileSync(file, 'utf8').trim();
    }
    console.log('Файл с кодом команды:', file);
  }
  if (!/^[\x21-\x7e]{1,256}$/.test(token)) throw new Error('bad-token');
  return Buffer.from(token);
}

function openLeads(dir) {
  const db = new DatabaseSync(join(dir, 'leads.sqlite'), { timeout: 3000 });
  db.exec(`
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS leads (
      id TEXT PRIMARY KEY NOT NULL,
      name TEXT NOT NULL, channel TEXT NOT NULL, contact TEXT NOT NULL,
      task TEXT NOT NULL, service TEXT NOT NULL, source TEXT NOT NULL,
      consent INTEGER NOT NULL CHECK (consent = 1),
      createdAt TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'working', 'done'))
    ) STRICT;
  `);
  if(!db.prepare('PRAGMA table_info(leads)').all().some(col=>col.name==='secondary')){
    db.exec("ALTER TABLE leads ADD COLUMN secondary TEXT NOT NULL DEFAULT ''");
  }
  const add = db.prepare(`INSERT INTO leads (id, name, channel, contact, task, service, source, consent, createdAt, secondary)
    VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, ?) ON CONFLICT(id) DO NOTHING`);
  const find = db.prepare('SELECT * FROM leads WHERE id = ?');
  const list = db.prepare('SELECT * FROM leads ORDER BY createdAt DESC, rowid DESC');
  const update = db.prepare('UPDATE leads SET status = ? WHERE id = ?');
  return {
    create(lead) {
      const { id, name, channel, contact, task, service, source } = lead;
      const createdAt = new Date().toISOString();
      const result = add.run(id, name, channel, contact, task, service, source, createdAt, lead.secondary);
      if (result.changes) return [201, { id, createdAt }];
      const saved = find.get(id);
      if (Object.keys(lead).some(key => lead[key] !== saved[key])) {
        fail(409, 'Номер уже занят другой заявкой. Отправьте форму с новым номером.');
      }
      return [200, { id, createdAt: saved.createdAt }];
    },
    all: () => list.all().map(({secondary,...row}) => ({ ...row, ...(secondary ? {secondary} : {}), consent: Boolean(row.consent) })),
    get: id => find.get(id),
    setStatus: (id, status) => update.run(status, id).changes,
    close: () => db.close()
  };
}

class RequestError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
function fail(status, message) { throw new RequestError(status, message); }
function missing() { fail(404, 'Страница или запись не найдена.'); }
function send(res, status, data) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(data));
}

async function json(req) {
  if (req.headers['content-type']?.split(';')[0].trim().toLowerCase() !== 'application/json') {
    fail(415, 'Отправьте данные в формате JSON.');
  }
  if (Number(req.headers['content-length']) > maxBody) fail(413, 'Превышен размер запроса.');
  const chunks = [];
  let bytes = 0;
  for await (const chunk of req.iterator({ destroyOnReturn: false })) {
    if ((bytes += chunk.length) > maxBody) fail(413, 'Превышен размер запроса.');
    chunks.push(chunk);
  }
  let obj;
  try { obj = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks))); }
  catch { fail(400, 'Не удалось прочитать JSON.'); }
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) fail(400, 'Нужен объект с полями заявки.');
  return obj;
}

function validate(body) {
  const { id, channel, service, source, consent } = body;
  const value = key => typeof body[key] === 'string' ? body[key].trim() : '';
  const name = value('name'), contact = value('contact'), task = value('task');
  if (typeof id !== 'string' || !uuid.test(id)) fail(400, 'Некорректный номер заявки.');
  if (![name, contact, task].every(s => s.isWellFormed())) fail(400, 'Проверьте символы в полях заявки.');
  if (!/\p{L}/u.test(name) || name.length < 2 || name.length > 60 || /\p{Cc}/u.test(name)) fail(400, 'Укажите имя от 2 до 60 символов.');
  if (task.length < 5 || task.length > 1000 || /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(task)) {
    fail(400, 'Опишите задачу в пределах от 5 до 1000 символов.');
  }
  if (!['hire', 'docs', 'adapt', 'team', 'general'].includes(service)) fail(400, 'Выберите услугу.');
  if (!['manual', 'model', 'direct'].includes(source)) fail(400, 'Неизвестный способ выбора услуги.');
  if (consent !== true) fail(400, 'Подтвердите согласие перед отправкой.');
  if (contact.length > 254 || /\p{Cc}/u.test(contact)) fail(400, 'Проверьте контакт для связи.');
  switch (channel) {
    case 'phone':
      if (!/^\+?[\d ()-]+$/.test(contact) || !/^\d{10,15}$/.test(contact.replace(/\D/g, ''))) {
        fail(400, 'Укажите телефон от 10 до 15 цифр.');
      }
      break;
    case 'telegram':
      if (!/^@?[a-z][a-z0-9_]{4,31}$/i.test(contact)) fail(400, 'Проверьте имя пользователя Telegram.');
      break;
    case 'email':
      if (!/^[^\s@]+@[^\s@.]+(?:\.[^\s@.]+)+$/.test(contact)) fail(400, 'Проверьте адрес электронной почты.');
      break;
    default: fail(400, 'Выберите способ связи.');
  }
  const secondary = body.secondary ?? '';
  if(secondary!=='' && (!['hire','docs','adapt','team'].includes(secondary)||secondary===service||service==='general')) fail(400,'Проверьте вторую услугу.');
  return { id: id.toLowerCase(), name, channel, contact, task, service, source, secondary };
}

// Слушаем только loopback. Не доверяем заголовкам с адресом за прокси.
const quotas = new Map();
function limit(res, key, max) {
  const now = Date.now();
  const recent = (quotas.get(key) || []).filter(t => t > now - 60_000);
  if (recent.length >= max) {
    res.setHeader('Retry-After', Math.ceil((recent[0] + 60_000 - now) / 1000));
    fail(429, 'Слишком много запросов. Повторите через минуту.');
  }
  recent.push(now);
  quotas.set(key, recent);
}
function authorize(req, res) {
  const token = Buffer.from(/^Bearer (\S+)$/i.exec(req.headers.authorization || '')?.[1] || '');
  if (token.length !== secret.length || !timingSafeEqual(token, secret)) {
    limit(res, 'failed-login', 12);
    res.setHeader('WWW-Authenticate', 'Bearer');
    fail(401, 'Введите правильный код команды.');
  }
  limit(res, 'team', 240);
}

async function serveFile(req, res, path) {
  const parts = path === '/' ? ['index.html'] : path.slice(1).split('/');
  if (parts.some(s => !s || s.startsWith('.') || /[\\:\x00-\x1f]|[. ]$/.test(s))) missing();
  const asset = parts[0] === 'site';
  if (!asset && !['/','/index.html','/team.html','/check.html','/demo.mp4'].includes(path)) missing();
  const type = formats.get(extname(parts.at(-1)).toLowerCase());
  if (!type) missing();
  let resolved, info;
  try {
    resolved = await realpath(join(root, ...parts));
    if (asset ? !inside(site, resolved) : resolved !== join(root, parts[0])) missing();
    info = await stat(resolved);
  } catch { missing(); }
  if (!info.isFile()) missing();
  if(type === 'video/mp4'){
    res.setHeader('Accept-Ranges','bytes');
    const range = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range || '');
    if(range && req.method==='GET'){
      const from=Number(range[1]), to=Math.min(info.size-1,Number(range[2]||info.size-1));
      if(from>to){res.writeHead(416,{'Content-Range':'bytes */'+info.size});return res.end()}
      res.writeHead(206,{'Content-Type':type,'Content-Length':to-from+1,'Content-Range':'bytes '+from+'-'+to+'/'+info.size});
      return pipeline(createReadStream(resolved,{start:from,end:to}),res);
    }
  }
  res.writeHead(200, { 'Content-Type': type, 'Content-Length': info.size });
  if (req.method === 'HEAD') return res.end();
  await pipeline(createReadStream(resolved), res);
}

async function route(req, res) {
  const activePort = server.address()?.port;
  const suffix = activePort === 80 ? '' : ':' + activePort;
  if (![host + suffix, 'localhost' + suffix].includes(req.headers.host)) {
    fail(403, 'Используйте локальный адрес сервера.');
  }
  if (!req.url.startsWith('/')) missing();
  let path;
  try { path = decodeURIComponent(req.url.split('?')[0]); }
  catch { fail(400, 'Проверьте адрес страницы.'); }
  const { method } = req;
  if (path === '/api/health' && method === 'GET') return send(res, 200, { ok: true, app: 'kadry' });
  if (path.startsWith('/api/')) {
    if (req.headers.origin && req.headers.origin !== 'http://' + req.headers.host) {
      fail(403, 'Отправляйте запрос со страницы этого сайта.');
    }
    if (path === '/api/leads' && method === 'POST') {
      limit(res, 'submit', 20);
      return send(res, ...leads.create(validate(await json(req))));
    }
    if (path === '/api/leads' && method === 'GET') {
      authorize(req, res);
      return send(res, 200, { leads: leads.all() });
    }
    if (path.startsWith('/api/leads/') && path.endsWith('/plan') && method === 'POST') {
      authorize(req,res);
      const id=path.slice('/api/leads/'.length,-'/plan'.length);
      if (!uuid.test(id)) missing();
      const entry=leads.get(id.toLowerCase());
      if (!entry) missing();
      if (busy) fail(503,'Модель сейчас обрабатывает другую заявку. Повторите чуть позже.');
      busy=true;
      try {
        return send(res,200,await planFor(entry));
      } catch {
        fail(503,'Qwen недоступна. Проверьте запуск Ollama и наличие qwen2.5:1.5b. Заявка сохранена.');
      } finally { busy=false; }
    }
    if (path.startsWith('/api/leads/') && method === 'PATCH') {
      authorize(req, res);
      const id = path.slice('/api/leads/'.length);
      if (!uuid.test(id)) missing();
      const { status } = await json(req);
      if (!['new', 'working', 'done'].includes(status)) fail(400, 'Выберите допустимый статус.');
      if (!leads.setStatus(id.toLowerCase(), status)) missing();
      return send(res, 200, { ok: true });
    }
    if (path === '/api/leads' || path === '/api/health') fail(405, 'Способ запроса не поддерживается.');
    missing();
  }
  if (method !== 'GET' && method !== 'HEAD') fail(405, 'Способ запроса не поддерживается.');
  // Режим выбирается при загрузке страницы и не меняется при сбое API.
  if (path === '/site/mode.js') {
    const script = 'window.KADRY_SERVER = true;';
    res.writeHead(200, {
      'Content-Type': 'application/javascript; charset=utf-8',
      'Content-Length': Buffer.byteLength(script)
    });
    return res.end(method === 'HEAD' ? undefined : script);
  }
  await serveFile(req, res, path);
}

const server = createServer({ requestTimeout: 15_000, headersTimeout: 10_000 }, (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'same-origin');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  route(req, res).catch(error => {
    if (res.headersSent || res.destroyed) return res.destroy();
    if (!req.complete) {
      res.setHeader('Connection', 'close');
      req.resume();
    }
    if (error instanceof RequestError) send(res, error.status, { error: error.message });
    else send(res, 500, { error: 'Ошибка сервера. Попробуйте ещё раз.' });
  });
});

let leads, secret, busy=false;
try {
  if (!Number.isInteger(port) || port < 0 || port > 65535) throw new Error('bad-port');
  try { site = realpathSync.native(join(root, 'site')); }
  catch { throw new Error('missing-site'); }
  const dir = prepareStorage();
  secret = teamKey(join(dir, 'team-token.txt'));
  leads = openLeads(dir);
  server.once('error', error => {
    console.error(error.code === 'EADDRINUSE' ? 'Порт уже занят. Измените PORT.' : 'Не удалось запустить сервер.');
    leads.close();
    process.exitCode = 1;
  });
  server.listen(port, host, () => {
    const url = 'http://' + host + ':' + server.address().port;
    console.log('Демонстрация. Вводите только тестовые данные.');
    console.log('Сайт:', url + '/');
    console.log('Команда:', url + '/team.html');
  });
  const stop = () => server.close(() => leads.close());
  process.once('SIGINT', stop);
  process.once('SIGTERM', stop);
} catch (error) {
  const messages = {
    'missing-site': 'Папка site должна находиться рядом с server.mjs.',
    'bad-port': 'Задайте PORT от 0 до 65535.',
    'bad-token': 'Проверьте код команды. Нужны печатные символы ASCII без пробелов.',
    'unsafe-path': 'Выберите KADRY_DIR вне каталога проекта.'
  };
  console.error(messages[error.message] || 'Проверьте права на каталог данных и доступность SQLite.');
  process.exitCode = 1;
}
