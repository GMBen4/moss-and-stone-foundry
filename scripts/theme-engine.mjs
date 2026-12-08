import {PRESETS} from './presets.mjs';
export const THEMES=Object.freeze({slate:'Slate',parchment:'Parchment',arcane:'Arcane',starship:'Starship',dread:'Dread',woodland:'Woodland','minimal-light':'Minimal Light',custom:'Custom'});
export const WORLD_DEFAULT=Object.freeze({theme:'woodland',hue:105,saturation:25,mode:'dark'});
export const PERSONAL_DEFAULT=Object.freeze({...WORLD_DEFAULT,theme:'world',highContrast:false,border:1,textSize:14,outcome:'standard'});
const clamp=(v,min,max,fallback)=>v!==null&&v!==''&&Number.isFinite(Number(v))?Math.max(min,Math.min(max,Math.round(Number(v)))):fallback;
function parse(value){try{return typeof value==='string'?JSON.parse(value)??{}:value??{};}catch{return {};}}
export function normalize(value,personal=false){const v=parse(value),def=personal?PERSONAL_DEFAULT:WORLD_DEFAULT;const theme=Object.hasOwn(THEMES,v.theme)||(personal&&v.theme==='world')?v.theme:def.theme;return {theme,hue:clamp(v.hue,0,359,105),saturation:clamp(v.saturation,0,65,25),mode:v.mode==='light'?'light':'dark',...(personal?{highContrast:v.highContrast===true,border:clamp(v.border,1,3,1),textSize:clamp(v.textSize,14,20,14),outcome:['standard','alternative','mono'].includes(v.outcome)?v.outcome:'standard'}:{})};}
export function hsl(h,s,l){s/=100;l/=100;const a=s*Math.min(l,1-l);const f=n=>{const k=(n+h/30)%12;return Math.round(255*(l-a*Math.max(-1,Math.min(k-3,9-k,1)))).toString(16).padStart(2,'0');};return '#'+f(0)+f(8)+f(4);}
const rgb=hex=>[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16));
function lum(hex){return rgb(hex).map(x=>{x/=255;return x<=.04045?x/12.92:((x+.055)/1.055)**2.4;}).reduce((sum,x,i)=>sum+x*[.2126,.7152,.0722][i],0);}
export function contrast(a,b){const x=lum(a),y=lum(b);return (Math.max(x,y)+.05)/(Math.min(x,y)+.05);}
const minContrast=(fg,bgs)=>Math.min(...bgs.map(bg=>contrast(fg,bg)));
function mix(a,b,t){const x=rgb(a),y=rgb(b);return '#'+x.map((v,i)=>Math.round(v+(y[i]-v)*t).toString(16).padStart(2,'0')).join('');}
function ensure(color,bgs,target){if(minContrast(color,bgs)>=target)return color;const end=minContrast('#ffffff',bgs)>=minContrast('#000000',bgs)?'#ffffff':'#000000';for(let i=1;i<=100;i++){const c=mix(color,end,i/100);if(minContrast(c,bgs)>=target)return c;}return end;}
export function resolve(world,personal){const w=normalize(world),p=normalize(personal,true);return {...(p.theme==='world'?w:p),highContrast:p.highContrast,border:p.border,textSize:p.textSize,outcome:p.outcome};}
export function palette(config){const c=normalize(config,true);const theme=c.theme==='world'?'woodland':c.theme;const d=theme==='custom'?c.mode==='dark':!['parchment','minimal-light'].includes(theme);const h=c.hue,s=c.saturation;let p=theme==='custom'?{bg:hsl(h,s,d?13:92),panel:hsl(h,s,d?22:83),field:hsl(h,s,d?9:97),border:hsl(h,Math.min(s+5,65),d?43:53),accent:hsl(h,Math.min(s+20,85),d?34:32),text:hsl(h,Math.min(s,30),d?94:14),muted:hsl(h,Math.min(s,30),d?77:30),success:d?'#a5e3b9':'#215c34',failure:d?'#ffb1b1':'#912c29',focus:hsl(h,Math.min(s+20,75),d?80:30),'accent-text':'#ffffff'}:{...PRESETS[theme]};
 if(c.highContrast){p.bg=mix(p.bg,d?'#000000':'#ffffff',.55);p.panel=mix(p.panel,d?'#000000':'#ffffff',.45);p.field=d?'#080808':'#ffffff';}
 const surfaces=[p.bg,p.panel,p.field],target=c.highContrast?7:4.5;
 for(const k of ['text','muted'])p[k]=ensure(p[k],surfaces,target);
 p.border=ensure(p.border,surfaces,c.highContrast?4.5:3);
 p.focus=ensure(p.focus,surfaces,3);
 p.accent=ensure(p.accent,[p['accent-text']],target);
 if(c.outcome==='alternative'){p.success=d?'#85c7ff':'#004f91';p.failure=d?'#ffbc69':'#8b4100';}
 if(c.outcome==='mono')p.success=p.failure=p.text;
 for(const k of ['success','failure'])p[k]=ensure(p[k],surfaces,target);
 p['border-width']=`${Math.max(c.border,c.highContrast?2:1)}px`;p['font-size']=`${c.textSize}px`;return p;
}
export function applyPalette(element,config){for(const [key,value] of Object.entries(palette(config)))element.style.setProperty(`--moss-fw-${key}`,value);}
