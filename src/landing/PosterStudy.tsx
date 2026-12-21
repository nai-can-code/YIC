import {createTypeCanvas,type TypeCanvas} from './type-canvas';
import {measureTypeTiles,drawTypeTiles,type TypeTile} from './type-tiles';
import {createNativeScrollMotion,supportsNativeScrollMotion,type NativeScrollMotion} from './native-scroll-motion';
import assembledMarkUrl from '../assets/yic-assembled.svg';
import {originalLandingRestoration} from './reload';
import {PAGE_RHYTHM,galleryTravelBudget} from './page-rhythm';
import { useEffect, useRef, type CSSProperties } from 'react';
import LayeredWordmark from './LayeredWordmark';
import Bulb, { morphBulb } from './Bulb';
import {galleryKineticFrame,GALLERY_TYPE_ROWS} from './gallery-kinetic';
import { IntroPlayback, INTRO_DURATION, posterIdentityKeyframes, POSTER_IDENTITY, posterIdentityTransform, posterFilamentOrigin, revealGeometry, revealContrast, surfaceMotion } from './scroll';
import './styles.css';
import './poster.css';
import './possibility-study.css';
import './integrated-opening.css';
import './composition.css';
import PossibilityContent from './PossibilityContent';
import { wheelDayFrame, heroWheelFrame, measurePossibilityLabels, drawPossibilityLabels } from './possibility-wheel';

const days = [
  { date:'DEC 20',day:'01',title:['Arrive','& connect'],text:'Meet the people you’ll spend the next four days creating with. Find your team and discover what you can accomplish together.' },
  { date:'DEC 21',day:'02',title:['Discover'],text:'Find a problem worth solving. Challenge assumptions, explore new perspectives and imagine what could be different.' },
  { date:'DEC 22',day:'03',title:['Build'],text:'Bring your idea to life. Experiment with AI, build a prototype and refine it alongside experienced mentors.' },
  { date:'DEC 23',day:'04',title:['Pitch'],text:'Take the stage. Show industry and community leaders what you’ve created in just four days.' },
];
type Project={id:string;title:string;description:string;image:string;alt:string;prototypeUrl?:string;presentationUrl?:string};
const projects:Project[]=[
  {id:'floodguard',title:'FloodGuard AI',description:'A prototype exploring early flood warnings for mountain communities.',image:'floodguard.jpg',alt:'FloodGuard AI prototype showing its flood risk map and rainfall, elevation and glacial-activity indicators.',prototypeUrl:'https://akdnxipn2026.lovable.app/'},
  {id:'geoguardian',title:'GeoGuardian',description:'A field-monitoring prototype exploring land stability and farming support.',image:'geoguardian.jpg',alt:'GeoGuardian prototype dashboard with field movement, weather and rainfall panels.',prototypeUrl:'https://geoguardian.lovable.app/',presentationUrl:'https://drive.google.com/file/d/1BKdndroCbkrvXTas_XrAOjVRMaZZ4Opr/view'},
  {id:'anchor',title:'Anchor',description:'A concept for coordinating emergency communication without internet or cellular service.',image:'anchor-focused.jpg',alt:'Anchor presentation cover introducing its emergency response concept.',presentationUrl:'https://docs.google.com/presentation/d/1bvOnZfShdCHGBj0cxY-kTcf91SESPKQ2bRYmFuslzTU/edit'},
  {id:'treebuddy',title:'TreeBuddy',description:'A plant-care game that helps children learn through daily care and small lessons.',image:'treebuddy.jpg',alt:'TreeBuddy prototype showing Sunny the plant companion, growth progress and care controls.',prototypeUrl:'https://sprout-care-crew.lovable.app/',presentationUrl:'https://gamma.app/docs/TreeBuddy--ckd1swie614dz1w?mode=doc'},
];
const Arrow = () => <span aria-hidden="true">↗</span>;

const rhythmStyle={'--type-scroll-travel':`${PAGE_RHYTHM.typeTravel*100}svh`} as CSSProperties;

export default function PosterStudy({ pageView = false }: { pageView?: boolean }) {
  const root=useRef<HTMLDivElement>(null), hero=useRef<HTMLElement>(null);
  const home=useRef<HTMLAnchorElement>(null), moving=useRef<HTMLDivElement>(null), cover=useRef<SVGSVGElement>(null), headline=useRef<HTMLDivElement>(null);
  const posterReplay=useRef<()=>void>(()=>{});
  useEffect(()=>{
    const element=root.current!, stage=hero.current!, slot=home.current!, identity=moving.current!, veil=cover.current!;
    const assembledMark=identity.querySelector<HTMLImageElement>('.poster-assembled-mark')!;
    let assembledReady=false;
    const bulb=identity.querySelector<SVGSVGElement>('.drawn-bulb')!, aperture=veil.querySelector<SVGCircleElement>('circle')!;
    const media=matchMedia('(prefers-reduced-motion: reduce)'),finePointer=matchMedia('(hover: hover) and (pointer: fine)');
    const nav=element.querySelector<HTMLElement>('.poster-nav')!;
    const publicNav=element.querySelector<HTMLElement>('.poster-nav-public')!;
    const about=element.querySelector<HTMLElement>('#poster-about')!,dayGrid=element.querySelector<HTMLElement>('#poster-days')!;
    const scenes=Array.from(dayGrid.querySelectorAll<HTMLElement>('.poster-day-scene'));
    for(const scene of scenes){scene.style.removeProperty('visibility');scene.style.removeProperty('pointer-events');scene.querySelector<HTMLElement>('.poster-day-surface')!.style.removeProperty('visibility');}
    const openingStage=element.querySelector<HTMLElement>('.poster-opening-stage')!,heroPane=element.querySelector<HTMLElement>('.poster-hero')!,wheelPane=element.querySelector<HTMLElement>('.poster-wheel')!;
    const firstDaySurface=scenes[0].querySelector<HTMLElement>('.poster-day-surface')!,wheelHeading=wheelPane.querySelector<HTMLElement>('.possibility-heading')!;
    const wheelLabels=Array.from(wheelPane.querySelectorAll<HTMLElement>('.possibility-theme'));
    const closing=element.querySelector<HTMLElement>('.poster-footer')!;
    const eventDetails=element.querySelector<HTMLDetailsElement>('#poster-info')!;
    if(location.hash==='#poster-info')eventDetails.open=true;
    const gallery=element.querySelector<HTMLElement>('#poster-gallery')!,galleryArrival=gallery.querySelector<HTMLElement>('.gallery-arrival-surface')!;
    const typeTrack=element.querySelector<HTMLElement>('.gallery-type-track')!,typeStage=typeTrack.querySelector<HTMLElement>('.gallery-type-stage')!,typeField=typeStage.querySelector<HTMLElement>('.gallery-type-field')!;
    const typeRows=Array.from(typeField.querySelectorAll<HTMLElement>('.gallery-type-row'));
    const daySurfaces=scenes.map(scene=>scene.querySelector<HTMLElement>('.poster-day-surface')!);
    const panes=Array.from(element.querySelectorAll<HTMLElement>('[data-motion-surface]:not([data-motion-surface="hero"])'));
    let bounds={about:0,days:0,opening:0,gallery:0,type:0},sceneHeight=1,typeTravel=-1,pointer={x:0,y:0};
    let viewport={width:1,height:1},destination={left:0,top:0,width:82,height:44};
    const reload=(performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming|undefined)?.type==='reload'&&!pageView;
    const oldRestoration=originalLandingRestoration??history.scrollRestoration;
    if(reload){history.scrollRestoration='manual';if(location.hash)history.replaceState(history.state,'',location.pathname+location.search);scrollTo({top:0,behavior:'instant'});}
    const hasDestination=!!location.hash&&!['#poster-top','#top'].includes(location.hash);
    let baseline=reload?0:scrollY,intro=new IntroPlayback(performance.now(),pageView||(!reload&&scrollY>8)||hasDestination||media.matches);
    let userNavigation=false;
    let frame=0,disposed=false,dirty=true,introSettled=false,openingWasActive=true,typeWasActive=true;
    let identityTravel:Animation|null=null;
    let typeTiles:TypeTile[]=[],typeCanvas:TypeCanvas|null=null,canvasFailed=false,fontsReady=false;
    const useTypeCanvas=CSS.supports('-moz-appearance','none');
    let nativeMotion:NativeScrollMotion|null=null,nativeJob:number|null=null,nativeDirty=true,nativeFailed=false,nativeGeometry='';
    const nativeSupported=supportsNativeScrollMotion();
    const stopNative=()=>{
      nativeMotion?.cancel();nativeMotion=null;
      if(nativeJob!==null){if(typeof cancelIdleCallback==='function')cancelIdleCallback(nativeJob);else clearTimeout(nativeJob);nativeJob=null;}
      element.dataset.scrollDriver='javascript';
    };
    const requestNative=()=>{
      if(viewport.width<=700||!nativeSupported||nativeFailed||!nativeDirty||nativeJob!==null)return;
      const build=()=>{
        nativeJob=null;
        if(disposed||viewport.width<=700||media.matches||anchorPane||intro.sample(performance.now()).running)return;
        nativeMotion=createNativeScrollMotion({width:viewport.width,height:viewport.height,sceneHeight,typeTravel,scrollRange:document.documentElement.scrollHeight-viewport.height,bounds,labels:wheelLabels,tiles:typeCanvas?[]:typeTiles});
        nativeDirty=false;nativeFailed=!nativeMotion;
        element.dataset.scrollDriver=nativeMotion?'native':'javascript';schedule();
      };
      nativeJob=typeof requestIdleCallback==='function'?requestIdleCallback(build,{timeout:500}):setTimeout(build,0);
    };
    if(document.hidden)intro.pause(performance.now());
    const paneFor=(node:Element|null):HTMLElement|null=>node?.closest('#poster-info')?closing:node?.closest('#poster-gallery')?gallery:node?.id==='poster-about'?wheelPane:node?.closest<HTMLElement>('[data-motion-surface]')||node?.closest('.poster-frame')?.querySelector<HTMLElement>('[data-motion-surface]')||null;
    const hashPane=()=>{try{return paneFor(document.getElementById(decodeURIComponent(location.hash.slice(1))));}catch{return null;}};
    let anchorPane=hasDestination?hashPane():null,settleGalleryAnchor=location.hash==='#poster-gallery',settleTypeAnchor=location.hash==='#poster-gallery-entry';

    let focusedPane:HTMLElement|null=null,frozenMotion:ReturnType<typeof surfaceMotion>|null=null;
    const lastMotion=new Map<HTMLElement,ReturnType<typeof surfaceMotion>>();
    const setStyle=(node:HTMLElement,name:string,value:string)=>{if(node.style.getPropertyValue(name)!==value)node.style.setProperty(name,value);};
    const setSvgAttribute=(node:Element,name:string,value:string)=>{if(node.getAttribute(name)!==value)node.setAttribute(name,value);};
    const docTop=(node:HTMLElement)=>node.getBoundingClientRect().top+scrollY;
    const draw=(now=performance.now())=>{
      frame=0;if(disposed)return;
      const measured=dirty;
      let scroll=scrollY;
      if(anchorPane&&nativeMotion){stopNative();nativeDirty=true;}
      if(dirty){
        viewport={width:document.documentElement.clientWidth,height:innerHeight};
        const rect=slot.getBoundingClientRect();destination={left:rect.left,top:rect.top,width:rect.width,height:rect.height};
        sceneHeight=openingStage.offsetHeight;
        const budget=viewport.width<=700?0:galleryTravelBudget(viewport.height,scenes.reduce((total,scene)=>total+scene.offsetHeight,0),media.matches);
        if(Math.abs(budget-typeTravel)>.5){typeTravel=budget;element.style.setProperty('--type-scroll-travel',`${typeTravel}px`);}
        bounds={about:docTop(about),days:docTop(dayGrid),gallery:docTop(gallery),type:docTop(typeTrack),opening:docTop(stage)-(viewport.width<=700?72:84)};
        if(anchorPane===gallery)settleGalleryAnchor=true;
        if(anchorPane&&location.hash==='#poster-gallery-entry')settleTypeAnchor=true;
        if(viewport.width>700)measurePossibilityLabels(wheelLabels,viewport.width,sceneHeight);
        typeTiles=viewport.width<=700?[]:measureTypeTiles(typeField,typeRows);
        for(const scene of scenes)scene.dataset.stackFit=String(scene.offsetHeight<=viewport.height-(viewport.width<=700?72:84));
        // Image loads can update intro measurements without changing scroll geometry.
        // Keep running timelines intact unless their coordinate system actually changed.
        const geometry=JSON.stringify([viewport.width,viewport.height,sceneHeight,typeTravel,bounds.opening,bounds.days,bounds.type,document.documentElement.scrollHeight,media.matches,fontsReady,devicePixelRatio,...typeTiles.flatMap(t=>[t.x,t.y,t.rowWidth,t.fieldWidth,t.fieldHeight])]);
        if(geometry!==nativeGeometry){
          stopNative();nativeDirty=true;nativeGeometry=geometry;
          if(viewport.width>700&&useTypeCanvas&&fontsReady&&!media.matches&&viewport.height>600&&!canvasFailed){
            if(!typeCanvas)typeCanvas=createTypeCanvas(typeStage,()=>{typeCanvas?.destroy();typeCanvas=null;canvasFailed=true;typeStage.dataset.typeRenderer='dom';nativeGeometry='';measure();});
            try{typeCanvas?.measure(typeTiles,viewport.width,typeStage.clientHeight);}catch{typeCanvas?.destroy();typeCanvas=null;canvasFailed=true;}
          }else{typeCanvas?.destroy();typeCanvas=null;}
          typeStage.dataset.typeRenderer=typeCanvas?'webgl':'dom';
        }
        dirty=false;
        scroll=scrollY;
      }
      if(settleGalleryAnchor){settleGalleryAnchor=false;scroll=Math.ceil(bounds.gallery-(viewport.width<=700?72:84));scrollTo({top:scroll,behavior:'instant'});}
      if(settleTypeAnchor){settleTypeAnchor=false;scroll=Math.ceil(bounds.type-(viewport.width<=700?72:84));scrollTo({top:scroll,behavior:'instant'});}
      if(reload&&!introSettled&&!intro.dismissing&&!userNavigation&&scroll>2){baseline=0;scroll=0;scrollTo({top:0,behavior:'instant'});}
      const state=intro.sample(now,media.matches);
      const assembled=assembledReady&&state.assembly===1&&state.morph===1;
      if(identity.dataset.assembled!==String(assembled))identity.dataset.assembled=String(assembled);
      if(!introSettled||state.running||measured){
        const transform=posterIdentityTransform(viewport,destination,state);
        if(state.running&&!intro.dismissing&&!media.matches&&typeof identity.animate==='function'){
          if(!identityTravel||measured){
            identityTravel?.cancel();
            identityTravel=identity.animate(posterIdentityKeyframes(viewport,destination),{duration:INTRO_DURATION,easing:'linear',fill:'both'});
            identityTravel.id='yic-intro-travel';
            identityTravel.currentTime=intro.elapsed(now);
            if(intro.paused)identityTravel.pause();
          }
        }else{
          // Set the exact visible/settled frame before handing off from the compositor.
          identity.style.transform=`translate3d(${transform.x}px,${transform.y}px,0) scale(${transform.scale})`;
          identityTravel?.cancel();identityTravel=null;
        }
        identity.style.setProperty('--poster-bulb-scale',String(transform.bulbScale));morphBulb(bulb,state.morph);
        // Keep animated custom properties within the small subtree that consumes them.
        for(const [property,value] of Object.entries({body:state.body,'outline-trace':state.outline,filament:state.filament,point:state.point,light:state.illumination,assembly:state.assembly}))identity.style.setProperty(`--${property}`,String(value));
        nav.style.setProperty('--dock',String(state.dock));
        heroPane.style.setProperty('--headline',String(state.dock));
        identity.style.willChange=state.running?'transform':'auto';
        const origin=posterFilamentOrigin(transform),hole=revealGeometry(viewport.width,viewport.height,origin.x,origin.y,state.reveal);
        if(state.reveal<1&&!media.matches){
          setSvgAttribute(veil,'viewBox',`0 0 ${viewport.width} ${viewport.height}`);setSvgAttribute(aperture,'cx',String(hole.x));setSvgAttribute(aperture,'cy',String(hole.y));setSvgAttribute(aperture,'r',String(hole.radius));
        }
        veil.style.visibility=state.reveal>=1||media.matches?'hidden':'visible';
        nav.style.setProperty('--poster-home-light',String(media.matches?1:revealContrast(destination.left,destination.top+destination.height/2,hole)));
        nav.style.setProperty('--poster-hub-light',String(media.matches?1:revealContrast(viewport.width-65,destination.top+destination.height/2,hole)));
        element.dataset.posterReady='true';element.dataset.intro=state.running?'playing':'complete';
        if(headline.current)headline.current.inert=state.dock<.05;publicNav.inert=state.dock<.05;
        introSettled=!state.running;
      }
      for(const pane of panes){
        let motion=surfaceMotion(1,0,viewport.height,media.matches||pane===anchorPane);
        if(pane===focusedPane&&frozenMotion&&!media.matches)motion=frozenMotion;
        setStyle(pane,'transform',`translate3d(0,${motion.y}px,0) scale(${motion.scale})`);
        setStyle(pane,'border-radius',`${motion.radius}px`);lastMotion.set(pane,motion);
      }
      // Phones use normal document flow for both sections.
      if(viewport.width>700){
        // Exit once to settle a scene, then leave it asleep until it is near the viewport.
        const openingActive=scroll<bounds.days+sceneHeight;
        if(openingStage.dataset.motionActive!==String(openingActive))openingStage.dataset.motionActive=String(openingActive);
        if(openingActive||openingWasActive||measured){
          const distance=anchorPane===wheelPane?Math.max(scroll-bounds.opening,viewport.height*.85):scroll-bounds.opening;
          const opening=heroWheelFrame(distance,viewport.height,sceneHeight,media.matches,viewport.width<=700,viewport.width,true);
          setStyle(heroPane,'transform',`translate3d(${opening.heroX}px,${opening.heroY}px,0) rotate(${opening.heroRotation}deg) scale(${opening.heroScale})`);
          const departure=wheelDayFrame(bounds.days-scroll,viewport.height,viewport.width<=700?72:84,opening.wheelProgress,media.matches,anchorPane?.dataset.motionSurface==='days');
          setStyle(wheelPane,'transform',`translate3d(${opening.wheelX}px,${opening.wheelY+departure.lift}px,0) rotate(${opening.wheelRotation}deg)`);
          setStyle(wheelHeading,'translate',`0 ${departure.headingOffset}px`);
          const curveHeight=Math.min(90,viewport.height*.12);
          setStyle(firstDaySurface,'--day-curve-height',`${curveHeight}px`);
          setStyle(firstDaySurface,'--day-curve-scale',String(departure.curve/Math.max(1,curveHeight)));
          setStyle(wheelPane,'clip-path',media.matches||opening.handoff>=1?'none':`circle(${opening.revealRadius}px at ${opening.revealX}px ${opening.revealY}px)`);
          setStyle(heroPane,'visibility',opening.handoff>=1&&!media.matches?'hidden':'visible');
          if(!nativeMotion)drawPossibilityLabels(wheelLabels,opening.wheelProgress,viewport.width,sceneHeight,media.matches,opening.wheelLead+departure.carry,true);
        }
        openingWasActive=openingActive;
        const kinetic=galleryKineticFrame(bounds.type-scroll,viewport.width,viewport.height,media.matches,typeTravel);
        if(typeTrack.dataset.typeProgress!==String(kinetic.progress))typeTrack.dataset.typeProgress=String(kinetic.progress);
        const typeActive=!media.matches&&viewport.height>600&&scroll+viewport.height>=bounds.type&&kinetic.progress<1;
        if(typeStage.dataset.motionActive!==String(typeActive))typeStage.dataset.motionActive=String(typeActive);
        if(typeActive||typeWasActive||measured){
          setStyle(typeStage,'visibility',kinetic.hidden||!typeActive?'hidden':'visible');
          setStyle(typeStage,'clip-path','none');
          const stageLift=Math.max(-(viewport.height-(viewport.width<=700?72:84)),Math.min(0,bounds.gallery-scroll-viewport.height));
          setStyle(typeStage,'transform',`translate3d(0,${stageLift}px,0)`);
          if(typeCanvas)typeCanvas.draw(kinetic);else if(!nativeMotion)drawTypeTiles(typeTiles,kinetic);
        }
        typeWasActive=typeActive;
      }
      setStyle(galleryArrival,'transform','none');
      setStyle(element,'--pointer-x',`${media.matches?0:pointer.x}px`);setStyle(element,'--pointer-y',`${media.matches?0:pointer.y}px`);
      if(!state.running&&!anchorPane&&!media.matches)requestNative();
      if(state.running&&!intro.paused)schedule();
    };
    const schedule=()=>{if(!frame&&!disposed)frame=requestAnimationFrame(draw);};
    const measure=()=>{dirty=true;schedule();};
    const dismiss=()=>{intro.dismiss(performance.now());schedule();};
    const physicalInput=()=>{userNavigation=true;anchorPane=null;dismiss();};
    const pointerInput=()=>{userNavigation=true;};
    const scrolled=()=>{
      if(Math.abs(scrollY-baseline)>2){
        if(reload&&!introSettled&&!intro.dismissing&&!userNavigation){
          // A browser's delayed restoration is not a new scroll gesture.
          baseline=0;scrollTo({top:0,behavior:'instant'});
        }else intro.dismiss(performance.now());
      }
      schedule();
    };
    const key=(event:KeyboardEvent)=>{if(['Escape','Tab','Enter',' ','ArrowDown','ArrowUp','PageDown','PageUp','Home','End'].includes(event.key)){if(event.key!=='Tab'&&event.key!=='Enter')anchorPane=null;dismiss();}};
    const anchor=()=>{if(location.hash==='#poster-info')eventDetails.open=true;settleGalleryAnchor=location.hash==='#poster-gallery';settleTypeAnchor=location.hash==='#poster-gallery-entry';anchorPane=hashPane();if(focusedPane===anchorPane)frozenMotion=surfaceMotion(1,0,viewport.height,true);dismiss();measure();};
    const linkClick=(event:MouseEvent)=>{const link=(event.target as Element).closest<HTMLAnchorElement>('a[href^="#"]');if(link){if(link.hash==='#poster-info'){eventDetails.open=true;dirty=true;}try{anchorPane=paneFor(document.getElementById(decodeURIComponent(link.hash.slice(1))));}catch{anchorPane=null;}if(link.hash==='#poster-gallery')settleGalleryAnchor=true;if(link.hash==='#poster-gallery-entry')settleTypeAnchor=true;dismiss();schedule();}};
    const focusIn=()=>{const active=document.activeElement;if(active&&gallery.contains(active)&&bounds.gallery-scrollY>(viewport.width<=700?72:84)+1)scrollTo({top:bounds.gallery-(viewport.width<=700?72:84),behavior:'instant'});const next=active?.matches('a,button,summary,input,select,textarea,[contenteditable=true]')?paneFor(active):null;if(next!==focusedPane){focusedPane=next;frozenMotion=next?(next===anchorPane?surfaceMotion(1,0,viewport.height,true):lastMotion.get(next)||null):null;}schedule();};
    const focusOut=()=>{queueMicrotask(()=>{if(!disposed)focusIn();});};
    const restorePage=(event:PageTransitionEvent)=>{if(event.persisted)anchor();};
    const visible=(event:Event)=>{
      const now=performance.now();
      if(document.hidden||event.type==='blur'){
        intro.pause(now);identityTravel?.pause();
        cancelAnimationFrame(frame);frame=0;
      }else{
        intro.resume(now);identityTravel?.play();measure();
      }
    };
    const pointerMove=(event:PointerEvent)=>{if(!finePointer.matches||media.matches)return;const rect=stage.getBoundingClientRect();pointer={x:(Math.min(1,Math.max(0,event.clientX/viewport.width))-.5)*8,y:(Math.min(1,Math.max(0,(event.clientY-rect.top)/rect.height))-.5)*8};schedule();};
    const pointerLeave=()=>{pointer={x:0,y:0};schedule();};
    const resize=new ResizeObserver(measure);for(const node of [stage,openingStage,slot,about,dayGrid,gallery,typeTrack,closing,...scenes])resize.observe(node);
    addEventListener('pointerdown',pointerInput,{passive:true});addEventListener('scroll',scrolled,{passive:true});addEventListener('wheel',physicalInput,{passive:true});addEventListener('touchstart',physicalInput,{passive:true});
    element.addEventListener('toggle',measure,true);element.addEventListener('load',measure,true);element.addEventListener('click',linkClick);element.addEventListener('focusin',focusIn);element.addEventListener('focusout',focusOut);
    stage.addEventListener('pointermove',pointerMove);stage.addEventListener('pointerleave',pointerLeave);
    addEventListener('keydown',key);addEventListener('resize',measure);addEventListener('hashchange',anchor);addEventListener('pageshow',restorePage);document.addEventListener('visibilitychange',visible);addEventListener('blur',visible);addEventListener('focus',visible);media.addEventListener('change',measure);
    void document.fonts.ready.then(()=>{if(!disposed){fontsReady=true;measure();}});
    posterReplay.current=()=>{
      stopNative();nativeDirty=true;identityTravel?.cancel();identityTravel=null;userNavigation=false;introSettled=false;intro=new IntroPlayback(performance.now());baseline=0;anchorPane=null;focusedPane=null;frozenMotion=null;
      if(location.hash)history.replaceState(history.state,'',location.pathname+location.search);
      scrollTo({top:0,behavior:'instant'});slot.focus({preventScroll:true});measure();
    };
    // Keep the exact assembled artwork in one image layer during the final shrink.
    // If loading fails, the original live SVG remains visible throughout.
    void assembledMark.decode().then(()=>{if(!disposed){assembledReady=true;schedule();}}).catch(()=>{});
    draw();
    return()=>{
      history.scrollRestoration=oldRestoration;
      disposed=true;typeCanvas?.destroy();stopNative();identityTravel?.cancel();cancelAnimationFrame(frame);resize.disconnect();posterReplay.current=()=>{};
      for(const scene of scenes)scene.style.removeProperty('visibility');
      galleryArrival.style.removeProperty('transform');typeStage.style.removeProperty('visibility');typeStage.style.removeProperty('clip-path');typeStage.style.removeProperty('transform');typeField.style.removeProperty('transform');
      for(const tile of typeTiles){tile.node.style.removeProperty('transform');tile.node.style.removeProperty('opacity');}
      for(const surface of daySurfaces){surface.style.removeProperty('transform');}
      removeEventListener('pointerdown',pointerInput);removeEventListener('scroll',scrolled);removeEventListener('wheel',physicalInput);removeEventListener('touchstart',physicalInput);removeEventListener('keydown',key);
      element.removeEventListener('toggle',measure,true);element.removeEventListener('load',measure,true);element.removeEventListener('click',linkClick);element.removeEventListener('focusin',focusIn);element.removeEventListener('focusout',focusOut);
      stage.removeEventListener('pointermove',pointerMove);stage.removeEventListener('pointerleave',pointerLeave);
      removeEventListener('resize',measure);removeEventListener('hashchange',anchor);removeEventListener('pageshow',restorePage);document.removeEventListener('visibilitychange',visible);removeEventListener('blur',visible);removeEventListener('focus',visible);media.removeEventListener('change',measure);
    };
  },[pageView]);
  return <div className="experience poster-study" ref={root} style={rhythmStyle}>
    <a href="#poster-about" className="poster-skip">Skip to content</a>
    <header className="poster-nav"><a href="#poster-top" ref={home} aria-label="YIC home"><span className="sr-only">Youth Innovation Challenge</span></a><span className="poster-arrival-name">Youth Innovation Challenge</span><nav className="poster-nav-links" aria-label="Main navigation"><div className="poster-nav-public"><a className="poster-about-link" href="#poster-info">About YIC</a><a href="#poster-gallery">Projects</a></div><a className="poster-participant-link" href="/workspaces">My workspace <Arrow/></a></nav></header>
    <svg className="poster-entrance-cover" ref={cover} aria-hidden="true" preserveAspectRatio="none"><defs><mask id="poster-entrance-mask" maskUnits="userSpaceOnUse" x="0" y="0" width="100%" height="100%"><rect width="100%" height="100%" fill="white"/><circle cx="0" cy="0" r="0" fill="black"/></mask></defs><rect width="100%" height="100%" fill="#181818" mask="url(#poster-entrance-mask)"/></svg>
    <div className="poster-moving-identity" ref={moving} style={{width:POSTER_IDENTITY.width,height:POSTER_IDENTITY.height}} aria-hidden="true"><div className="poster-moving-drawing"><div className="poster-moving-letters"><LayeredWordmark showBulb={false}/></div><div className="poster-moving-bulb" style={{left:POSTER_IDENTITY.bulbLeft,top:POSTER_IDENTITY.bulbTop}}><Bulb/></div></div><img className="poster-assembled-mark" src={assembledMarkUrl} alt="" width="660" height="340" decoding="async"/></div>
    <main>
      <section className="poster-frame poster-opening" id="poster-top" ref={hero} aria-labelledby="poster-question"><div className="poster-wheel-anchor" id="poster-about" tabIndex={-1}/><div className="poster-opening-stage"><div className="poster-surface poster-hero" data-motion-surface="hero">
        <div className="poster-question-scene" ref={headline}>
        <h1 id="poster-question"><span className="poster-setup">What happens when</span>{' '}<span className="poster-setup">we bring our ideas</span>{' '}<span className="poster-together">together?</span></h1>
        </div>
        <p className="poster-question-context"><time dateTime="2026-12-20">December 20–23, 2026</time><br/>San Jose, California</p>
        <svg className="poster-edge" viewBox="0 0 300 180" aria-hidden="true"><path d="M0 78L270 0L300 106L30 180Z" fill="#e7a735"/><path d="M0 78L155 34L130 120L30 180Z" fill="#f2c66b"/><path d="M130 120L155 34L169 110Z" fill="#bd7c19"/></svg>
      </div><section className="poster-wheel" aria-labelledby="poster-about-heading"><PossibilityContent headingId="poster-about-heading"/></section></div></section>
      <section className="poster-frame poster-experience" id="poster-program" aria-label="Program and projects">
        <div className="poster-days-frame" id="poster-days"><div className="poster-surface poster-days-surface" data-motion-surface="days"><div className="poster-day-grid">{days.map(day=><section className={`poster-day-scene poster-day-scene-${day.day}`} key={day.day} aria-labelledby={`day-${day.day}-title`}><div className="poster-day-surface">{day.day==='01'&&<svg className="poster-day-crest" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><path d="M0 100Q50 -100 100 100Z"/></svg>}<span className="poster-day-graphic" aria-hidden="true">{day.day}</span><div className="poster-day"><time dateTime={`2026-12-${19+Number(day.day)}`}>DAY {Number(day.day)} / {day.date}</time><h2 id={`day-${day.day}-title`}>{day.title.map((line,index)=><span className={index?'poster-day-line-indent':undefined} key={line}>{index?' ':''}{line}</span>)}</h2><p>{day.text}</p></div></div></section>)}
      <div className="gallery-type-track" id="poster-gallery-entry" aria-hidden="true"><div className="mobile-type-stack">{[0,1,2,3,4].map(i=><span key={i}>MADE AT YIC.</span>)}</div><div className="gallery-type-stage"><div className="gallery-type-field">{Array.from({length:GALLERY_TYPE_ROWS},(_,i)=><div className="gallery-type-row" key={i}>{[0,1,2,3,4].map(copy=><span key={copy}>MADE AT YIC.</span>)}</div>)}</div></div></div>
      <section className="poster-frame gallery-grid-section" id="poster-gallery" aria-labelledby="poster-gallery-heading">
        <div className="gallery-arrival-surface"><header className="gallery-grid-heading"><h2 id="poster-gallery-heading">Made at YIC.</h2></header>
        <ul className="gallery-grid">{projects.map(project=><li className={`poster-project poster-project-${project.id} gallery-card`} id={`project-${project.id}`} key={project.id}>
          <a className="poster-project-primary" href={project.prototypeUrl||project.presentationUrl} target="_blank" rel="noopener noreferrer" aria-label={`${project.title} — open ${project.prototypeUrl?'prototype':'presentation'} (opens in a new tab)`}><div className="poster-project-preview"><div className="poster-project-art-image"><img src={`/projects/${project.image}`} alt={project.alt} width="1200" height="900" loading="lazy" decoding="async"/></div></div><h3>{project.title}</h3></a>
          {project.prototypeUrl&&project.presentationUrl&&<a className="poster-project-presentation" href={project.presentationUrl} target="_blank" rel="noopener noreferrer">Presentation<span className="sr-only"> (opens in a new tab)</span></a>}
        </li>)}</ul></div>
      </section>
        </div></div></div>
        <footer className="poster-footer" id="poster-closing"><div className="poster-footer-copy"><details className="poster-event-details" id="poster-info"><summary aria-label="See you in December. Event details"><span>See you in December.</span><span className="poster-info-toggle" aria-hidden="true">+</span></summary><div className="poster-event-info"><p><strong>Youth Innovation Challenge</strong><br/>For Ismaili high school students.</p><p><time dateTime="2026-12-20">December 20–23, 2026</time><br/>San Jose, California</p></div></details><div className="poster-footer-utilities"><a href="/workspaces">My workspace <Arrow/></a><button className="poster-replay" onClick={()=>posterReplay.current()}>Start again <Arrow/></button></div></div><div className="partner-marks" aria-label="Partner organizations"><span className="partner-mark partner-akysb"><img src="./partner-marks.png" alt="Aga Khan Youth and Sports Board USA" width="1728" height="2304" loading="lazy"/></span><span className="partner-mark partner-civic"><img src="./partner-marks.png" alt="Ismaili CIVIC" width="1728" height="2304" loading="lazy"/></span></div></footer>
      </section>
    </main>

  </div>;
}
