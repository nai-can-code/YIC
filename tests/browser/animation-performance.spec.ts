import {test,expect} from '@playwright/test';

const painted=async(page:import('@playwright/test').Page)=>page.evaluate(()=>new Promise<void>(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))));

test('the bulb trace has a partial dash offset instead of appearing fully drawn',async({page})=>{
 await page.goto('/');
 await page.locator('[data-poster-ready=true]').waitFor();
 const outline=page.locator('.glass-outline');
 await expect.poll(()=>outline.evaluate(e=>parseFloat(getComputedStyle(e).strokeDashoffset))).toBeLessThan(.95);
 const offset=await outline.evaluate(e=>parseFloat(getComputedStyle(e).strokeDashoffset));
 expect(offset).toBeGreaterThan(.01);
 await expect(page.locator('.poster-study')).toHaveAttribute('data-intro','playing');
 await expect(page.locator('.poster-study')).toHaveAttribute('data-intro','complete');
 expect(await outline.evaluate(e=>parseFloat(getComputedStyle(e).strokeDashoffset))).toBe(0);
});

test('refresh replays the entrance after navigating to the projects',async({page})=>{
 await page.goto('/#poster-gallery');
 await page.locator('[data-poster-ready=true]').waitFor();
 await expect(page.locator('.poster-study')).toHaveAttribute('data-intro','complete');
 await page.reload();
 await page.locator('[data-poster-ready=true]').waitFor();
 await expect(page.locator('.poster-study')).toHaveAttribute('data-intro','playing');
 expect(await page.evaluate(()=>scrollY)).toBe(0);
 expect(new URL(page.url()).hash).toBe('');
 await expect(page.locator('.poster-study')).toHaveAttribute('data-intro','complete');
 // Replay remains available without another navigation.
 await page.getByRole('button',{name:'Start again'}).click();
 await expect(page.locator('.poster-study')).toHaveAttribute('data-intro','playing');
});

test('scrolling leaves the completed bulb geometry and offscreen type alone',async({page})=>{
 await page.goto('/?view=page');
 await page.locator('[data-poster-ready=true]').waitFor();
 await page.evaluate(()=>document.fonts.ready);await painted(page);
 await page.evaluate(()=>{
  (window as any).__bulbChanges=0;(window as any).__typeChanges=0;
  new MutationObserver(rs=>{(window as any).__bulbChanges+=rs.filter(r=>r.attributeName==='d').length;}).observe(document.querySelector('.drawn-bulb')!,{attributes:true,subtree:true});
  new MutationObserver(rs=>{(window as any).__typeChanges+=rs.length;}).observe(document.querySelector('.gallery-type-field')!,{attributes:true,subtree:true});
 });
 for(const y of [200,400,600,800]){await page.evaluate(y=>scrollTo({top:y,behavior:'instant'}),y);await painted(page);}
 expect(await page.evaluate(()=>(window as any).__bulbChanges)).toBe(0);
 expect(await page.evaluate(()=>(window as any).__typeChanges)).toBe(0);
 await expect(page.locator('.gallery-type-stage')).toHaveCSS('visibility','hidden');
 const top=await page.locator('.gallery-type-track').evaluate(e=>e.getBoundingClientRect().top+scrollY);
 await page.evaluate(y=>scrollTo({top:y,behavior:'instant'}),top);await painted(page);
 await expect(page.locator('.gallery-type-stage')).toHaveCSS('visibility','visible');
 const wheelBefore=await page.locator('.poster-wheel').getAttribute('style');
 await page.evaluate(()=>scrollBy({top:120,behavior:'instant'}));await painted(page);
 expect(await page.locator('.poster-wheel').getAttribute('style')).toBe(wheelBefore);
});

test('intro travel is a compositor animation and pauses while the page is inactive',async({page})=>{
 await page.goto('/');await page.locator('[data-poster-ready=true]').waitFor();
 const identity=page.locator('.poster-moving-identity');
 await expect.poll(()=>identity.evaluate(e=>e.getAnimations().some(a=>a.id==='yic-intro-travel'&&a.playState==='running'))).toBe(true);
 // Headless Chromium keeps all test tabs visible; exercise the visibility boundary explicitly.
 await page.evaluate(()=>{Object.defineProperty(document,'hidden',{configurable:true,get:()=>true});document.dispatchEvent(new Event('visibilitychange'));});
 await expect.poll(()=>identity.evaluate(e=>e.getAnimations().find(a=>a.id==='yic-intro-travel')?.playState)).toBe('paused');
 const time=await identity.evaluate(e=>Number(e.getAnimations().find(a=>a.id==='yic-intro-travel')!.currentTime));
 await page.waitForTimeout(3700);
 expect(await identity.evaluate(e=>Number(e.getAnimations().find(a=>a.id==='yic-intro-travel')!.currentTime))).toBeCloseTo(time,0);
 await page.evaluate(()=>{Object.defineProperty(document,'hidden',{configurable:true,get:()=>false});document.dispatchEvent(new Event('visibilitychange'));});
 await expect(page.locator('.poster-study')).toHaveAttribute('data-intro','playing');
 await expect.poll(()=>identity.evaluate(e=>e.getAnimations().some(a=>a.id==='yic-intro-travel'&&a.playState==='running'))).toBe(true);
 await expect(page.locator('.poster-study')).toHaveAttribute('data-intro','complete');
 await expect.poll(()=>identity.evaluate(e=>e.getAnimations().length)).toBe(0);
});

test('scroll then refresh replays even if the browser restores scroll late',async({page})=>{
 await page.goto('/');await expect(page.locator('.poster-study')).toHaveAttribute('data-intro','complete');
 await page.mouse.wheel(0,1100);
 await expect.poll(()=>page.evaluate(()=>scrollY)).toBeGreaterThan(800);
 await page.reload();await page.locator('[data-poster-ready=true]').waitFor();
 await expect(page.locator('.poster-study')).toHaveAttribute('data-intro','playing');
 // Model Firefox restoring the old position after the initial effect has run.
 await page.evaluate(()=>scrollTo({top:1100,behavior:'instant'}));
 await expect.poll(()=>page.evaluate(()=>scrollY)).toBe(0);
 await page.waitForTimeout(400);
 await expect(page.locator('.poster-study')).toHaveAttribute('data-intro','playing');
 // A new gesture still dismisses the intro immediately and scrolls normally.
 await page.mouse.wheel(0,350);
 await expect.poll(()=>page.evaluate(()=>scrollY)).toBeGreaterThan(200);
 await expect(page.locator('.poster-study')).toHaveAttribute('data-intro','complete');
});


test('the assembled artwork takes over only after the bulb morph',async({page})=>{
 await page.goto('/');await page.locator('[data-poster-ready=true]').waitFor();
 const identity=page.locator('.poster-moving-identity');
 await expect(identity).toHaveAttribute('data-assembled','false');
 await expect(page.locator('.poster-moving-drawing')).toHaveCSS('visibility','visible');
 await expect(identity).toHaveAttribute('data-assembled','true');
 expect(await page.locator('.poster-assembled-mark').evaluate(e=>(e as HTMLImageElement).complete&&(e as HTMLImageElement).naturalWidth>0)).toBe(true);
 await expect(page.locator('.poster-moving-drawing')).toHaveCSS('visibility','hidden');
 await expect(page.locator('.poster-assembled-mark')).toHaveCSS('visibility','visible');
});

test('the gold spark covers startup until the landing module is ready',async({page})=>{
 let resume!:()=>void;
 const gate=new Promise<void>(resolve=>{resume=resolve});
 await page.route('**/PosterStudy.tsx*',async route=>{await gate;await route.continue()});
 await page.goto('/',{waitUntil:'domcontentloaded'});
 try {
  const loader=page.getByRole('status',{name:'Loading YIC'});
  await expect(loader).toHaveCSS('background-color','rgb(24, 24, 24)');
  await expect(loader).toHaveCSS('position','fixed');
  await page.emulateMedia({reducedMotion:'reduce'});
  expect(await loader.evaluate(el=>getComputedStyle(el,'::after').animationName)).toBe('none');
 } finally {resume()}
 await expect(page.locator('.poster-study')).toBeVisible();
 await expect(page.locator('.yic-loading')).toHaveCount(0);
});
