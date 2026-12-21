import {test,expect,type Page} from '@playwright/test';
async function arrive(page:Page){
 await page.goto('/?view=page#poster-gallery');await page.locator('[data-poster-ready="true"]').waitFor();await page.evaluate(()=>document.fonts.ready);
 const top=await page.locator('#poster-gallery').evaluate(e=>e.getBoundingClientRect().top+scrollY-(innerWidth<=700?72:84));
 await page.evaluate(y=>scrollTo({top:y,behavior:'instant'}),top);
 await page.evaluate(()=>new Promise<void>(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))));
}
test('four projects form a normal two-column gallery under a permanent heading',async({page})=>{
 await page.setViewportSize({width:1440,height:900});await arrive(page);
 await expect(page.getByRole('heading',{name:'Made at YIC.',exact:true})).toBeVisible();
 await expect(page.locator('.gallery-card')).toHaveCount(4);
 const cards=await page.locator('.gallery-card').evaluateAll(es=>es.map(e=>{const r=e.getBoundingClientRect();return {x:r.x,y:r.y,width:r.width};}));
 expect(cards[0].y).toBe(cards[1].y);expect(cards[2].y).toBe(cards[3].y);expect(cards[2].y).toBeGreaterThan(cards[0].y);
 expect(cards[0].width).toBe(cards[1].width);
 for(const frame of await page.locator('.gallery-card .poster-project-preview').all()){
  const r=await frame.boundingBox();expect(r!.width/r!.height).toBeCloseTo(4/3,2);
 }
 await expect(page.locator('.poster-void-stage,.gallery-selection,.poster-void-controls')).toHaveCount(0);
 await page.locator('#poster-gallery').screenshot({path:'test-results/gallery-grid-desktop.png'});
 const height=await page.evaluate(()=>document.documentElement.scrollHeight);
 await page.locator('.poster-footer').scrollIntoViewIfNeeded();
 await expect(page.getByRole('heading',{name:'Made at YIC.',exact:true})).toHaveCSS('opacity','1');
 expect(await page.evaluate(()=>document.documentElement.scrollHeight)).toBe(height);
 await page.screenshot({path:'test-results/gallery-grid-closing.png'});
});
test('the four-card gallery fits phone, tablet and short screens',async({page})=>{
 for(const [width,height] of [[390,844],[320,640],[768,1024],[1280,600]]){
  await page.setViewportSize({width,height});await arrive(page);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth)).toBe(false);
  const first=await page.locator('.gallery-card').nth(0).boundingBox(),second=await page.locator('.gallery-card').nth(1).boundingBox();
  if(width<=700)expect(second!.y).toBeGreaterThan(first!.y+first!.height);else expect(second!.y).toBe(first!.y);
  await expect(page.locator('.gallery-card h3').first()).toBeVisible();
  await page.locator('#poster-gallery').screenshot({path:`test-results/gallery-grid-${width}.png`});
 }
});
test('scrolling over project images always scrolls the page naturally',async({page})=>{
 await page.setViewportSize({width:1440,height:900});await arrive(page);
 const frame=await page.locator('.gallery-card .poster-project-preview').first().boundingBox();
 await page.mouse.move(frame!.x+frame!.width/2,Math.min(700,frame!.y+frame!.height/2));
 const {y,remaining}=await page.evaluate(()=>({y:scrollY,remaining:document.documentElement.scrollHeight-innerHeight-scrollY}));
 expect(remaining).toBeGreaterThan(0);await page.mouse.wheel(0,350);
 await expect.poll(()=>page.evaluate(()=>scrollY)).toBeGreaterThan(y+Math.min(200,remaining-1));
 const after=await page.evaluate(()=>scrollY);await page.mouse.wheel(0,-200);
 await expect.poll(()=>page.evaluate(()=>scrollY)).toBeLessThan(after-Math.min(150,after));
 for(const card of await page.locator('.gallery-card').all())await expect(card).toHaveCSS('transform','none');
});
test('all six materials and access links remain intact and keyboard reachable',async({page})=>{
 await arrive(page);
 const expected=['https://akdnxipn2026.lovable.app/','https://geoguardian.lovable.app/','https://drive.google.com/file/d/1BKdndroCbkrvXTas_XrAOjVRMaZZ4Opr/view','https://docs.google.com/presentation/d/1bvOnZfShdCHGBj0cxY-kTcf91SESPKQ2bRYmFuslzTU/edit','https://sprout-care-crew.lovable.app/','https://gamma.app/docs/TreeBuddy--ckd1swie614dz1w?mode=doc'];
 const links=page.locator('.gallery-card a');await expect(links).toHaveCount(6);
 for(let i=0;i<6;i++){
  await expect(links.nth(i)).toHaveAttribute('href',expected[i]);await expect(links.nth(i)).toHaveAttribute('target','_blank');
 }
 await links.first().focus();
 for(let i=1;i<6;i++){await page.keyboard.press('Tab');await expect(links.nth(i)).toBeFocused();}
 await expect(page.locator('.poster-footer').getByRole('link',{name:'My workspace'})).toHaveAttribute('href','/workspaces');
});
test('reduced motion keeps the same gallery and replay still returns home',async({page})=>{
 await page.emulateMedia({reducedMotion:'reduce'});await arrive(page);
 await expect(page.locator('.gallery-card')).toHaveCount(4);
 await expect(page.locator('.gallery-card').first()).toHaveCSS('position','relative');
 await expect(page.locator('.drawn-bulb')).toHaveCount(1);
 await page.getByRole('button',{name:/Start again/}).click();
 await expect.poll(()=>page.evaluate(()=>scrollY)).toBeLessThan(2);
 await expect(page.getByRole('link',{name:'YIC home',exact:true})).toBeFocused();
});

test('the repeated type scene turns and sweeps while all four days stay consistent',async({page})=>{
 for(const [width,height] of [[1440,900],[768,1024]]){
  await page.setViewportSize({width,height});await arrive(page);
  const t=await page.locator('.gallery-type-track').evaluate(e=>e.getBoundingClientRect().top+scrollY),header=width<=700?72:84;
  const travel=await page.locator('.poster-study').evaluate(e=>parseFloat((e as HTMLElement).style.getPropertyValue('--type-scroll-travel'))),documentHeight=await page.evaluate(()=>document.documentElement.scrollHeight);
  await expect(page.locator('.gallery-type-row')).toHaveCount(9);
  for(const progress of [0,.2,.45,.65,.8,.95,1,.65,.2,0,1]){
   await page.evaluate(y=>scrollTo({top:y,behavior:'instant'}),t-header+travel*progress);
   await page.evaluate(()=>new Promise<void>(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r()))));
   await expect.poll(()=>page.locator('.gallery-type-track').evaluate(e=>Number((e as HTMLElement).dataset.typeProgress))).toBeCloseTo(progress,1);
   for(const day of await page.locator('.poster-day-surface').all())await expect(day).toHaveCSS('transform','none');
   for(const card of await page.locator('.gallery-card').all())await expect(card).toHaveCSS('transform','none');
   expect(await page.evaluate(()=>document.documentElement.scrollHeight)).toBe(documentHeight);
   expect(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth)).toBe(false);
   if(progress===0||progress===.2||progress===.45||progress===.65||progress===.8||progress===1)await page.screenshot({path:`test-results/type-field-${width}-${progress}.png`});
  }
  await expect(page.locator('.gallery-type-stage')).toHaveCSS('visibility','hidden');
  await expect(page.locator('.gallery-arrival-surface')).toHaveCSS('transform','none');
 }
});

test('direct gallery links skip the type performance and reduced motion keeps normal flow',async({page})=>{
 await page.setViewportSize({width:1440,height:900});await page.goto('/?view=page#poster-gallery');
 await expect.poll(()=>page.locator('.gallery-type-track').evaluate(e=>Number((e as HTMLElement).dataset.typeProgress))).toBe(1);
 await expect(page.locator('.gallery-arrival-surface')).toHaveCSS('transform','none');
 await page.locator('.poster-nav').getByRole('link',{name:'About YIC'}).click();
 await page.locator('.poster-nav').getByRole('link',{name:'Projects',exact:true}).click();
 await expect.poll(()=>page.locator('.gallery-type-track').evaluate(e=>Number((e as HTMLElement).dataset.typeProgress))).toBe(1);
 await page.emulateMedia({reducedMotion:'reduce'});await page.reload();
 await expect(page.locator('.gallery-type-track')).toHaveCSS('display','none');
 await expect(page.locator('.gallery-arrival-surface')).toHaveCSS('transform','none');
 await expect(page.locator('.poster-day-scene-04')).toHaveCSS('visibility','visible');
});

test('day cards retain their full shape throughout native stacking and reversal',async({page})=>{
 for(const [width,height] of [[1440,900],[390,844],[320,740],[1280,600]]){
  await page.setViewportSize({width,height});await arrive(page);
  const geometry=await page.evaluate(()=>{
   const scenes=Array.from(document.querySelectorAll<HTMLElement>('.poster-day-scene'));
   const track=document.querySelector<HTMLElement>('.gallery-type-track')!;
   let top=(getComputedStyle(track).display==='none'?document.querySelector('#poster-gallery')!:track).getBoundingClientRect().top+scrollY;
   const positions=scenes.map(()=>0),heights=scenes.map(e=>e.offsetHeight);
   for(let i=3;i>=0;i--){top-=heights[i];positions[i]=top;}
   return {positions,heights,documentHeight:document.documentElement.scrollHeight};
  });
  const header=width<=700?72:84;
  for(let i=0;i<3;i++){
   const scene=page.locator('.poster-day-scene').nth(i);
   const start=header+Math.min(220,geometry.heights[i]*.65),travel=Math.min(100,geometry.heights[i]*.28);
   for(const progress of [0,.5,1,1.5,.5,0]){
    await page.evaluate(y=>scrollTo({top:y,behavior:'instant'}),geometry.positions[i+1]-start+travel*progress);
    await page.evaluate(()=>new Promise<void>(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))));
    await expect(scene.locator('.poster-day-surface')).toHaveCSS('transform','none');
    expect(await page.evaluate(()=>document.documentElement.scrollHeight)).toBe(geometry.documentHeight);
    if(i===1&&progress===.5)await page.screenshot({path:`test-results/day-close-${width}.png`});
   }
  }
  expect(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth)).toBe(false);
 }
});

test('day cards retain their original compact padding',async({page})=>{
 for(const [width,height] of [[1440,900],[768,1024],[390,844],[320,740],[1280,600]]){
  await page.setViewportSize({width,height});await page.goto('/?view=page#poster-about');
  await page.locator('[data-poster-ready="true"]').waitFor();await page.evaluate(()=>document.fonts.ready);
  await expect(page.locator('.poster-wheel-paper')).toHaveCount(0);
  const bottom=await page.locator('.poster-day-surface').first().evaluate(e=>parseFloat(getComputedStyle(e).paddingBottom));
  expect(bottom).toBe(width<=700?32:44);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth)).toBe(false);
 }
});



test('the closing utilities remain keyboard reachable in normal flow',async({page})=>{
 await page.setViewportSize({width:1440,height:900});await arrive(page);
 await page.locator('.gallery-card a').last().focus();await page.keyboard.press('Tab');
 await expect(page.locator('#poster-info summary')).toBeFocused();await page.keyboard.press('Tab');
 await expect(page.locator('.poster-footer a').first()).toBeFocused();
 await expect(page.locator('.poster-footer a').first()).toBeInViewport();
 await expect(page.locator('.poster-footer')).toHaveCSS('position','relative');
});

test('the final projects and compact footer share the ending without an extra screen',async({page})=>{
 for(const [width,height] of [[1440,900],[768,1024],[390,844],[320,640],[1280,600]]){
  await page.setViewportSize({width,height});await arrive(page);
  await page.evaluate(()=>scrollTo({top:document.documentElement.scrollHeight,behavior:'instant'}));
  await page.evaluate(()=>new Promise<void>(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))));
  const footer=await page.locator('.poster-footer').boundingBox(),last=await page.locator('.gallery-card').last().boundingBox();
  expect(footer!.height).toBeLessThan(height*.4);
  expect(last!.y+last!.height).toBeLessThan(footer!.y);
  if(height>700||width<=700)expect(last!.y).toBeGreaterThanOrEqual(width<=700?72:84);
  const title=await page.locator('.gallery-card h3').last().boundingBox();expect(title!.y).toBeGreaterThan(width<=700?72:84);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth)).toBe(false);
  for(const link of await page.locator('.poster-footer a,.poster-footer button').all())await expect(link).toBeInViewport();
  await page.screenshot({path:`test-results/gallery-shared-ending-${width}.png`});
 }
});


test('keyboard focus can skip the decorative scene and fast scrolling remains native',async({page})=>{
 await page.setViewportSize({width:1440,height:900});await arrive(page);
 const t=await page.locator('.gallery-type-track').evaluate(e=>e.getBoundingClientRect().top+scrollY);
 const travel=await page.locator('.poster-study').evaluate(e=>parseFloat((e as HTMLElement).style.getPropertyValue('--type-scroll-travel')));
 await page.evaluate(y=>scrollTo({top:y,behavior:'instant'}),t-84+travel*.45);
 await page.locator('.gallery-card a').first().focus();
 await expect.poll(()=>page.locator('.gallery-type-track').evaluate(e=>Number((e as HTMLElement).dataset.typeProgress))).toBe(1);
 await expect(page.locator('.gallery-card a').first()).toBeFocused();
 await page.evaluate(y=>scrollTo({top:y,behavior:'instant'}),t-84+travel*.3);
 const y=await page.evaluate(()=>scrollY);await page.mouse.move(700,400);await page.mouse.wheel(0,700);
 await expect.poll(()=>page.evaluate(()=>scrollY)).toBeGreaterThan(y+600);
 await page.mouse.wheel(0,-600);await expect.poll(()=>page.evaluate(()=>scrollY)).toBeLessThan(y+200);
});


test('the review entry opens at the start of the type scene',async({page})=>{
 await page.setViewportSize({width:1440,height:900});await page.goto('/?view=page#poster-gallery-entry');
 await expect.poll(()=>page.locator('.gallery-type-track').evaluate(e=>Number((e as HTMLElement).dataset.typeProgress))).toBeLessThan(.01);
 await expect(page.locator('.gallery-type-stage')).toHaveCSS('visibility','visible');
});

test('phones scroll vertically through themes and the repeated gallery title',async({page})=>{
 for(const [width,height] of [[320,640],[390,844],[700,900]]){
  await page.setViewportSize({width,height});await arrive(page);
  await expect(page.locator('.possibility-orbit')).toBeHidden();
  await expect(page.locator('.gallery-type-stage')).toBeHidden();
  await expect(page.locator('.possibility-accessible-list li')).toHaveCount(6);
  await expect(page.locator('.mobile-type-stack span')).toHaveCount(5);
  for(const selector of ['.poster-wheel','.mobile-type-stack']){
   const section=page.locator(selector);
   await section.evaluate(e=>scrollBy(0,e.getBoundingClientRect().top-72));
   await expect(section).toBeInViewport();
   const before=(await section.boundingBox())!;
   await page.mouse.wheel(0,140);
   await expect.poll(async()=> (await section.boundingBox())!.y).toBeLessThan(before.y-100);
   expect((await section.boundingBox())!.x).toBe(before.x);
  }
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBe(width);
  expect(await page.locator('.gallery-type-track').evaluate(e=>Math.abs(e.getBoundingClientRect().bottom-document.querySelector('#poster-gallery')!.getBoundingClientRect().top))).toBeLessThan(2);
 }
});
