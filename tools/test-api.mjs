// node tools/test-api.mjs. Изолированная база, код команды и свободный порт.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import test from 'node:test';

const source = resolve(import.meta.dirname, '..', 'server.mjs');
const sample = () => ({
  id: randomUUID(), name: 'Тестовый клиент', channel: 'email', contact: 'demo@example.org',
  task: 'Ищем руководителя отдела', service: 'hire', source: 'model', consent: true
});

test('Сервер «Отдел кадров»', async t => {
  const tmp = await mkdtemp(join(tmpdir(), 'kadry-test-'));
  const base = join(tmp, 'project');
  const dir = join(tmp, 'data');
  const site = join(base, 'site');
  let proc, url, token, output;
  async function stop() {
    if (!proc || proc.exitCode !== null || proc.signalCode) return;
    const exited = once(proc, 'exit');
    proc.kill();
    await exited;
  }
  t.after(async () => {
    await stop();
    if (tmp.startsWith(join(tmpdir(), 'kadry-test-'))) {
      await rm(tmp, { recursive: true, force: true, maxRetries: 3 });
    }
  });
  await mkdir(site, { recursive: true });
  await copyFile(source, join(base, 'server.mjs'));
  await copyFile(resolve(import.meta.dirname, '..', 'brief.mjs'), join(base, 'brief.mjs'));
  await writeFile(join(base, 'index.html'), 'Главная');
  await writeFile(join(base, 'team.html'), 'Команда');
  await writeFile(join(site, 'app.js'), 'void 0;');
  await writeFile(join(site, 'mode.js'), 'window.KADRY_SERVER = false;');
  async function start(override) {
    const env = { ...process.env, KADRY_DIR: dir, PORT: '0' };
    if (override) env.KADRY_TOKEN = override;
    else delete env.KADRY_TOKEN;
    proc = spawn(process.execPath, ['server.mjs'], { cwd: base, env, windowsHide: true });
    proc.stdout.setEncoding('utf8');
    proc.stderr.resume();
    output = '';
    url = await new Promise((ok, fail) => {
      const timer = setTimeout(() => fail(Error('Сервер не запустился вовремя')), 8000);
      proc.once('error', fail);
      proc.once('exit', () => { clearTimeout(timer); fail(Error('Сервер завершился')); });
      proc.stdout.on('data', chunk => {
        output += chunk;
        const address = output.match(/http:\/\/127\.0\.0\.1:\d+/);
        if (address) { clearTimeout(timer); ok(address[0]); }
      });
    });
  }
  async function request(path, status, { method = 'GET', body, auth, headers = {} } = {}) {
    if (auth) headers.Authorization = 'Bearer ' + auth;
    if (body !== undefined) headers['Content-Type'] ??= 'application/json';
    const res = await fetch(url + path, { method, headers, body: typeof body === 'string' ? body : JSON.stringify(body) });
    assert.equal(res.status, status, method + ' ' + path + ' → ' + res.status);
    assert.match(res.headers.get('content-type'), /^application\/json/);
    assert.equal(res.headers.get('cache-control'), 'no-store');
    const data = await res.json();
    if (status >= 400) {
      assert.deepEqual(Object.keys(data), ['error']);
      assert.match(data.error, /[а-яё]/i);
    }
    if (status === 429) assert.ok(Number(res.headers.get('retry-after')) > 0);
    return data;
  }
  const post = (body, status = 201, headers = {}) => request('/api/leads', status, { method: 'POST', body, headers });
  const list = () => request('/api/leads', 200, { auth: token }).then(data => data.leads);
  const lead = sample();
  let receipt;
  await start();
  const tokenPath = join(dir, 'team-token.txt');
  token = (await readFile(tokenPath, 'utf8')).trim();
  await t.test('Запуск, раздача публичных файлов и границы сайта', async () => {
    assert.match(token, /^[A-Za-z0-9_-]{24}$/);
    assert.ok(!output.includes(token));
    assert.ok(output.includes('team-token.txt'));
    assert.deepEqual(await request('/api/health', 200), { ok: true, app: 'kadry' });
    for (const [path, text] of [['/', 'Главная'], ['/team.html?test', 'Команда']]) {
      const res = await fetch(url + path);
      assert.equal(res.status, 200);
      assert.equal(await res.text(), text);
    }
    const head = await fetch(url + '/site/app.js', { method: 'HEAD' });
    assert.match(head.headers.get('content-type'), /javascript/);
    assert.equal(await head.text(), '');
    for (const method of ['GET', 'HEAD']) {
      const mode = await fetch(url + '/site/mode.js?v=1', { method });
      assert.equal(mode.status, 200);
      assert.equal(mode.headers.get('content-type'), 'application/javascript; charset=utf-8');
      assert.equal(await mode.text(), method === 'HEAD' ? '' : 'window.KADRY_SERVER = true;');
    }
    for (const path of ['/team-token.txt', '/leads.sqlite', '/server.mjs', '/brief.mjs', '/tools/test-api.mjs', '/..%2fserver.mjs', '/.env']) {
      await request(path, 404);
    }
    await request('/%ZZ', 400);
    await request('/api/leads', 405, { method: 'DELETE' });
  });
  await t.test('Проверка данных на сервере и сообщения об ошибках', async () => {
    for (const change of [
      { name: 'Я' }, { name: 'Ю'.repeat(61) }, { task: '  1234  ' }, { task: 'x'.repeat(1001) },
      { id: '42' }, { channel: 'chat' }, { contact: 'bad email' },
      { channel: 'phone', contact: '123-45' }, { channel: 'telegram', contact: '@123' },
      { source: 'test' }, { consent: 1 }, { service: 'other' }
    ]) await post({ ...lead, ...change }, 400);
    await post('{', 400);
    await post([], 400);
    await post(lead, 415, { 'Content-Type': 'text/plain' });
    await post(lead, 403, { Origin: 'https://example.org' });
    await post({ ...lead, task: 'x'.repeat(17 * 1024) }, 413);
    assert.deepEqual(await list(), []);
  });
  await t.test('Один номер при повторах, запись без передачи контакта в ответе', async () => {
    receipt = await post({ ...lead, status: 'done' }, 201, { Origin: url });
    assert.deepEqual(Object.keys(receipt).sort(), ['createdAt', 'id']);
    assert.equal(receipt.id, lead.id);
    assert.equal(receipt.createdAt, new Date(receipt.createdAt).toISOString());
    assert.deepEqual(await post(lead, 200), receipt);
    await post({ ...lead, name: 'Другое имя' }, 409);
    assert.deepEqual(await list(), [{ ...lead, ...receipt, status: 'new' }]);
  });
  await t.test('Вход команды, доступ к списку и смена статуса', async () => {
    const path = '/api/leads/' + lead.id;
    const patch = (status, auth = token, code = 200) =>
      request(path, code, { method: 'PATCH', auth, body: { status } });
    await request('/api/leads', 401);
    await request('/api/leads', 401, { auth: randomUUID() });
    await patch('done', randomUUID(), 401);
    await patch('deleted', token, 400);
    await request('/api/leads/' + randomUUID(), 404, { method: 'PATCH', auth: token, body: { status: 'done' } });
    assert.deepEqual(await patch('working'), { ok: true });
    assert.equal((await list())[0].status, 'working');
    await patch('done');
    assert.deepEqual(await post(lead, 200), receipt);
    assert.equal((await list())[0].status, 'done');
  });
  await t.test('Код и SQLite переживают перезапуск, код не попадает в консоль', async () => {
    await stop();
    await start();
    assert.ok(!output.includes(token));
    assert.deepEqual(await list(), [{ ...lead, ...receipt, status: 'done' }]);
    await post({ ...sample(), channel: 'phone', contact: '+7 (000) 000-00-00', source: 'manual', service: 'adapt' });
    await post({ ...sample(), channel: 'telegram', contact: '@demo_example', source: 'direct', service: 'general' });
    assert.deepEqual((await list()).map(item => item.channel), ['telegram', 'phone', 'email']);
  });
  await t.test('Ограничение частоты приёма и неверных кодов', async () => {
    for (let i = 0; i < 18; i++) await post(lead, 200);
    await post(lead, 429);
    for (let i = 0; i < 12; i++) await request('/api/leads', 401);
    await request('/api/leads', 429);
    assert.equal((await list()).length, 3);
  });
  await t.test('Две услуги в одной записи, повтор и проверка второй темы',async()=>{
    await stop();await start();
    const dual={...sample(),secondary:'docs'};
    await post({...dual,secondary:'hire'},400);
    await post({...dual,secondary:'bad'},400);
    await post({...dual,service:'general'},400);
    await post(dual);
    await post(dual,200);
    await post({...dual,secondary:'team'},409);
    await post({...dual,secondary:''},409);
    await stop();await start();
    const found=(await list()).filter(row=>row.id===dual.id);
    assert.equal(found.length,1);assert.equal(found[0].secondary,'docs');
  });
  await t.test('KADRY_TOKEN применяется без записи на диск', async () => {
    await stop();
    const override = randomBytes(18).toString('base64url');
    await start(override);
    await post({ ...lead, name: '42' }, 400);
    assert.ok(!output.includes(override));
    assert.equal((await readFile(tokenPath, 'utf8')).trim(), token);
    await request('/api/leads', 401, { auth: token });
    assert.equal((await request('/api/leads', 200, { auth: override })).leads.length, 4);
  });
});
