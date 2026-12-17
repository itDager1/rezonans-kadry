// Изолированные профили. Нужен Playwright и Edge (или BROWSER_CHANNEL=chrome).
const {chromium}=require('playwright'),assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path');
const root=path.resolve(__dirname,'..'),{pathToFileURL}=require('node:url');
const url=s=>pathToFileURL(path.resolve(root,s)).href;
(async()=>{
const browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL||'msedge'}),failures=[];
try{
 for(const width of [320,390,1366]){
  const open=async file=>{
   const page=await browser.newPage({viewport:{width,height:width===320?640:850},reducedMotion:'reduce'});
   page.setDefaultTimeout(4500);page.on('pageerror',err=>failures.push(err.message));
   await page.goto(url(file));return page;
  };
  const check=async p=>assert(await p.evaluate(()=>[document.documentElement,...document.querySelectorAll('dialog[open]')].every(e=>e.scrollWidth<=e.clientWidth+1)));
  const shot=async(p,id)=>{if(process.env.QA_SHOTS)await p.screenshot({path:path.resolve(process.env.QA_SHOTS,width+id+'.png')})};
  const p=await open('index.html');
  await p.click('.hero [data-ai]');await p.click('.examples button:last-child');await p.click('#pick button[type=submit]');
  await p.waitForSelector('.second-answer');await check(p);await shot(p,'two');
  await p.click('[data-another]');assert.equal(await p.inputValue('#service'),'hire');assert.equal(await p.inputValue('#secondary'),'docs');
  await p.click('#sample');assert.equal(await p.inputValue('#contact'),'anna@example.org');assert(!await p.isChecked('#consent'));await p.check('#consent');await check(p);
  await p.click('#lead [type=submit]');await p.waitForSelector('#success');
  const code=(await p.innerText('#receipt')).split(' · ')[0];await p.click('#handoff');await p.waitForSelector('#download-demo');await check(p);await shot(p,'send');
  const pass=await p.innerText('#passcode');
  const [file]=await Promise.all([p.waitForEvent('download'),p.click('#download-demo')]);
  const data=await fs.readFile(await file.path());assert(!data.includes('anna@example.org'));
  await p.keyboard.press('Escape');
  const team=await open('team.html');
  await team.waitForSelector('#empty');
  async function begin(){
    await team.click('#import-demo');await team.setInputFiles('#package',await file.path());
    await team.fill('#file-key',pass);
  }
  await begin();await team.fill('#file-key','a'.repeat(22));await team.click('#unpack button');
  await team.waitForSelector('#transfer-error');assert(await team.isHidden('#accept-demo'));
  await team.fill('#file-key',pass);await team.click('#unpack button');await team.waitForSelector('#preview');await check(team);
  assert((await team.innerText('#preview')).includes(code));await team.click('#accept-demo');await team.waitForSelector('#entry');
  await team.fill('#search','Кадровые документы');assert.equal(await team.locator('.ticket').count(),1);
  await team.selectOption('#status','working');await team.waitForSelector('.working');await team.reload();await team.waitForSelector('.working');
  await begin();await team.click('#unpack button');await team.click('#accept-demo');await team.waitForSelector('.working');
  assert.equal(await team.locator('.ticket').count(),1);
  await team.click('#prepare');assert.equal(await team.locator('#plan li').count(),2);await check(team);
  assert.match(await team.innerText('#plan h4'),/Подбор персонала \+ Кадровые документы/);
  const [csv]=await Promise.all([team.waitForEvent('download'),team.click('#export')]);
  assert.match(await fs.readFile(await csv.path(),'utf8'),/Подбор персонала \+ Кадровые документы/);
  await team.locator('#plan').scrollIntoViewIfNeeded();await shot(team,'plan');
  const lab=await open('check.html');await lab.waitForSelector('#rows details');
  assert.match(await lab.innerText('#summary'),/^38 из 40/);await check(lab);await shot(lab,'lab');
  await lab.check('#errors');assert.equal(await lab.locator('#rows details:visible').count(),2);
  await lab.selectOption('#set','Набор 4');
  for(const [k,n] of [['alone',72],['both',76],['site',80]]){
    await lab.selectOption('#mode',k);assert.match(await lab.innerText('#summary'),new RegExp('^'+n+' из 80'));
  }
  await lab.selectOption('#set','Две услуги');assert.match(await lab.innerText('#summary'),/^12 из 12/);
  await lab.fill('#phrase','Нужна программа адаптации стажёров');await lab.click('#probe button');
  assert.match(await lab.innerText('#compare'),/Адаптация/);await check(lab);
  for(const pg of [p,team,lab])await pg.context().close();
  console.log(width,'OK');
 }
 assert.deepEqual(failures,[]);
}finally{await browser.close()}
})();
