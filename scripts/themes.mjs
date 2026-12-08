import {THEMES,WORLD_DEFAULT,PERSONAL_DEFAULT,normalize,resolve,applyPalette} from './theme-engine.mjs';
const scope='moss-and-stone-framework';
const {ApplicationV2,HandlebarsApplicationMixin}=foundry.applications.api;
const world=()=>normalize(game.settings.get(scope,'worldTheme'));
const personal=()=>normalize(game.settings.get(scope,'personalTheme'),true);
let previewOwner=null;
export function sliderVisuals(d){return {hue:`hsl(${d.hue}, 100%, 50%)`,muted:`hsl(${d.hue}, 0%, 50%)`,vibrant:`hsl(${d.hue}, 65%, 50%)`};}
function refresh(){if(!document.body||!game.ready)return;const p=previewOwner?.draft??personal();applyPalette(document.body,resolve(world(),p));}
class ThemeDesigner extends HandlebarsApplicationMixin(ApplicationV2){
 static DEFAULT_OPTIONS={id:'moss-personal-theme',classes:[scope,'moss-theme-designer'],window:{title:'My Theme & Accessibility',resizable:true},position:{width:530,height:690}};
 static PARTS={main:{template:`systems/${scope}/templates/theme-designer.hbs`,scrollable:['.moss-theme-form']}};
 get isWorld(){return false;}
 draft=null; busy=false;
 async _prepareContext(options){const ctx=await super._prepareContext(options);if(this.isWorld&&!game.user.isGM)throw new Error('GM access required');this.draft??=this.isWorld?world():personal();return {...ctx,isWorld:this.isWorld,choices:Object.entries(this.isWorld?THEMES:{world:'Use World Theme',...THEMES}).map(([value,label])=>({value,label}))};}
 async _onRender(context,options){await super._onRender(context,options);const root=this.element.querySelector('.moss-theme-form');if(!root)return;this.sync(root);
  root.addEventListener('input',e=>{if(this.busy||!e.target.name)return;this.read(root);this.updatePreview(root);});
  root.addEventListener('change',e=>{if(this.busy||!e.target.name)return;this.read(root);this.updatePreview(root);});
  root.addEventListener('click',async e=>{const mode=e.target.closest('button[data-theme-mode]');if(mode&&!this.busy){root.querySelector('[name=mode]').value=mode.dataset.themeMode;this.read(root);this.updatePreview(root);return;}const btn=e.target.closest('button[data-theme-action]');if(!btn||this.busy)return;e.preventDefault();const action=btn.dataset.themeAction;
    if(action==='reset'){this.draft={...(this.isWorld?WORLD_DEFAULT:PERSONAL_DEFAULT)};this.sync(root);return;}
    if(action==='cancel'){await this.close();return;}
    if(action!=='save')return;if(this.isWorld&&!game.user.isGM){ui.notifications.error('GM access required.');return;}
    this.read(root);this.busy=true;for(const b of root.querySelectorAll('button'))b.disabled=true;
    try{await game.settings.set(scope,this.isWorld?'worldTheme':'personalTheme',JSON.stringify(this.draft));ui.notifications.info(this.isWorld?'Campaign theme saved.':'Personal theme saved.');await this.close();}
    catch(err){console.error('Moss & Stone theme',err);ui.notifications.error('Theme could not be saved. See console.');}
    finally{this.busy=false;for(const b of root.querySelectorAll('button'))b.disabled=false;}
  });
 }
 read(root){const v={...this.draft};for(const el of root.querySelectorAll('[name]'))v[el.name]=el.type==='checkbox'?el.checked:el.value;this.draft=normalize(v,!this.isWorld);}
 sync(root){for(const el of root.querySelectorAll('[name]')){if(el.type==='checkbox')el.checked=Boolean(this.draft[el.name]);else el.value=this.draft[el.name];}this.updatePreview(root);}
 updatePreview(root){const d=this.draft;root.querySelector('[data-custom]').hidden=d.theme!=='custom';for(const key of ['hue','saturation','textSize','border']){const output=root.querySelector(`[data-value="${key}"]`);if(output)output.textContent=d[key]+({hue:'°',saturation:'%',textSize:'px',border:'px'}[key]);}
  const colors=sliderVisuals(d);root.style.setProperty('--moss-slider-hue',colors.hue);root.style.setProperty('--moss-slider-muted',colors.muted);root.style.setProperty('--moss-slider-vibrant',colors.vibrant);for(const btn of root.querySelectorAll('[data-theme-mode]'))btn.setAttribute('aria-pressed',String(btn.dataset.themeMode===d.mode));
  const effective=this.isWorld?resolve(d,PERSONAL_DEFAULT):resolve(world(),d);applyPalette(root.querySelector('.moss-theme-preview'),effective);root.querySelector('[data-active-theme]').textContent=THEMES[effective.theme];
  if(!this.isWorld && game.settings.get(scope,'liveThemePreview')){previewOwner=this;refresh();}
 }
 async _onClose(options){if(previewOwner===this)previewOwner=null;this.draft=null;refresh();await super._onClose(options);}
}
class WorldThemeDesigner extends ThemeDesigner{
 static DEFAULT_OPTIONS={id:'moss-world-theme',window:{title:'Campaign Default Theme'}};
 get isWorld(){return true;}
}
Hooks.once('init',()=>{
 // A user-scoped setting is distinct from a browser-local setting. Legacy v0.1.0
 // preference is intentionally not migrated because it was shared by browser clients.
 // A visible setting anchors the system category even on settings views that omit menu-only namespaces.
 game.settings.register(scope,'liveThemePreview',{name:'Live theme preview',hint:'Preview personal theme changes on open sheets and chat before saving. The designer sample always previews changes.',scope:'user',config:true,type:Boolean,default:true,onChange:()=>{previewOwner=null;refresh();}});
 const stringField=()=>String;
 game.settings.register(scope,'worldTheme',{scope:'world',config:false,type:stringField(),default:JSON.stringify(WORLD_DEFAULT),onChange:refresh});
 game.settings.register(scope,'personalTheme',{scope:'user',config:false,type:stringField(),default:JSON.stringify(PERSONAL_DEFAULT),onChange:refresh});
 game.settings.registerMenu(scope,'worldThemeMenu',{name:'Campaign Default Theme',label:'Set Campaign Theme',hint:'GM only. Default for users who inherit the world theme.',icon:'fa-solid fa-palette',type:WorldThemeDesigner,restricted:true});
 game.settings.registerMenu(scope,'personalThemeMenu',{name:'My Theme & Accessibility',label:'Customize My Theme',hint:'Choose a personal theme or inherit the campaign default. Accessibility settings always remain yours.',icon:'fa-solid fa-universal-access',type:ThemeDesigner,restricted:false});
});
Hooks.once('ready',()=>{applyPalette(document.body,resolve(world(),personal()));});
