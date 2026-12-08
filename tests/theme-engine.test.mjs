import assert from 'node:assert/strict';
import {THEMES,WORLD_DEFAULT,PERSONAL_DEFAULT,normalize,resolve,palette,contrast} from '../scripts/theme-engine.mjs';
assert.deepEqual(normalize('invalid'),WORLD_DEFAULT);
assert.deepEqual(normalize(null,true),PERSONAL_DEFAULT);
assert.equal(normalize({theme:'bogus',hue:900,saturation:-4}).theme,'woodland');
assert.equal(normalize({hue:900,saturation:-4}).hue,359);
assert.equal(normalize({hue:900,saturation:-4}).saturation,0);
const w={theme:'custom',hue:50,saturation:50,mode:'light'};
const p={...PERSONAL_DEFAULT,highContrast:true,outcome:'alternative',textSize:18};
assert.equal(resolve(w,p).hue,50);assert.equal(resolve(w,p).highContrast,true);assert.equal(resolve(w,p).textSize,18);
assert.equal(resolve(w,{...p,theme:'dread'}).theme,'dread');
assert.equal(resolve({...w,hue:150},{...p,theme:'custom',hue:220}).hue,220);
assert.equal(palette({...p,theme:'dread',outcome:'mono'}).success,palette({...p,theme:'dread',outcome:'mono'}).failure);
let count=0,minText=Infinity,minBorder=Infinity,minAccent=Infinity;
function check(cfg){const p=palette(cfg),surfaces=[p.bg,p.panel,p.field],target=cfg.highContrast?7:4.5;for(const k of ['text','muted','success','failure'])for(const b of surfaces){const ratio=contrast(p[k],b);minText=Math.min(minText,ratio);assert.ok(ratio>=target,JSON.stringify({cfg,k,b,ratio,p}));}for(const b of surfaces){const ratio=contrast(p.border,b);minBorder=Math.min(minBorder,ratio);assert.ok(ratio>=(cfg.highContrast?4.5:3),JSON.stringify({cfg,b,ratio,p}));assert.ok(contrast(p.focus,b)>=3);}const a=contrast(p.accent,p['accent-text']);minAccent=Math.min(minAccent,a);assert.ok(a>=target);count++;}
for(const theme of Object.keys(THEMES).filter(t=>t!=='custom'))for(const highContrast of [false,true])for(const outcome of ['standard','alternative','mono'])check({theme,highContrast,outcome});
for(let hue=0;hue<360;hue++)for(const saturation of [0,5,15,25,35,45,55,65])for(const mode of ['dark','light'])for(const highContrast of [false,true])for(const outcome of ['standard','alternative','mono'])check({theme:'custom',hue,saturation,mode,highContrast,outcome});
console.log(JSON.stringify({palettes:count,minText,minBorder,minAccent},null,2));
