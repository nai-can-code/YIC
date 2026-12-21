import {test,expect,type Page} from '@playwright/test';
const painted=(page:Page)=>page.evaluate(()=>new Promise<void>(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r()))));
const emulateGecko=async(page:Page)=>page.addInitScript(()=>{
 const supports=CSS.supports.bind(CSS);
 CSS.supports=((...args:string[])=>args[0]==='-moz-appearance'?true:(supports as (...args:string[])=>boolean)(...args)) as typeof CSS.supports;
});

test('cached type remains visible, reversible and recovers if its graphics context is lost',async({page})=>{
 await emulateGecko(page);await page.goto('/?view=page');await page.evaluate(()=>document.fonts.ready);
 await expect(page.locator('.gallery-type-stage')).toHaveAttribute('data-type-renderer','webgl');
 const geometry=await page.locator('.gallery-type-track').evaluate(e=>({top:e.getBoundingClientRect().top+scrollY,travel:parseFloat(document.querySelector<HTMLElement>('.poster-study')!.style.getPropertyValue('--type-scroll-travel'))}));
 const at=async(q:number)=>{await page.evaluate(y=>scrollTo({top:y,behavior:'instant'}),geometry.top-84+q*geometry.travel);await painted(page);};
 await at(.2);const first=await page.locator('.gallery-type-canvas').screenshot();
 const ink=await page.evaluate(async(data)=>{
  const image=new Image();image.src=data;await image.decode();const canvas=document.createElement('canvas');canvas.width=image.width;canvas.height=image.height;
  const ctx=canvas.getContext('2d')!;ctx.drawImage(image,0,0);const pixels=ctx.getImageData(0,0,canvas.width,canvas.height).data;let dark=0;
  for(let i=0;i<pixels.length;i+=4)if(pixels[i]<100&&pixels[i+1]<100&&pixels[i+2]<100)dark++;
  return dark/(pixels.length/4);
 },`data:image/png;base64,${first.toString('base64')}`);
 expect(ink).toBeGreaterThan(.05);expect(ink).toBeLessThan(.9);
 await at(.4);expect((await page.locator('.gallery-type-canvas').screenshot()).equals(first)).toBe(false);
 await at(.2);expect((await page.locator('.gallery-type-canvas').screenshot()).equals(first)).toBe(true);
 // Only the wheel needs DOM timelines while the type texture is active.
 expect(await page.evaluate(()=>document.getAnimations().filter(a=>a.id.startsWith('yic-scroll-type')).length)).toBe(0);
 await page.setViewportSize({width:390,height:844});await painted(page);
 await expect(page.locator('.gallery-type-canvas')).toHaveCount(0);
 await expect(page.locator('.mobile-type-stack')).toBeVisible();
 await page.setViewportSize({width:1280,height:800});await painted(page);
 await expect(page.locator('.gallery-type-stage')).toHaveAttribute('data-type-renderer','webgl');
 expect(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth)).toBe(false);
 await page.locator('.gallery-type-canvas').evaluate(e=>e.dispatchEvent(new Event('webglcontextlost',{cancelable:true})));
 await expect(page.locator('.gallery-type-canvas')).toHaveCount(0);
 await expect(page.locator('.gallery-type-stage')).toHaveAttribute('data-type-renderer','dom');
 await expect.poll(()=>page.evaluate(()=>document.getAnimations().filter(a=>a.id.startsWith('yic-scroll-type')).length)).toBe(45);
 await page.emulateMedia({reducedMotion:'reduce'});await painted(page);
 await expect(page.locator('.gallery-type-track')).toHaveCSS('display','none');
});

test('Zen retains the DOM animation when cached graphics are unavailable',async({page})=>{
 await emulateGecko(page);
 await page.addInitScript(()=>{
  const get=HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext=function(kind:string,...args:unknown[]){return kind==='webgl'?null:(get as Function).apply(this,[kind,...args]);} as typeof get;
 });
 await page.goto('/?view=page');await page.evaluate(()=>document.fonts.ready);
 await expect(page.locator('.gallery-type-stage')).toHaveAttribute('data-type-renderer','dom');
 await expect(page.locator('.gallery-type-canvas')).toHaveCount(0);
 await expect.poll(()=>page.evaluate(()=>document.getAnimations().filter(a=>a.id.startsWith('yic-scroll-type')).length)).toBe(45);
});
