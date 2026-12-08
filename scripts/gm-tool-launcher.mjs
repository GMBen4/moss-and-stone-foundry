// GM-only scene tool launcher. Native onChange remains the primary API.
// Compatibility fallback is restricted to the exact tool inside the scene controls.
export function registerGMTool({name,title,icon,open}) {
  let pending = null;
  const launch = () => {
    if (!game.user?.isGM) return;
    if (pending) return pending;
    pending = Promise.resolve().then(() => open()).catch(error => {
      console.error(`${title} | could not open`, error);
      ui.notifications.error(`${title} could not open: ${error?.message ?? error}. See console.`);
    }).finally(() => { pending = null; });
    return pending;
  };
  Hooks.on('getSceneControlButtons', controls => {
    if (!game.user?.isGM || !controls?.tokens) return;
    const tools = controls.tokens.tools ??= {};
    tools[name] = {name,title,icon,order:Object.keys(tools).length,button:true,visible:true,onChange:launch,onClick:launch};
  });
  // Capture only the named tool's click. Avoid duplicate native launches and
  // preserve normal handling of every other scene control.
  Hooks.once('ready', () => {
    document.addEventListener('click', event => {
      if (!game.user?.isGM) return;
      const target = event.target?.closest?.(`[data-tool="${name}"], [data-action="${name}"]`);
      if (!target || !target.closest('#scene-controls')) return;
      event.preventDefault();
      event.stopPropagation();
      void launch();
    }, true);
  });
  return launch;
}
