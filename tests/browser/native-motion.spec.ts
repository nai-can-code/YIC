import {test,expect,type Page} from '@playwright/test';
const painted=(page:Page)=>page.evaluate(()=>new Promise<void>(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r()))));
async function ready(page:Page){
 await page.goto('/?view=page');await page.locator('[data-poster-ready=true]').waitFor();
 await page.evaluate(()=>Promise.all(Array.from(document.images).map(image=>{image.loading='eager';return image.decode().catch(()=>{});})));
 await page.evaluate(()=>document.fonts.ready);await painted(page);
}

test('native scroll timelines move the wheel and type without rewriting text styles',async({page})=>{
 await ready(page);
 test.skip(!await page.evaluate(()=>typeof(window as any).ScrollTimeline==='function'),'Native timelines unavailable in this browser');
 await expect(page.locator('.poster-study')).toHaveAttribute('data-scroll-driver','native');
 // Late project-image load events must not cancel and rebuild unchanged timelines.
 await page.evaluate(()=>{
  (window as any).__scrollEffects=document.getAnimations().filter(a=>a.id.startsWith('yic-scroll-'));
  document.querySelector('.gallery-card img')!.dispatchEvent(new Event('load'));
 });
 await page.waitForTimeout(600);
 expect(await page.evaluate(()=>{
  const current=document.getAnimations();
  return (window as any).__scrollEffects.every((a:Animation)=>current.includes(a));
 })).toBe(true);
 await page.evaluate(()=>{
  (window as any).__movingTextWrites=0;
  new MutationObserver(records=>{(window as any).__movingTextWrites+=records.length;}).observe(document.querySelector('.possibility-orbit')!,{attributes:true,attributeFilter:['style'],subtree:true});
 });
 for(const y of [800,1000,1400]){await page.evaluate(y=>scrollTo({top:y,behavior:'instant'}),y);await painted(page);}
 expect(await page.evaluate(()=>(window as any).__movingTextWrites)).toBe(0);
 const top=await page.locator('.gallery-type-track').evaluate(e=>e.getBoundingClientRect().top+scrollY);
 await page.evaluate(y=>scrollTo({top:y,behavior:'instant'}),top);await painted(page);
 await expect(page.locator('.poster-study')).toHaveAttribute('data-scroll-driver','native');
 await page.evaluate(()=>{
  (window as any).__typeWrites=0;
  new MutationObserver(records=>{(window as any).__typeWrites+=records.length;}).observe(document.querySelector('.gallery-type-field')!,{attributes:true,attributeFilter:['style'],subtree:true});
 });
 const x=await page.locator('.gallery-type-row span').first().evaluate(e=>new DOMMatrix(getComputedStyle(e).transform).m41);
 await page.evaluate(()=>scrollBy({top:300,behavior:'instant'}));await painted(page);
 const next=await page.locator('.gallery-type-row span').first().evaluate(e=>new DOMMatrix(getComputedStyle(e).transform).m41);
 expect(next).not.toBe(x);
 expect(await page.evaluate(()=>(window as any).__typeWrites)).toBe(0);
 // Wide transformed ancestors exceed Gecko's prerender limits. Only the compact
 // repeated phrases should animate; the layout containers remain untransformed.
 const surfaces=await page.evaluate(()=>document.getAnimations().filter(a=>a.id.startsWith('yic-scroll-type')).map(a=>{
  const node=(a.effect as KeyframeEffect).target as HTMLElement;
  return {tag:node.tagName,width:node.offsetWidth*devicePixelRatio};
 }));
 expect(surfaces.length).toBeGreaterThan(0);
 expect(surfaces.every(s=>s.tag==='SPAN'&&s.width<4096)).toBe(true);
 await expect(page.locator('.gallery-type-field')).toHaveCSS('transform','none');
 await expect(page.locator('.gallery-type-row').first()).toHaveCSS('transform','none');
 await page.evaluate(()=>document.querySelector('.gallery-card img')!.dispatchEvent(new Event('load')));
 await page.waitForTimeout(600);
 expect(await page.evaluate(()=>{
  const current=document.getAnimations();
  return (window as any).__scrollEffects.every((a:Animation)=>current.includes(a));
 })).toBe(true);
 // Resizing rebuilds the timeline against the new document/viewport dimensions.
 await page.setViewportSize({width:390,height:844});await painted(page);
 await expect(page.locator('.poster-study')).toHaveAttribute('data-scroll-driver','javascript');
 expect(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth)).toBe(false);
 await page.emulateMedia({reducedMotion:'reduce'});await painted(page);
 expect(await page.evaluate(()=>document.getAnimations().filter(a=>a.id.startsWith('yic-scroll-')).length)).toBe(0);
});

test('browsers without native scroll timelines retain the wheel and reversible type motion',async({page})=>{
 await page.addInitScript(()=>Object.defineProperty(window,'ScrollTimeline',{configurable:true,value:undefined}));
 await ready(page);
 await expect(page.locator('.poster-study')).toHaveAttribute('data-scroll-driver','javascript');
 const top=await page.locator('.gallery-type-track').evaluate(e=>e.getBoundingClientRect().top+scrollY);
 await page.evaluate(y=>scrollTo({top:y,behavior:'instant'}),top);await painted(page);
 const before=await page.locator('.gallery-type-row span').first().evaluate(e=>getComputedStyle(e).transform);
 await page.evaluate(()=>scrollBy({top:300,behavior:'instant'}));await painted(page);
 expect(await page.locator('.gallery-type-row span').first().evaluate(e=>getComputedStyle(e).transform)).not.toBe(before);
 await page.evaluate(y=>scrollTo({top:y,behavior:'instant'}),top);await painted(page);
 expect(await page.locator('.gallery-type-row span').first().evaluate(e=>getComputedStyle(e).transform)).toBe(before);
});
