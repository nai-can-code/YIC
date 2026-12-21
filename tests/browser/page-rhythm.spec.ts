import {test,expect,type Page} from '@playwright/test';
import {PAGE_RHYTHM,rhythmProgress,explorationGain} from '../../src/landing/page-rhythm';

test.use({video:process.env.YIC_RECORD_SCROLL?{mode:'on',size:{width:960,height:600}}:'off'});
const painted=(page:Page)=>page.evaluate(()=>new Promise<void>(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))));
async function ready(page:Page){
 await page.goto('/?view=page');await page.locator('[data-poster-ready="true"]').waitFor();await page.evaluate(()=>document.fonts.ready);await painted(page);
}

test('type row travel keeps its pace while the composition turns',async({page})=>{
 for(const [width,height] of [[1440,900],[768,1024]]){
  await page.setViewportSize({width,height});await ready(page);
  const top=await page.locator('.gallery-type-track').evaluate(e=>e.getBoundingClientRect().top+scrollY),header=width<=700?72:84;
  const travel=await page.locator('.poster-study').evaluate(e=>parseFloat((e as HTMLElement).style.getPropertyValue('--type-scroll-travel'))),span=PAGE_RHYTHM.typeSweepEnd-PAGE_RHYTHM.typeSweepStart;
  const read=()=>page.evaluate(()=>{
   const tile=document.querySelector<HTMLElement>('.gallery-type-row span')!,row=tile.parentElement!,field=row.parentElement!;
   const matrix=new DOMMatrix(getComputedStyle(tile).transform),f=field.getBoundingClientRect(),w=row.getBoundingClientRect().width;
   const x=(f.width-w)*.5,y=row.getBoundingClientRect().top-f.top;
   const localX=(matrix.a*(matrix.e+x)+matrix.b*(matrix.f+y))/(matrix.a*matrix.a+matrix.b*matrix.b);
   return {y:scrollY,x:(localX-x+f.width*.5)*1.77};
  });
  for(const q of [.2,.45,.72]){
   await page.evaluate(y=>scrollTo({top:y,behavior:'instant'}),top-header+travel*(PAGE_RHYTHM.typeSweepStart+span*q));await painted(page);
   const a=await read();await page.evaluate(()=>scrollBy({top:60,behavior:'instant'}));await painted(page);const b=await read();
   const qa=((a.y-top+header)/travel-PAGE_RHYTHM.typeSweepStart)/span;
   const qb=((b.y-top+header)/travel-PAGE_RHYTHM.typeSweepStart)/span;
   const expected=travel*span*explorationGain(width,height)*(rhythmProgress(qb)-rhythmProgress(qa))/(b.y-a.y);
   expect(Math.abs(-(b.x-a.x)/(b.y-a.y)-expected)).toBeLessThan(.02);
  }
 }
});

for(const [width,height] of [[1440,900],[390,844]])test(`whole-page slow, fast and reverse scrolling remains continuous at ${width}px`,async({page})=>{
 test.setTimeout(120000);await page.setViewportSize({width,height});await ready(page);await page.mouse.move(width*.5,height*.5);
 const initial=await page.evaluate(()=>({height:document.documentElement.scrollHeight,days:Array.from(document.querySelectorAll<HTMLElement>('.poster-day-scene')).map(e=>e.offsetHeight)}));
 const stops=await page.evaluate(({height,wheelTravel,heroTravel,typeTravel})=>{
  const at=(s:string)=>document.querySelector(s)!.getBoundingClientRect().top+scrollY;
  const header=innerWidth<=700?72:84,entry=at('.gallery-type-track');
  typeTravel=parseFloat((document.querySelector('.poster-study') as HTMLElement).style.getPropertyValue('--type-scroll-travel'));
  return [
   {name:'question',y:0},
   {name:'possibilities',y:height*(heroTravel+wheelTravel*.35)},
   {name:'wheel-to-days',y:height*(heroTravel+wheelTravel)},
   ...Array.from(document.querySelectorAll<HTMLElement>('.poster-day-scene')).map((e,i)=>({name:`day-${i+1}`,y:e.getBoundingClientRect().top+scrollY-header})),
   {name:'type-turn',y:entry-header+typeTravel*.16},
   {name:'type-sweep',y:entry-header+typeTravel*.5},
   {name:'type-to-work',y:entry-header+typeTravel*.82},
   {name:'projects',y:at('#poster-gallery')-header},
   {name:'closing',y:document.documentElement.scrollHeight-innerHeight},
  ].sort((a,b)=>a.y-b.y);
 },{height,wheelTravel:PAGE_RHYTHM.wheelTravel,heroTravel:PAGE_RHYTHM.heroTravel,typeTravel:PAGE_RHYTHM.typeTravel});
 const pending=[...stops];
 for(let i=0;i<100;i++){
  const y=await page.evaluate(()=>scrollY);
  while(pending.length&&y>=pending[0].y-70){const stop=pending.shift()!;await page.screenshot({path:`test-results/rhythm-${width}-${stop.name}.png`});}
  const remaining=initial.height-height-y;if(remaining<2)break;
  await page.mouse.wheel(0,180);await expect.poll(()=>page.evaluate(()=>scrollY)).toBeGreaterThan(y+Math.min(60,remaining-1));await painted(page);
 }
 expect(pending.length).toBe(0);
 expect(await page.evaluate(()=>document.documentElement.scrollHeight)).toBe(initial.height);
 // Strong gestures follow the native path without interception.
 for(const direction of [-1,1])for(let i=0;i<40;i++){
  const y=await page.evaluate(()=>scrollY),remaining=direction<0?y:initial.height-height-y;if(remaining<2)break;
  await page.mouse.wheel(0,direction*650);
  if(direction<0)await expect.poll(()=>page.evaluate(()=>scrollY)).toBeLessThan(y-Math.min(60,remaining-1));
  else await expect.poll(()=>page.evaluate(()=>scrollY)).toBeGreaterThan(y+Math.min(60,remaining-1));
  await painted(page);
 }
 expect(await page.evaluate(()=>document.documentElement.scrollHeight)).toBe(initial.height);
 expect(await page.locator('.poster-day-scene').evaluateAll(es=>es.map(e=>(e as HTMLElement).offsetHeight))).toEqual(initial.days);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth)).toBe(false);
 await expect(page.locator('.poster-footer')).toBeInViewport();
});

test('portrait proportions, event context and footer access stay usable',async({page})=>{
 for(const [width,height] of [[820,1180],[390,844],[320,640]]){
  await page.setViewportSize({width,height});await ready(page);
  const layout=await page.evaluate(()=>{
   const box=(s:string)=>document.querySelector(s)!.getBoundingClientRect().toJSON();
   return {hero:box('.poster-hero'),question:box('.poster-question-scene'),together:box('.poster-together'),budget:parseFloat((document.querySelector('.poster-study') as HTMLElement).style.getPropertyValue('--type-scroll-travel')),days:Array.from(document.querySelectorAll<HTMLElement>('.poster-day-scene')).reduce((n,e)=>n+e.offsetHeight,0)};
  });
  await page.screenshot({path:`test-results/polished-hero-${width}.png`});
  expect(layout.budget).toBeLessThanOrEqual(Math.max(height*1.1,layout.days*1.05)+1);
  expect(layout.together.right).toBeLessThanOrEqual(width);
  expect(Math.abs((layout.question.top+layout.question.bottom)/2-(layout.hero.top+layout.hero.bottom)/2)).toBeLessThan(2);
  if(width<=700){
   const lines=await page.locator('.poster-setup').evaluateAll(es=>es.map(e=>e.getBoundingClientRect().height/parseFloat(getComputedStyle(e).lineHeight)));
   for(const linesInSpan of lines)expect(linesInSpan).toBeLessThan(1.1);
  }
  await page.evaluate(()=>scrollTo(0,document.documentElement.scrollHeight));await painted(page);
  for(const link of await page.locator('.poster-footer-utilities a,.poster-footer-utilities button').all())expect((await link.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await page.screenshot({path:`test-results/polished-ending-${width}.png`});
  await page.locator('#poster-info summary').click();
  await expect(page.getByText('For Ismaili high school students.',{exact:false})).toBeVisible();
  await expect(page.locator('#poster-info').getByText('San Jose, California',{exact:false})).toBeVisible();
  await expect(page.locator('#poster-info')).toHaveAttribute('open','');
 }
 await page.goto('/?view=page#poster-info');await painted(page);
 await expect(page.locator('#poster-info')).toHaveAttribute('open','');
 await expect(page.locator('#poster-info time')).toHaveText('December 20–23, 2026');
 await expect(page.locator('.poster-study')).toHaveAttribute('data-intro','complete');
 await page.setViewportSize({width:1440,height:900});await ready(page);
 await page.getByRole('link',{name:'About YIC',exact:true}).click();
 await expect(page.locator('#poster-info')).toHaveAttribute('open','');
 await expect(page.locator('#poster-info time')).toBeInViewport();
});


for(const [width,height] of [[1440,900]])test(`a normal scroll gesture lands inside the type turn at ${width}px`,async({page})=>{
 await page.setViewportSize({width,height});await ready(page);
 const start=await page.locator('.gallery-type-track').evaluate(e=>e.getBoundingClientRect().top+scrollY-(innerWidth<=700?72:84));
 await page.evaluate(y=>scrollTo({top:y,behavior:'instant'}),start);await painted(page);
 await page.mouse.move(width*.5,height*.5);await page.mouse.wheel(0,650);
 await expect.poll(()=>page.evaluate(()=>scrollY)).toBeGreaterThan(start+Math.min(600,await page.locator('.poster-study').evaluate(e=>parseFloat((e as HTMLElement).style.getPropertyValue('--type-scroll-travel')))*.42-5));await painted(page);
 const angle=await page.locator('.gallery-type-row span').first().evaluate(e=>{const m=new DOMMatrix(getComputedStyle(e).transform);return Math.atan2(m.b,m.a)*180/Math.PI;});
 expect(angle).toBeLessThan(-3);expect(angle).toBeGreaterThan(-85);
 await expect(page.locator('.gallery-type-stage')).toHaveCSS('visibility','visible');
 await page.screenshot({path:`test-results/type-normal-gesture-${width}.png`});
 await page.mouse.wheel(0,-650);await expect.poll(()=>page.evaluate(()=>scrollY)).toBeLessThan(start+20);
});


test('the lettering starts turning while it is still entering the viewport',async({page})=>{
 for(const [width,height] of [[1440,900],[820,1180]]){
  await page.setViewportSize({width,height});await ready(page);
  const top=await page.locator('.gallery-type-track').evaluate(e=>e.getBoundingClientRect().top+scrollY);
  const header=width<=700?72:84;
  const arrival=top-height*.5;
  const angle=()=>page.locator('.gallery-type-row span').first().evaluate(e=>{const m=new DOMMatrix(getComputedStyle(e).transform);return Math.atan2(m.b,m.a)*180/Math.PI;});
  await page.evaluate(y=>scrollTo({top:y,behavior:'instant'}),arrival);await painted(page);
  const entering=await angle();expect(entering).toBeGreaterThan(-89);expect(entering).toBeLessThan(-45);
  await page.screenshot({path:`test-results/type-earlier-arrival-${width}.png`});
  await page.evaluate(y=>scrollTo({top:y,behavior:'instant'}),top-header);await painted(page);
  expect(await angle()).toBeGreaterThan(entering+10);
  await page.evaluate(y=>scrollTo({top:y,behavior:'instant'}),arrival);await painted(page);
  expect(await angle()).toBeCloseTo(entering,0);
 }
});



test('the default homepage plays the original bulb entrance',async({page})=>{
 await page.setViewportSize({width:1440,height:900});await page.goto('/');
 await page.locator('[data-poster-ready="true"]').waitFor();
 await expect(page.locator('.poster-study')).toHaveAttribute('data-intro','playing');
 await expect(page.locator('.drawn-bulb')).toHaveCount(1);
 await expect(page.locator('.poster-study')).toHaveAttribute('data-intro','complete',{timeout:20000});
 await expect(page.locator('.poster-entrance-cover')).toHaveCSS('visibility','hidden');
 await expect(page.getByRole('heading',{level:1})).toBeVisible();
 await expect(page.locator('.poster-question-context')).toContainText('December 20–23, 2026');
 await expect(page.locator('.poster-nav').getByRole('link',{name:'Projects',exact:true})).toBeVisible();
 expect(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth)).toBe(false);
});
