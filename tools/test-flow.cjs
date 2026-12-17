// Дополнительная проверка в Edge или Chrome. Запуск из корня проекта с установленным playwright.
'use strict';
const {chromium} = require('playwright');
const assert = require('node:assert/strict');
const {spawn} = require('node:child_process');
const {once} = require('node:events');
const {mkdtemp,readFile,rm} = require('node:fs/promises');
const {tmpdir} = require('node:os');
const {join,resolve} = require('node:path');
const {pathToFileURL} = require('node:url');
const root = resolve(__dirname,'..');

async function scenario(browser,width,url,token) {
  const page = await browser.newPage({viewport:{width,height:width===320?568:820},reducedMotion:width===320?'reduce':'no-preference'});
  const errors = [];
  page.on('pageerror', e=>errors.push(e.message));
  page.setDefaultTimeout(10000);
  const el = selector=>page.locator(selector);
  async function checkWidth() {
    assert.ok(await page.evaluate(()=>[document.documentElement,...document.querySelectorAll('dialog[open]')]
      .every(e=>e.scrollWidth<=e.clientWidth+1)), 'Горизонтальная прокрутка, ширина '+width);
  }
  await page.goto(url);
  if(token && width===1440) {
    const ms = await page.evaluate(rows=>{
      const run=()=>{ for(const q of rows) window.neuralMatch(q) };
      run();
      const start=performance.now();
      for(let i=0;i<3;i++) run();
      return (performance.now()-start)/(3*rows.length);
    },Object.values(require('./heldout-v4.json')).flat());
    console.log('Среднее время neuralMatch на наборе 4, мс:',ms.toFixed(2));
  }
  await checkWidth();
  await el('.hero [data-ai]').click();
  await el('.examples button').first().click();
  const task = 'Новички уходят в первую неделю';
  assert.equal(await el('#situation').inputValue(),task);
  await el('#pick [type=submit]').click();
  const topic = 'Адаптация сотрудников';
  assert.equal(await el('#match h4').innerText(),topic);
  await el('#match summary').click();
  assert.match(await el('#match details small').innerText(),/Модель учла/);
  await checkWidth();
  const question = 'Что входит в работу?';
  await el('#more').fill(question);
  await el('#follow button').click();
  assert.equal(await el('#match h4').innerText(),topic);
  await el('[data-go=adapt]').click();
  assert.equal(await el('#service').inputValue(),'adapt');
  assert.equal(await el('#task').inputValue(),task+'\n'+question);
  await checkWidth();
  await el('#lead [type=submit]').click();
  await el('#name-error').waitFor();
  await el('#name').fill('Анна');
  await el('#methods label').filter({hasText:'Эл. почта'}).click();
  await el('#contact').fill('anna@example.org');
  await el('#consent').check();
  await el('#lead [type=submit]').click();
  await el('#receipt').waitFor();
  const receipt = await el('#receipt').innerText();
  assert.ok(receipt.includes(topic));
  const code = receipt.split(' · ')[0];
  assert.match(code,/^ОК-[A-F0-9]{8}$/);
  await el('#open-lead').click();
  if(token) {
    await el('#token').fill(token);
    await checkWidth();
    await el('#login button').click();
  }
  await el('#status').waitFor();
  assert.equal(await el('#entry .row .meta').innerText(),code);
  assert.ok((await el('#entry').innerText()).includes(question));
  await el('#status').selectOption('working');
  await el('#entry .badge.working').waitFor();
  await page.reload();
  await el('#entry .badge.working').waitFor();
  assert.equal(await el('#status').inputValue(),'working');
  if(token && width===390) {
    // Порт 0 вместо реальной модели. После ошибки запись должна остаться доступной.
    await el('#prepare').click();
    await el('#plan .error').filter({hasText:'Qwen недоступна'}).waitFor();
  }
  await el(token?'#local-plan':'#prepare').click();
  const questions = await el('#plan li').allTextContents();
  assert.equal(questions.length,2);
  assert.equal(new Set(questions).size,2);
  assert.equal(await el('#plan h4').innerText(),topic);
  await checkWidth();
  assert.deepEqual(errors,[]);
  if(token&&width===390){
    await page.goto(url);
    await el('.hero [data-ai]').click();
    await el('.examples button').last().click();
    await el('#pick [type=submit]').click();
    await el('[data-go=docs]').click();
    assert.equal(await el('#secondary').inputValue(),'hire');
    await el('#sample').click();
    await el('#consent').check();
    await el('#lead [type=submit]').click();
    await el('#open-lead').click();
    await el('#status').waitFor();
    await page.reload();
    await el('#prepare').click();
    assert.equal(await el('#plan h4').innerText(),'Кадровые документы + Подбор персонала');
    await checkWidth();assert.deepEqual(errors,[]);
  }
  console.log(token?'SQLite':'Статика',width,'OK');
  await page.context().close();
}

async function main(){
  const dir = await mkdtemp(join(tmpdir(),'kadry-flow-'));
  const env = {...process.env,KADRY_DIR:dir,PORT:'0',KADRY_OLLAMA_PORT:'0'};
  delete env.KADRY_TOKEN;
  const proc = spawn(process.execPath,['server.mjs'],{cwd:root,env,windowsHide:true});
  proc.stderr.resume();
  let browser;
  try {
    const url = await new Promise((ok,fail)=>{
      const timer=setTimeout(()=>fail(Error('Сервер не запустился')),10000);
      let output='';
      proc.once('error',fail);
      proc.once('exit',()=>{clearTimeout(timer);fail(Error('Сервер остановлен'))});
      proc.stdout.setEncoding('utf8').on('data',chunk=>{
        output+=chunk;
        const address=output.match(/http:\/\/127\.0\.0\.1:\d+\//);
        if(address){clearTimeout(timer);ok(address[0])}
      });
    });
    const token=(await readFile(join(dir,'team-token.txt'),'utf8')).trim();
    browser = await chromium.launch({channel:process.env.BROWSER_CHANNEL||'msedge',headless:true});
    console.log(process.env.BROWSER_CHANNEL||'msedge',browser.version());
    for(const width of [320,390,768,1440]) {
      await scenario(browser,width,url,token);
      await scenario(browser,width,pathToFileURL(join(root,'index.html')).href);
    }
  } finally {
    if(browser) await browser.close();
    if(proc.pid && proc.exitCode===null && !proc.signalCode){
      const ended=once(proc,'exit');
      proc.kill();
      await ended;
    }
    await rm(dir,{recursive:true,force:true,maxRetries:3});
  }
}
main().catch(e=>{console.error(e);process.exitCode=1});


