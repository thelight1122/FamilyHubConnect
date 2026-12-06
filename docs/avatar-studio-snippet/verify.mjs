import { chromium } from '@playwright/test';
const browser=await chromium.launch({headless:true});
const page=await browser.newPage({viewport:{width:390,height:844}});
const failures=[];
async function check(name,fn){try{await fn();console.log('PASS '+name)}catch(e){failures.push(name);console.log('FAIL '+name+' '+e.message)}}
const assert=(condition,message)=>{if(!condition)throw Error(message)};
async function start(mode='saved', existing=false){await page.goto('http://127.0.0.1:5191/docs/avatar-studio-snippet/fixture.html');await page.evaluate(m=>window.fixture.setMode(m),mode);if(existing)await page.evaluate(()=>window.fixture.setValue({recipe:{shirt:'blue'},revision:'r1',portraitAssetId:'fixture'}));await page.getByRole('button',{name:'Edit my avatar'}).click();}
await check('save edits and close restores launcher focus',async()=>{
 await start();await page.getByLabel('Clothing').selectOption('peach');await page.getByRole('button',{name:'Save avatar',exact:true}).click();
 await page.getByText('Avatar saved.',{exact:true}).waitFor();assert(await page.locator('#notice').textContent()==='Saved for member-A','wrong member');
 await page.getByRole('button',{name:'Close',exact:true}).click();assert(await page.locator('#launcher').evaluate(e=>e===document.activeElement),'focus not restored');});
await check('conflict retains draft and deliberate reapply uses new revision',async()=>{
 await start('conflict',true);await page.getByLabel('Clothing').selectOption('peach');await page.getByRole('button',{name:'Save avatar',exact:true}).click();
 await page.getByRole('button',{name:'Keep my draft and use latest revision'}).click();
 assert(await page.getByLabel('Clothing').inputValue()==='peach','draft discarded');await page.evaluate(()=>window.fixture.setMode('saved'));
 await page.getByRole('button',{name:'Save avatar',exact:true}).click();await page.getByText('Avatar saved.',{exact:true}).waitFor();
 const req=await page.evaluate(()=>window.fixture.requests);assert(req[1].expectedRevision==='r2','wrong revision');assert(req[1].operationId!==req[0].operationId,'same operation reused');});
await check('uncertain save survives close and recovers without duplicate write',async()=>{
 await start('throw');await page.getByLabel('Clothing').selectOption('peach');await page.getByRole('button',{name:'Save avatar',exact:true}).click();
 await page.getByRole('button',{name:'Check save status'}).waitFor();assert(await page.getByLabel('Clothing').isDisabled(),'edits not locked');
 await page.getByRole('button',{name:'Close',exact:true}).click();await page.getByRole('button',{name:'Edit my avatar'}).click();
 await page.getByRole('button',{name:'Check save status'}).click();await page.getByText('Avatar saved.',{exact:true}).waitFor();
 assert(await page.evaluate(()=>window.fixture.requests.length)===1,'duplicate write');});
await check('confirmed rejection preserves draft for retry',async()=>{
 await start('rejected');await page.getByLabel('Clothing').selectOption('peach');await page.getByRole('button',{name:'Save avatar',exact:true}).click();
 await page.getByText('Fixture save rejected',{exact:true}).waitFor();assert(await page.getByLabel('Clothing').inputValue()==='peach','draft lost');});
await check('Escape closes dialog and returns focus',async()=>{
 await start();await page.keyboard.press('Escape');assert(await page.locator('dialog').count()===0,'dialog remains');assert(await page.locator('#launcher').evaluate(e=>e===document.activeElement),'focus not returned');});
await check('latest preview wins over delayed original',async()=>{
 await start();await page.getByLabel('Clothing').selectOption('peach');await page.waitForTimeout(250);
 const color=await page.locator('dialog img').evaluate(async img=>{const c=document.createElement('canvas');c.width=256;c.height=256;await img.decode();c.getContext('2d').drawImage(img,0,0);return Array.from(c.getContext('2d').getImageData(20,20,1,1).data)});
 assert(color[0]===248&&color[1]===185,'stale preview won');});

await check('retry uncertain request reuses exact operation payload',async()=>{
 await start('throw');await page.getByLabel('Clothing').selectOption('peach');await page.getByRole('button',{name:'Save avatar',exact:true}).click();
 await page.getByRole('button',{name:'Retry same save'}).waitFor();await page.evaluate(()=>window.fixture.setMode('saved'));
 await page.getByRole('button',{name:'Retry same save'}).click();await page.getByText('Avatar saved.',{exact:true}).waitFor();
 const req=await page.evaluate(()=>window.fixture.requests);assert(req.length===2&&JSON.stringify(req[0])===JSON.stringify(req[1]),'retry payload changed');});
await check('external deletion is detected without replacing draft',async()=>{
 await start('saved',true);await page.getByLabel('Clothing').selectOption('peach');
 await page.evaluate(()=>window.fixture.setValue(null));
 await page.getByText('Your profile changed elsewhere. Close and reopen to load it before saving.',{exact:true}).waitFor();
 assert(await page.getByRole('button',{name:'Save avatar',exact:true}).isDisabled(),'deleted avatar not detected');
 assert(await page.getByLabel('Clothing').inputValue()==='peach','draft replaced');});
await check('member switch suppresses late save callback',async()=>{
 await start();await page.getByRole('button',{name:'Save avatar',exact:true}).click();
 await page.evaluate(()=>window.fixture.switchMember());await page.waitForTimeout(100);
 assert(await page.locator('#notice').textContent()==='','old callback populated new member');});
await check('all eleven gallery images decode at mobile size',async()=>{
 await page.goto('http://127.0.0.1:5191/docs/art-gallery.html');
 const imgs=page.locator('figure img');assert(await imgs.count()===11,'wrong image count');
 const ok=await imgs.evaluateAll(async images=>Promise.all(images.map(async img=>{await img.decode();return img.naturalWidth===768&&img.naturalHeight===576})));
 assert(ok.every(Boolean),'image missing or incorrect dimensions');});

await browser.close();if(failures.length)process.exit(1);