import {registerGMTool} from './gm-tool-launcher.mjs';
const SYSTEM_ID = "moss-and-stone-framework";
const SYSTEM_VERSION = "0.2.8";
const STARTER_ITEM_LIBRARY_VERSION = "0.2.8";

function mossCard(title, body, tone = "") {
  const cls = tone ? ` moss-chat-${tone}` : "";
  return `<div class="moss-chat moss-roll-card${cls}"><h3>${title}</h3>${body}</div>`;
}

// Dice So Nice listens for displayed rolls, but Bug-Fu supplemental rolls are intentionally
// folded into the parent Attack chat card rather than posting separate messages.
// Send those supplemental rolls directly to DSN when it is active so the 3D dice
// still appear without cluttering chat. This is a no-op when DSN is not installed.
function showSupplemental3DRoll(roll) {
  const dice3d = game?.dice3d;
  if (!dice3d?.showForRoll) return Promise.resolve();
  // Do not synchronize supplemental animations with the rules workflow.
  // The parent attack is posted first, then these dice are displayed without
  // blocking Foundry while Dice So Nice finishes its animation.
  return Promise.resolve(dice3d.showForRoll(roll, game.user, false)).catch((err) => {
    console.warn("Moss and Stone | Dice So Nice supplemental roll display failed", err);
  });
}


function mossActorHasInclination(actor, key) {
  const s = actor?.system ?? {};
  const choices = [s.inclination1,s.inclination2,...(s.path === "frogTosser" && s.frogWayChoice === "inclination" ? [s.inclination3] : [])];
  return choices.includes(key) && !(s.supplyEffects?.hollow && s.suppressedInclination === key);
}

function mossHeroDiceBlocked(actor) {
  if (!actor || actor.type !== "adventurer") return true;
  if (actor.system?.supplyEffects?.brokenSpirits) return true;
  const enemies = game.combat?.started ? Array.from(game.combat.combatants ?? []).map(c => c.actor).filter(a => a?.type === "enemy") : [];
  return enemies.some(a => Boolean(a.system?.isHollowEyes) || Boolean(a.system?.isHollowTongue));
}

function mossAttackTokenDocument(actor) {
  if (actor?.token) return actor.token.document ?? actor.token;
  const sceneTokens = Array.from(canvas?.scene?.tokens ?? []);
  const controlled = Array.from(canvas?.tokens?.controlled ?? []).filter(t => t.actor?.id === actor?.id);
  if (controlled.length === 1) return controlled[0].document;
  const matching = sceneTokens.filter(t => t.actor?.uuid === actor?.uuid || t.actorId === actor?.id);
  return matching.length === 1 ? matching[0] : null;
}

function mossPesterApplies(enemy, defender) {
  const d = defender?.system;
  if (!(defender?.type === "adventurer" && d?.path === "frogTosser" && d.frogStatus === "onTarget" && d.frogMode === "pester")) return false;
  const token = mossAttackTokenDocument(enemy);
  if (d.frogTargetTokenUuid) return token?.uuid === d.frogTargetTokenUuid;
  return d.frogTargetUuid === enemy?.uuid || d.frogTargetUuid === token?.actor?.uuid;
}

function mossIsHollow(actor) {
  return actor?.type === "enemy" && Boolean(actor.system?.isHollowEyes || actor.system?.isHollowTongue);
}

async function mossConfirmShieldRetaliation() {
  return Boolean(await foundry.applications.api.DialogV2.confirm({window:{title:"Extra Defense"},content:"<p>Was the attacker in melee range when the Armor Save rolled 6?</p>",yes:{label:"Yes — retaliate"},no:{label:"No — no damage"},rejectClose:false}));
}

function mossFightingHollow() {
  return Boolean(game.combat?.started && Array.from(game.combat.combatants ?? []).some(c => mossIsHollow(c.actor)));
}

function mossEffectivePredatorAbility(actor) {
  const s = actor?.system ?? {};
  if (s.predatorAbility !== "unpredictableCritter") return s.predatorAbility || "";
  return game.combat?.started && s.randomPredatorCombat === game.combat.id ? s.randomPredatorAbility || "" : "";
}

function mossMovementPredatorStatus(actor, ability, combat = game.combat) {
  const selected = actor?.system?.predatorAbility === ability || mossEffectivePredatorAbility(actor) === ability;
  if (!selected) return {selected:false,available:false,reason:""};
  const s = actor.system;
  let reason = "";
  if (!combat?.started) reason = "Start Combat in the Combat Tracker.";
  else if (ability === "rideEmCowboy" && s.cowboyCombat === combat.id && s.cowboyTarget) reason = "Already mounted. Dismount or resolve being thrown off first.";
  else if (!s.predatorAbilityActive) reason = "Requires Predator Ability access this round.";
  return {selected:true,available:!reason,reason:reason || (ability === "closeTheGap" ? "Ready — target one Far NPC, confirm closing the distance, then attack it." : "Ready — target one larger NPC at Near range and confirm mounting.")};
}

function mossStoneTouchedStatus(actor, combat = game.combat) {
  const stones = Array.from(actor?.items ?? []).filter(i => i.type === "whisperStone" && !i.system?.drained && !i.system?.manualPending && (!i.system?.preset || Boolean(WHISPER_STONES[i.system.preset])));
  const selected = actor?.system?.predatorAbility === "stoneTouched" || mossEffectivePredatorAbility(actor) === "stoneTouched";
  if (!selected) return {selected:false, available:false, reason:"", count:stones.length};
  let reason = "";
  if (!combat?.started) reason = "Start Combat in the Combat Tracker (not just Resolve Predator Round).";
  else if (actor.system.stoneTouchedCombat === combat.id) reason = "Already used this encounter. Available again in a new combat.";
  else if (!actor.system.predatorAbilityActive) reason = "Requires Predator Ability access this round.";
  else if (!stones.length) reason = "No usable charged Whisper Stones in your inventory.";
  return {selected:true,available:!reason,reason:reason || "Ready — randomly activate one carried stone without draining it.",count:stones.length};
}

function mossOrdinaryCorruption(sys,ones) {
  const max=Math.max(0,Number(sys.strikes?.max??0)-ones);
  const current=Math.max(0,Math.min(max,Number(sys.strikes?.value??0)-ones));
  return {"system.strikes.max":max,"system.strikes.value":current,"system.corruptionPermanentLoss":Number(sys.corruptionPermanentLoss??0)+ones,"system.corruptedFlawCount":Number(sys.corruptedFlawCount??0)+ones,"system.corruptedStoneHollowed":ones>0&&current===0};
}

function mossPredatorPathAccess(path, state, hollowEyes, hollowTongue, scarred) {
  const hollow = Boolean(hollowEyes || hollowTongue);
  return {
    karma: !scarred && ((path === "priest" && hollow) || (state !== "loss" && !hollowTongue)),
    predator: state === "win" || (path === "hollowTongueHunter" && hollow)
  };
}

function mossKarmaBlocked(actor) {
  if (!actor || actor.type !== "adventurer") return true;
  if (mossActorHasInclination(actor, "scarred")) return true;
  if (actor.system?.path === "priest" && mossFightingHollow()) return false;
  if (game.combat?.started && actor.system?.karmaAvailable === false) return true;
  const enemies = game.combat?.started ? Array.from(game.combat.combatants ?? []).map(c => c.actor).filter(a => a?.type === "enemy") : [];
  const hollowTongue = enemies.some(a => Boolean(a.system?.isHollowTongue));
  if (hollowTongue && actor.system?.path !== "priest") return true;
  return false;
}

async function mossAwardFailureKarma(actor, label = "Failed action") {
  if (!actor || actor.type !== "adventurer") return {awarded:0, limited:false};
  const combat = game.combat?.started ? game.combat : null;
  let combatant = null;
  if (combat) combatant = Array.from(combat.combatants ?? []).find(c => c.actor?.uuid === actor.uuid || c.actor?.id === actor.id || c.actorId === actor.id || c.token?.actorId === actor.id) ?? null;
  const inCombat = Boolean(combat && combatant);
  const roundKey = inCombat ? `${combat.id}:${Number(combat.round ?? 0)}` : "";
  const targets = [actor];
  if (inCombat) {
    for (const c of combat.combatants ?? []) {
      const a = c.actor;
      if (a?.type === "adventurer" && (a.uuid === actor.uuid || a.id === actor.id || c.actorId === actor.id || c.token?.actorId === actor.id) && !targets.some(t => t.uuid === a.uuid)) targets.push(a);
    }
    const alreadyAwarded = targets.some(a => a.getFlag?.(SYSTEM_ID, "failureKarmaRound") === roundKey);
    if (alreadyAwarded) return {awarded:0, limited:true};
  }
  const fruitSando = [actor.system?.activeSammichPreset, actor.system?.activeSammichSecondaryPreset].includes("fruitSando");
  const award = 1 + (fruitSando ? 1 : 0);
  const newKarma = Number(actor.system?.karma ?? 0) + award;
  for (const target of targets) {
    await target.update({"system.karma":newKarma});
    if (inCombat && target.setFlag) await target.setFlag(SYSTEM_ID, "failureKarmaRound", roundKey);
  }
  ui.notifications.info(`${actor.name} gains ${award} Karma for accepting ${label} failure${fruitSando ? " (Fruit Sando included)" : ""}${inCombat ? " — failure Karma used for this combat round" : ""}.`);
  return {awarded:award, limited:false};
}

function mossDecisionHtml(actor, label, result, target) {
  if (!actor || actor.type !== "adventurer") return "";
  const actorUuid = actor.uuid;
  const safeLabel = foundry.utils.escapeHTML(label ?? "Roll");
  const naturalOne = Number(result) === 1;
  const karmaBlocked = mossKarmaBlocked(actor);
  const karma = Number(actor.system?.karma ?? 0);
  const canHero = Number(result) < Number(target) && Number(actor.system?.heroDice ?? 0) > 0 && !mossHeroDiceBlocked(actor);
  const showKarma = !naturalOne && Number(result) < Number(target);
  const karmaUnavailable = karmaBlocked || karma < 1;
  const karmaClass = karmaUnavailable ? " is-unavailable" : "";
  const karmaTitle = karmaBlocked ? ` title="Karma is unavailable on this roll"` : karma < 1 ? ` title="No Karma available"` : "";
  return `<div class="moss-roll-decision" data-actor-uuid="${actorUuid}" data-label="${safeLabel}" data-result="${Number(result)}" data-target="${Number(target)}">
    <p class="moss-decision-note">${naturalOne ? "Natural 1 — Karma cannot be used. You may accept the failure or spend a Hero Die if available." : "Choose whether to accept the failure, spend Karma, or spend a Hero Die if available."}</p>
    <span class="moss-chat-actions">
      <button type="button" class="moss-roll-action" data-action="accept-failure">Accept Failure</button>
      ${showKarma ? `<button type="button" class="moss-roll-action${karmaClass}" data-action="use-karma"${karmaTitle}>Spend Karma +1</button>` : ""}
      ${canHero ? `<button type="button" class="moss-roll-action" data-action="use-hero">Use Hero Die</button>` : ""}
    </span>
    ${showKarma && karmaBlocked ? `<small class="moss-no-karma-note">Karma is currently unavailable on this roll.</small>` : showKarma && karma < 1 ? `<small class="moss-no-karma-note">No Karma currently available.</small>` : ""}
  </div>`;
}

function mossReplaceDecisionFlavor(flavor, actor, label, result, target, statusHtml = "", attackOutcome = null) {
  let next = String(flavor ?? "");
  next = next.replace(/<span class="moss-kept-value">.*?<\/span>/s, `<span class="moss-kept-value">${Number(result)}</span>`);
  const success = Number(result) !== 1 && Number(result) >= Number(target);
  const successWord = label === "Attack" ? "HIT" : "SUCCESS";
  const failureWord = label === "Attack" ? "MISS" : "FAILURE";
  next = next.replace(/<p class="moss-result (?:success|failure)">.*?<\/p>/s, `<p class="moss-result ${success ? "success" : "failure"}">${success ? successWord : failureWord}</p>`);
  let decision;
  if (success) {
    const attackDamage = label === "Attack" ? `<p><strong>Damage:</strong> ${attackOutcome?.strikes ?? 1} Strike(s).</p>${attackOutcome?.crit ? mossExplodeHtml(actor, attackOutcome.strikes, attackOutcome.threshold, "", attackOutcome.confirmBoon) : ""}` : "";
    decision = `<div class="moss-roll-decision resolved"><p><strong>Success confirmed.</strong>${statusHtml}</p>${attackDamage}</div>`;
  } else decision = mossDecisionHtml(actor, label, result, target);
  next = next.replace(/<div class="moss-roll-decision"[\s\S]*?<\/div>/, decision);
  return next;
}


async function mossRecoveredAttackOutcome(actor,message,result) {
  const meta = message.getFlag?.(SYSTEM_ID,"attackRules") ?? {};
  const targetUuid = message.getFlag?.(SYSTEM_ID,"attackTargetTokenUuid") ?? "";
  const token = targetUuid ? await fromUuid(targetUuid) : null;
  const crouching = Boolean(meta.crouching && actor.system.crouchingCritterPrimed && mossEffectivePredatorAbility(actor) === "crouchingCritter");
  const strikes = (Number(result) === 6 && mossIsHollow(token?.actor) && mossActorHasInclination(actor,"hollowTongueKiller")) || meta.berserker ? 2 : 1;
  const crit = !meta.critDisabled && (crouching || Number(result) >= Number(meta.critThreshold ?? 6));
  if (crouching && crit) await actor.update({"system.crouchingCritterPrimed":false});
  return {strikes,crit,threshold:Number(meta.confirmThreshold ?? 6),confirmBoon:crouching && crit ? 1 : 0};
}

function mossTokenUuidFromTarget(token) {
  return token?.document?.uuid ?? token?.uuid ?? "";
}

function mossSingleAttackTarget(attacker) {
  const wantedType = attacker?.type === "enemy" ? "adventurer" : "enemy";
  const targets = Array.from(game.user?.targets ?? []).filter(t => t?.actor?.type === wantedType);
  return targets.length === 1 ? targets[0] : null;
}

async function mossShowFloatingDamage(tokenUuid, amount) {
  const damage = Math.max(0, Number(amount ?? 0));
  if (!damage || !tokenUuid || !canvas?.ready) return;
  let tokenDoc = null;
  try { tokenDoc = await fromUuid(tokenUuid); }
  catch (err) { console.warn("Moss and Stone | Could not resolve token for floating damage", err); }
  if (!tokenDoc || tokenDoc.parent?.id !== canvas.scene?.id) return;
  const token = tokenDoc.object ?? canvas.tokens?.get(tokenDoc.id);
  if (!token) return;
  try {
    await canvas.interface?.createScrollingText?.(token.center, `-${damage}`, {
      anchor: CONST.TEXT_ANCHOR_POINTS?.CENTER ?? 0,
      direction: CONST.TEXT_ANCHOR_POINTS?.TOP ?? 1,
      duration: 1800,
      distance: 42,
      fontSize: 30,
      fill: 0xff6b6b,
      stroke: 0x111111,
      strokeThickness: 4,
      jitter: 0.12
    });
  } catch (err) {
    console.warn("Moss and Stone | Floating damage text failed", err);
  }
}

async function mossApplyStrikeDamageAsGM(tokenUuid, amount) {
  const damage = Math.max(0, Number(amount ?? 0));
  if (!damage || !tokenUuid) return false;
  let tokenDoc = null;
  try { tokenDoc = await fromUuid(tokenUuid); }
  catch (err) { console.warn("Moss and Stone | Could not resolve damage target", err); }
  const actor = tokenDoc?.actor;
  if (!actor) return false;
  const current = Number(actor.system?.strikes?.value ?? 0);
  const remaining = Math.max(0, current - damage);
  await actor.update({"system.strikes.value": remaining});

  // v1.3.5: Defeat is resolved from the exact targeted TokenDocument, not its Actor.
  // This is important for unlinked/synthetic token actors: the combat participant is the token.
  if (remaining === 0 && tokenDoc?.id && tokenDoc?.parent?.id) {
    const sceneId = tokenDoc.parent.id;
    for (const combat of (game.combats?.contents ?? [])) {
      if (!combat?.started) continue;
      const combatSceneId = combat.sceneId ?? combat.scene?.id ?? (typeof combat.scene === "string" ? combat.scene : null);
      if (combatSceneId !== sceneId) continue;

      // Foundry's public Combat#getCombatantsByToken API is the canonical token -> combatant lookup.
      let matches = [];
      try {
        if (typeof combat.getCombatantsByToken === "function") {
          matches = Array.from(combat.getCombatantsByToken(tokenDoc) ?? []);
          if (!matches.length) matches = Array.from(combat.getCombatantsByToken(tokenDoc.id) ?? []);
        }
      } catch (err) {
        console.warn("Moss and Stone | getCombatantsByToken failed", err);
      }
      if (!matches.length) {
        matches = Array.from(combat.combatants ?? []).filter(c => c?.tokenId === tokenDoc.id || c?.token?.id === tokenDoc.id);
      }

      for (const combatant of matches) {
        if (!combatant || combatant.isDefeated || combatant.defeated) continue;
        try {
          // Update the exact embedded Combatant document.
          await combat.updateEmbeddedDocuments("Combatant", [{_id: combatant.id, defeated: true}]);
        } catch (err) {
          console.warn("Moss and Stone | Could not mark targeted token combatant defeated", err);
          try { await combatant.update({defeated: true}); }
          catch (fallbackErr) { console.warn("Moss and Stone | Combatant defeated fallback failed", fallbackErr); }
        }
      }

      // Also apply Foundry's configured defeated special status to the synthetic/token actor so
      // the token gets the same visible overlay as the built-in Mark Defeated control.
      try {
        const defeatedStatus = CONFIG?.specialStatusEffects?.DEFEATED;
        if (defeatedStatus && tokenDoc.actor?.toggleStatusEffect) {
          await tokenDoc.actor.toggleStatusEffect(defeatedStatus, {active: true, overlay: true});
        }
      } catch (err) {
        console.warn("Moss and Stone | Could not apply defeated token overlay", err);
      }
    }
  }

  await mossShowFloatingDamage(tokenUuid, damage);
  game.socket?.emit(`system.${SYSTEM_ID}`, {
    type: "floatingStrikeDamage",
    sourceUserId: game.user?.id,
    tokenUuid,
    amount: damage
  });
  return true;
}

async function mossRequestStrikeDamage(tokenUuid, amount) {
  const damage = Math.max(0, Number(amount ?? 0));
  if (!damage || !tokenUuid) return false;
  if (game.user?.isGM) return mossApplyStrikeDamageAsGM(tokenUuid, damage);
  const gm = Array.from(game.users ?? []).find(u => u.active && u.isGM);
  if (!gm) {
    ui.notifications.warn("Automatic Strike damage needs an active GM. Apply the damage manually.");
    return false;
  }
  game.socket?.emit(`system.${SYSTEM_ID}`, {
    type: "applyStrikeDamage",
    gmId: gm.id,
    requesterId: game.user?.id,
    tokenUuid,
    amount: damage
  });
  return true;
}

async function mossResolveActorReference(actorRef) {
  if (!actorRef) return null;
  try {
    const doc = await fromUuid(actorRef);
    if (!doc) return null;
    if (doc.documentName === "Token" || doc.constructor?.name === "TokenDocument") return doc.actor ?? null;
    if (doc.documentName === "Actor" || doc.type) return doc;
    return doc.actor ?? null;
  } catch (err) {
    console.warn("Moss and Stone | Could not resolve Whisper Stone recipient", err);
    return null;
  }
}

async function mossApplyWhisperActorEffectAsGM(actorRef, effectKey, value = true) {
  const actor = await mossResolveActorReference(actorRef);
  if (!actor || actor.type !== "adventurer" || !effectKey) return false;
  await actor.update({[`system.whisperEffects.${effectKey}`]: value});
  return true;
}

async function mossResolvePartyActor(actorRef) {
  if (!actorRef) return null;
  try {
    const doc = await fromUuid(actorRef);
    const actor = doc?.documentName === "Actor" || doc?.type === "party" ? doc : doc?.actor;
    return actor?.type === "party" ? actor : null;
  } catch (err) {
    console.warn("Moss and Stone | Could not resolve Party Actor", err);
    return null;
  }
}

async function mossRequestPathTreatment(actor, target, action) {
  const gm = Array.from(game.users ?? []).find(u => u.active && u.isGM);
  if (!gm) return ui.notifications.warn("Treating an Adventurer you do not own requires an active GM.");
  game.socket?.emit(`system.${SYSTEM_ID}`, {
    type:"pathTreatment",gmId:gm.id,requesterId:game.user?.id,
    actorRef:actor.uuid,targetRef:target.uuid,action
  });
}

async function mossRequestPartyAction(actorRef, action) {
  const partyActor = await mossResolvePartyActor(actorRef);
  if (!partyActor) return false;

  if (game.user?.isGM) {
    await partyActor.sheet?._runPartyAction?.(action);
    return true;
  }

  const gm = Array.from(game.users ?? []).find(u => u.active && u.isGM);
  if (!gm) {
    ui.notifications.warn("This shared Party action needs an active GM.");
    return false;
  }

  game.socket?.emit(`system.${SYSTEM_ID}`, {
    type: "partyAction",
    gmId: gm.id,
    requesterId: game.user?.id,
    actorRef: partyActor.uuid,
    action: String(action ?? "")
  });
  return true;
}

async function mossRequestWhisperActorEffect(actorRef, effectKey, value = true) {
  const actor = await mossResolveActorReference(actorRef);
  if (!actor || actor.type !== "adventurer") return false;
  if (game.user?.isGM || actor.isOwner) {
    await actor.update({[`system.whisperEffects.${effectKey}`]: value});
    return true;
  }
  const gm = Array.from(game.users ?? []).find(u => u.active && u.isGM);
  if (!gm) {
    ui.notifications.warn("Applying this Whisper Stone to another Adventurer needs an active GM.");
    return false;
  }
  game.socket?.emit(`system.${SYSTEM_ID}`, {
    type: "applyWhisperActorEffect",
    gmId: gm.id,
    requesterId: game.user?.id,
    actorRef,
    effectKey,
    value
  });
  return true;
}

function mossExplodeHtml(actor, strikes, threshold = 6, history = "", confirmBoon = 0) {
  return `<div class="moss-explode-control" data-actor-uuid="${actor?.uuid ?? ""}" data-strikes="${Number(strikes)}" data-threshold="${Number(threshold)}" data-history="${history}" data-confirm-boon="${Number(confirmBoon)}">
    <p><strong>Damage:</strong> <span class="moss-damage-value">${Number(strikes)}</span> Strike${Number(strikes) === 1 ? "" : "s"}</p>
    ${history ? `<p class="moss-explode-history"><small>Explosion rolls: ${history}</small></p>` : ""}
    <button type="button" class="moss-roll-action moss-explode-button" data-action="explode-die">Explode Dice${confirmBoon ? " — Boon" : ""}</button>
  </div>`;
}


async function mossNpcContestedResponse(event) {
  event.preventDefault();
  event.stopPropagation();
  const button = event.currentTarget;
  const npcName = button.dataset.npcName || "NPC";
  const attackName = button.dataset.attackName || "Contested Attack";
  const npcResult = Number(button.dataset.npcResult ?? 0);

  const response = await foundry.applications.api.DialogV2.prompt({
    window: {title: `${attackName} — Contest`},
    content: `<div class="moss-contest-dialog">
      <p><strong>${foundry.utils.escapeHTML(npcName)}</strong> rolled <strong>${npcResult}</strong>.</p>
      <label>How many d6 are you rolling?<input type="number" name="dice" min="1" max="20" value="1" /></label>
      <div class="moss-contest-mods">
        <label><input type="checkbox" name="boon" /> Boon</label>
        <label><input type="checkbox" name="bane" /> Bane</label>
      </div>
      <p><small>Boon and Bane cancel if both are checked.</small></p>
    </div>`,
    ok: {
      label: "Roll Contest",
      callback: (event, button, dialog) => {
        const el = dialog.element;
        return {
          dice: Math.max(1, Math.min(20, Number(el.querySelector('[name="dice"]')?.value ?? 1))),
          boon: Boolean(el.querySelector('[name="boon"]')?.checked),
          bane: Boolean(el.querySelector('[name="bane"]')?.checked)
        };
      }
    }
  });
  if (!response) return;

  const net = (response.boon ? 1 : 0) - (response.bane ? 1 : 0);
  const diceCount = Math.max(1, Number(response.dice) + Math.abs(net));
  const keepLow = net < 0;
  const formula = diceCount > 1 ? `${diceCount}d6${keepLow ? "kl1" : "kh1"}` : "1d6";
  const roll = await (new Roll(formula)).evaluate();
  const results = roll.dice[0]?.results?.map(r => Number(r.result)) ?? [Number(roll.total ?? 0)];
  const playerResult = keepLow ? Math.min(...results) : Math.max(...results);
  const modifierText = net > 0 ? " with Boon" : net < 0 ? " with Bane" : "";
  const poolText = results.length > 1 ? `${results.join(", ")} → kept ${playerResult}` : `${playerResult}`;
  let outcome, tone;
  if (playerResult > npcResult) { outcome = "PLAYER WINS"; tone = "success"; }
  else if (playerResult < npcResult) { outcome = `${npcName.toUpperCase()} WINS`; tone = "danger"; }
  else { outcome = "TIE"; tone = ""; }

  await roll.toMessage({
    speaker: ChatMessage.getSpeaker({user: game.user}),
    flavor: mossCard(`${attackName} — Contested Result`,
      `<p><strong>${foundry.utils.escapeHTML(npcName)}</strong>: ${npcResult}</p>
       <p><strong>${foundry.utils.escapeHTML(game.user?.name ?? "Player")}</strong>: ${Number(response.dice)}d6${modifierText} — ${poolText}</p>
       <p class="moss-contest-result">${foundry.utils.escapeHTML(outcome)}</p>`, tone)
  });
}


async function mossNpcArmorResponse(event, message) {
  event.preventDefault();
  event.stopPropagation();
  const button = event.currentTarget;
  if (button.disabled) return;
  const targetUuid = button.dataset.targetTokenUuid || "";
  const attackerUuid = button.dataset.attackerTokenUuid || "";
  const npcName = button.dataset.npcName || "NPC";
  const attackName = button.dataset.attackName || "Attack";
  const npcResult = Math.max(1, Number(button.dataset.npcResult ?? 1));
  const damage = Math.max(1, Number(button.dataset.damage ?? 1));

  const targetDoc = targetUuid ? await fromUuid(targetUuid) : null;
  const actor = targetDoc?.actor ?? (targetDoc?.documentName === "Actor" ? targetDoc : null);
  if (!actor || actor.type !== "adventurer") return ui.notifications.warn("Could not find the targeted Adventurer for this Armor Roll.");
  if (!game.user?.isGM && !actor.isOwner) return ui.notifications.warn(`You do not control ${actor.name}.`);
  if (!actor.sheet?._rollNpcAttackArmorResponse) return ui.notifications.warn("This Adventurer sheet cannot resolve the Armor Roll.");

  button.disabled = true;
  try {
    await actor.sheet._rollNpcAttackArmorResponse({message, npcName, attackName, npcResult, damage, targetTokenUuid:targetUuid, attackerTokenUuid:attackerUuid});
  } finally {
    button.disabled = false;
  }
}

async function mossNpcExplodeAttack(event, message) {
  event.preventDefault();
  event.stopPropagation();
  const button = event.currentTarget;
  if (!game.user?.isGM) return ui.notifications.warn("Only the GM can explode an NPC attack die.");
  if (button.disabled) return;
  button.disabled = true;
  try {
    const npcName = button.dataset.npcName || "NPC";
    const attackName = button.dataset.attackName || "Attack";
    const npcResult = Math.max(1, Number(button.dataset.npcResult ?? 6));
    const threshold = Number(button.dataset.threshold) === 5 ? 5 : 6;
    const targetTokenUuid = button.dataset.targetTokenUuid || "";
    const attackerTokenUuid = button.dataset.attackerTokenUuid || "";
    let damage = Math.max(1, Number(button.dataset.damage ?? 1));
    const prior = String(button.dataset.history || "").split(",").map(x=>x.trim()).filter(Boolean);
    const roll = await (new Roll("1d6")).evaluate();
    void showSupplemental3DRoll(roll);
    const value = Number(roll.total ?? 0);
    prior.push(String(value));
    if (value >= threshold) damage += 1;

    const targetDoc = targetTokenUuid ? await fromUuid(targetTokenUuid) : null;
    const targetName = targetDoc?.name ?? targetDoc?.actor?.name ?? "target";
    const history = prior.join(", ");
    const next = value >= threshold
      ? `<p><strong>Critical explosion:</strong> rolled <strong>${value}</strong>. Pending damage is now <strong>${damage} Strikes</strong>.</p><p><small>Explosion rolls: ${history}</small></p><button type="button" class="moss-npc-explode-button" data-threshold="${threshold}" data-npc-name="${foundry.utils.escapeHTML(npcName)}" data-attack-name="${foundry.utils.escapeHTML(attackName)}" data-npc-result="${npcResult}" data-damage="${damage}" data-history="${history}" data-target-token-uuid="${targetTokenUuid}" data-attacker-token-uuid="${attackerTokenUuid}">Explode Dice</button>`
      : `<p><strong>Explosion ends:</strong> rolled <strong>${value}</strong>. Pending damage: <strong>${damage} Strike${damage===1?"":"s"}</strong>.</p><p><small>Explosion rolls: ${history}</small></p><button type="button" class="moss-npc-armor-button" data-npc-name="${foundry.utils.escapeHTML(npcName)}" data-attack-name="${foundry.utils.escapeHTML(attackName)}" data-npc-result="${npcResult}" data-damage="${damage}" data-target-token-uuid="${targetTokenUuid}" data-attacker-token-uuid="${attackerTokenUuid}">${foundry.utils.escapeHTML(targetName)}: Roll Armor</button>`;

    let flavor = String(message.flavor ?? "");
    flavor = flavor.replace(/<div class="moss-npc-defense"[\s\S]*?<\/div>/, `<div class="moss-npc-defense">${next}</div>`);
    await message.update({flavor});
  } finally {
    button.disabled = false;
  }
}


async function mossUpdateNpcDefenseCard(message, targetTokenUuid, resolvedHtml) {
  if (game.user?.isGM || (message.getFlag?.(SYSTEM_ID,"cowboyFall") && message.isOwner)) {
    let flavor = String(message.flavor ?? "");
    flavor = flavor.replace(/<div class="moss-npc-defense"[\s\S]*?<\/div>/, String(resolvedHtml ?? ""));
    await message.update({flavor});
    return true;
  }
  const gm = Array.from(game.users ?? []).find(u => u.active && u.isGM);
  if (!gm) return ui.notifications.warn("An active GM is required to resolve this Armor roll.");
  game.socket?.emit(`system.${SYSTEM_ID}`, {
    type:"updateNpcDefenseMessage", gmId:gm.id, requesterId:game.user?.id,
    messageId:message.id, targetTokenUuid, resolvedHtml
  });
  return true;
}

async function mossNpcArmorAcceptHit(event, message) {
  event.preventDefault();
  event.stopPropagation();
  const button = event.currentTarget;
  if (button.disabled) return;
  const actorUuid = button.dataset.actorUuid || "";
  const targetTokenUuid = button.dataset.targetTokenUuid || "";
  const damage = Math.max(1, Number(button.dataset.damage ?? 1));
  const actor = actorUuid ? await fromUuid(actorUuid) : null;
  if (!actor || actor.type !== "adventurer") return ui.notifications.warn("Could not find the defending Adventurer.");
  if (!game.user?.isGM && !actor.isOwner) return ui.notifications.warn(`You do not control ${actor.name}.`);
  button.disabled = true;
  try {
    await mossRequestStrikeDamage(targetTokenUuid, damage);
    const resolved = `<div class="moss-npc-defense resolved"><p><strong>${foundry.utils.escapeHTML(actor.name)}</strong> accepts the failed Armor Save.</p><p class="moss-contest-result"><strong>HIT — ${damage} STRIKE${damage===1?"":"S"}</strong></p></div>`;
    await mossUpdateNpcDefenseCard(message, targetTokenUuid, resolved);
  } finally { button.disabled = false; }
}

async function mossNpcArmorHeroReroll(event, message) {
  event.preventDefault();
  event.stopPropagation();
  const button = event.currentTarget;
  if (button.disabled) return;
  const actorUuid = button.dataset.actorUuid || "";
  const targetTokenUuid = button.dataset.targetTokenUuid || "";
  const attackerTokenUuid = button.dataset.attackerTokenUuid || "";
  const npcName = button.dataset.npcName || "NPC";
  const npcResult = Math.max(1, Number(button.dataset.npcResult ?? 1));
  const damage = Math.max(1, Number(button.dataset.damage ?? 1));
  const armorTarget = Math.max(2, Math.min(6, Number(button.dataset.armorTarget ?? 6)));
  const actor = actorUuid ? await fromUuid(actorUuid) : null;
  if (!actor || actor.type !== "adventurer") return ui.notifications.warn("Could not find the defending Adventurer.");
  if (!game.user?.isGM && !actor.isOwner) return ui.notifications.warn(`You do not control ${actor.name}.`);
  if (mossHeroDiceBlocked(actor)) return ui.notifications.warn("Hero Dice cannot be used right now.");
  const hero = Number(actor.system?.heroDice ?? 0);
  if (hero < 1) return ui.notifications.warn("No Hero Dice available.");

  button.disabled = true;
  try {
    await actor.update({"system.heroDice":hero-1});
    const formula = "1d6";
    const roll = await (new Roll(formula)).evaluate();
    void showSupplemental3DRoll(roll);
    const results = roll.dice[0]?.results?.map(r=>Number(r.result)) ?? [Number(roll.total ?? 0)];
    const kept = Math.max(...results);
    const blocked = kept !== 1 && kept >= armorTarget;
    const notes = [];
    const armorContext = message.getFlag?.(SYSTEM_ID,"cowboyFall") ? "Thrown-off Armor Save." : `${foundry.utils.escapeHTML(npcName)} already cleared To Hit.`;

    if (blocked) {
      if (kept === 6 && actor.system?.path === "shieldBearer" && actor.system?.shieldIntact !== false && attackerTokenUuid && await mossConfirmShieldRetaliation()) {
        await mossRequestStrikeDamage(attackerTokenUuid, 1);
        notes.push("Extra Defense: 1 Strike returned to attacker");
      }
      const noteText = notes.length ? `<p><small>${notes.join(" • ")}</small></p>` : "";
      const poolText = results.length > 1 ? `${results.join(", ")} → kept ${kept}` : `${kept}`;
      const resolved = `<div class="moss-npc-defense resolved"><p><strong>${foundry.utils.escapeHTML(actor.name)} — Hero Die:</strong> ${poolText}</p><p>Armor target <strong>${armorTarget}+</strong>. ${armorContext}</p><p class="moss-contest-result"><strong>BLOCKED</strong></p>${noteText}</div>`;
      await mossUpdateNpcDefenseCard(message, targetTokenUuid, resolved);
      return;
    }

    const remainingHero = Number(actor.system?.heroDice ?? 0);
    const canHeroAgain = remainingHero > 0 && !mossHeroDiceBlocked(actor);
    if (message.getFlag?.(SYSTEM_ID,"cowboyFall") && !canHeroAgain) {
      const applied = await mossRequestStrikeDamage(targetTokenUuid,damage);
      if (applied) {
        await mossUpdateNpcDefenseCard(message,targetTokenUuid,`<div class="moss-npc-defense resolved"><p><strong>${foundry.utils.escapeHTML(actor.name)} — Hero Die:</strong> ${kept} vs ${armorTarget}+</p><p class="moss-contest-result"><strong>ARMOR FAILED — ${damage} STRIKE</strong></p></div>`);
        return;
      }
    }
    const poolText = results.length > 1 ? `${results.join(", ")} → kept ${kept}` : `${kept}`;
    const naturalOneNote = kept === 1 ? `<p><small><strong>Natural 1:</strong> Karma cannot improve this die.</small></p>` : "";
    const heroAgain = canHeroAgain ? `<button type="button" class="moss-npc-armor-hero-button" data-actor-uuid="${actor.uuid}" data-npc-name="${foundry.utils.escapeHTML(npcName)}" data-npc-result="${npcResult}" data-damage="${damage}" data-armor-target="${armorTarget}" data-target-token-uuid="${targetTokenUuid}" data-attacker-token-uuid="${attackerTokenUuid}">Use Hero Die (${remainingHero})</button>` : "";
    const pending = `<div class="moss-npc-defense"><p><strong>${foundry.utils.escapeHTML(actor.name)} — Hero Die:</strong> ${poolText}</p><p>Armor target <strong>${armorTarget}+</strong>. ${armorContext}</p><p class="moss-contest-result"><strong>ARMOR FAILED</strong></p>${naturalOneNote}<span class="moss-chat-actions"><button type="button" class="moss-npc-armor-accept-button" data-actor-uuid="${actor.uuid}" data-damage="${damage}" data-target-token-uuid="${targetTokenUuid}">Take Hit (${damage})</button>${heroAgain}</span></div>`;
    await mossUpdateNpcDefenseCard(message, targetTokenUuid, pending);
  } finally { button.disabled = false; }
}

Hooks.on("renderChatMessage", (message, html) => {
  const root = html?.[0] ?? html;
  if (!root?.querySelectorAll) return;
  root.querySelectorAll(".moss-npc-contest-button").forEach(button => button.addEventListener("click", mossNpcContestedResponse));
  root.querySelectorAll(".moss-npc-armor-button").forEach(button => button.addEventListener("click", event => mossNpcArmorResponse(event, message)));
  root.querySelectorAll(".moss-npc-explode-button").forEach(button => button.addEventListener("click", event => mossNpcExplodeAttack(event, message)));
  root.querySelectorAll(".moss-npc-armor-accept-button").forEach(button => button.addEventListener("click", event => mossNpcArmorAcceptHit(event, message)));
  root.querySelectorAll(".moss-npc-armor-hero-button").forEach(button => button.addEventListener("click", event => mossNpcArmorHeroReroll(event, message)));
  root.querySelectorAll(".moss-scholar-manual-button").forEach(button => button.addEventListener("click", async event => {
    event.preventDefault(); event.stopPropagation();
    const wrap = event.currentTarget.closest(".moss-scholar-manual");
    const actor = wrap?.dataset.actorUuid ? await fromUuid(wrap.dataset.actorUuid) : null;
    const item = actor?.items?.get(wrap?.dataset.itemId);
    if (!actor || !item) return ui.notifications.warn("Could not find the Scholar or Whisper Stone for this roll.");
    if (!game.user?.isGM && !actor.isOwner) return ui.notifications.warn("You do not control this Scholar.");
    if (actor.system?.path !== "scholar") return ui.notifications.warn("I Read the Manual is a Scholar ability.");
    if (!item.system?.manualPending) return ui.notifications.info("I Read the Manual has already been resolved for this use.");
    const roll = await (new Roll("1d6")).evaluate();
    void showSupplemental3DRoll(roll);
    const preserved = Number(roll.total) === 6;
    await item.update({"system.drained":!preserved,"system.manualPending":false});
    let content = String(message.content ?? "");
    const resolved = `<div class="moss-scholar-manual resolved"><p><strong>I Read the Manual:</strong> rolled <strong>${roll.total}</strong> — ${preserved ? "the Whisper Stone is not consumed." : "the Whisper Stone is drained."}</p></div>`;
    content = content.replace(/<div class="moss-scholar-manual"[\s\S]*?<\/div>/, resolved);
    await message.update({content});
    actor.sheet?.render(false);
  }));
  root.querySelectorAll(".moss-roll-action").forEach(button => button.addEventListener("click", async event => {
    event.preventDefault(); event.stopPropagation();
    const action = event.currentTarget.dataset.action;
    if (action === "explode-die") {
      const wrap = event.currentTarget.closest(".moss-explode-control");
      const actor = wrap?.dataset.actorUuid ? await fromUuid(wrap.dataset.actorUuid) : null;
      const threshold = Number(wrap?.dataset.threshold ?? 6);
      const confirmBoon = Number(wrap?.dataset.confirmBoon) > 0 ? 1 : 0;
      if (!actor || (!game.user.isGM && !actor.isOwner)) return ui.notifications.warn("You do not control this Adventurer.");
      let strikes = Number(wrap?.dataset.strikes ?? 1);
      const prior = wrap?.dataset.history ? wrap.dataset.history.split(",").filter(Boolean) : [];
      const roll = await (new Roll(confirmBoon ? "2d6kh1" : "1d6")).evaluate();
      void showSupplemental3DRoll(roll);
      const value = Number(roll.total);
      prior.push(String(value));
      const explodes = value >= threshold;
      if (explodes) {
        strikes += 1;
        const damageTargetUuid = message.getFlag?.(SYSTEM_ID, "attackTargetTokenUuid") ?? "";
        if (damageTargetUuid) await mossRequestStrikeDamage(damageTargetUuid, 1);
      }
      let flavor = String(message.flavor ?? "");
      const replacement = explodes
        ? mossExplodeHtml(actor, strikes, threshold, prior.join(","), confirmBoon)
        : `<div class="moss-explode-control resolved"><p><strong>Damage:</strong> <span class="moss-damage-value">${strikes}</span> Strike${strikes === 1 ? "" : "s"}</p><p class="moss-explode-history"><small>Explosion rolls: ${prior.join(", ")} — chain ends.</small></p></div>`;
      flavor = flavor.replace(/<div class="moss-explode-control"[\s\S]*?<\/div>/, replacement);
      await message.update({flavor});
      return;
    }

    const wrap = event.currentTarget.closest(".moss-roll-decision");
    if (!wrap) return;
    const actor = await fromUuid(wrap.dataset.actorUuid);
    if (!actor) return ui.notifications.warn("Could not find the actor for this roll.");
    if (!game.user.isGM && !actor.isOwner) return ui.notifications.warn("You do not control this Adventurer.");
    const label = wrap.dataset.label || "Roll";
    let result = Number(wrap.dataset.result ?? 0);
    const target = Number(wrap.dataset.target ?? 3);
    let flavor = String(message.flavor ?? "");

    if (action === "accept-failure") {
      const award = await mossAwardFailureKarma(actor, label);
      const note = award.limited ? " Failure accepted; this round's failure Karma was already claimed." : ` Failure accepted; gained ${award.awarded} Karma.`;
      const resolved = `<div class="moss-roll-decision resolved"><p><strong>Failure accepted.</strong>${note}</p></div>`;
      flavor = flavor.replace(/<div class="moss-roll-decision"[\s\S]*?<\/div>/, resolved);
      await message.update({flavor});
      return;
    }

    if (action === "use-karma") {
      if (result === 1) return ui.notifications.warn("A natural 1 cannot be improved with Karma.");
      if (mossKarmaBlocked(actor)) return ui.notifications.warn("Karma cannot be used on this roll right now.");
      const karma = Number(actor.system?.karma ?? 0);
      if (karma < 1) return ui.notifications.warn("No Karma available.");
      await actor.update({"system.karma":karma-1});
      const wasSuccess = result !== 1 && result >= target;
      result += 1;
      const nowSuccess = result !== 1 && result >= target;
      const outcome = label === "Attack" && !wasSuccess && nowSuccess ? await mossRecoveredAttackOutcome(actor,message,result) : null;
      flavor = mossReplaceDecisionFlavor(flavor, actor, label, result, target, ` 1 Karma spent.`,outcome);
      await message.update({flavor});
      if (label === "Attack" && !wasSuccess && nowSuccess) {
        const damageTargetUuid = message.getFlag?.(SYSTEM_ID, "attackTargetTokenUuid") ?? "";
        if (damageTargetUuid) await mossRequestStrikeDamage(damageTargetUuid, outcome?.strikes ?? 1);
      }
      ui.notifications.info(`${actor.name} spends 1 Karma. Result increased to ${result}.`);
      return;
    }

    if (action === "use-hero") {
      if (mossHeroDiceBlocked(actor)) return ui.notifications.warn("Hero Dice cannot be used right now.");
      const hero = Number(actor.system?.heroDice ?? 0);
      if (hero < 1) return ui.notifications.warn("No Hero Dice available.");
      await actor.update({"system.heroDice":hero-1});
      const reroll = await (new Roll("1d6")).evaluate();
      void showSupplemental3DRoll(reroll);
      result = Number(reroll.total);
      const outcome = label === "Attack" && result !== 1 && result >= target ? await mossRecoveredAttackOutcome(actor,message,result) : null;
      flavor = mossReplaceDecisionFlavor(flavor, actor, label, result, target, ` Hero Die spent; rerolled to ${result}.`,outcome);
      await message.update({flavor});
      if (label === "Attack" && result !== 1 && result >= target) {
        const damageTargetUuid = message.getFlag?.(SYSTEM_ID, "attackTargetTokenUuid") ?? "";
        if (damageTargetUuid) await mossRequestStrikeDamage(damageTargetUuid, outcome?.strikes ?? 1);
      }
    }
  }));
});



const WHISPER_STONES = {
  "": {
    "label": "— Choose Whisper Stone —",
    "description": "",
    "table": 0,
    "row": 0
  },
  "illusion": {
    "label": "Whisper Stone of Illusion",
    "table": 1,
    "row": 1,
    "description": "You are able to control light in such a way that allows you to create an illusion of your design. The illusion will last for one scene, but is not solid."
  },
  "whispers": {
    "label": "Whisper Stone of Whispers",
    "table": 1,
    "row": 2,
    "description": "The stone speaks to you directly with whispers in your mind. You cannot understand the words, but you can feel the emotions. The Rabble Rouser must reveal something important about the area you are currently in."
  },
  "majorWind": {
    "label": "Whisper Stone of Major Wind",
    "table": 1,
    "row": 3,
    "description": "Summon a huge gust of wind that blows back all normal and smaller sized creatures near you to a Far distance, causing them to tumble and fall. If a solid object is in their path, they take 2 damage."
  },
  "animating": {
    "label": "Whisper Stone of Animating",
    "table": 1,
    "row": 4,
    "description": "Gain control over several nearby stones to create a stone golem. The stone golem can perform one action with incredible strength then will collapse after a brief moment."
  },
  "terror": {
    "label": "Whisper Stone of Terror",
    "table": 1,
    "row": 5,
    "description": "A chosen enemy automatically fails all their predator rolls for the entirety of combat."
  },
  "mossSteed": {
    "label": "Whisper Stone of Moss Steed",
    "table": 1,
    "row": 6,
    "description": "Summon a creature large enough for one Critter to ride, be it bird, fish, or lizard, that is made entirely out of moss. Lasts for one day."
  },
  "scooting": {
    "label": "Whisper Stone of Scooting",
    "table": 2,
    "row": 1,
    "description": "The stone grows large enough for you and two others to comfortably sit on and hovers just above the ground. Using your thoughts, you can steer the stone at high speeds. Lasts for a scene."
  },
  "squelch": {
    "label": "Whisper Stone of Squelch",
    "table": 2,
    "row": 2,
    "description": "You activate the stone and throw it. Wherever it lands, all of the ground in its Near range becomes soft and wet, slowly swallowing those standing in it."
  },
  "arcing": {
    "label": "Whisper Stone of Arcing",
    "table": 2,
    "row": 3,
    "description": "A bolt of lightning shoots from your Whisper Stone and hits an enemy for 1 strike. The bolt will jump to any enemy near to the target, repeating the process so long as another enemy is near and dealing 1 strike each time. It will not strike the same enemy twice."
  },
  "waterBubble": {
    "label": "Whisper Stone of Water Bubble",
    "table": 2,
    "row": 4,
    "description": "You and up to a dozen others are encased in a water globe for up to 1 scene. The water automatically protects from all fire and can be rolled like a ball by the will of the caster. For the scene, everyone within the bubble can breathe normally.\n(Ref: Minstar’s Mage Bubble)"
  },
  "tracking": {
    "label": "Whisper Stone of Tracking",
    "table": 2,
    "row": 5,
    "description": "Pick a creature or Critter of your choosing, even if you've never seen them before. Ghostly images of them will be revealed to you, providing you a direct trail to their current location. The images last for a day."
  },
  "greenStorage": {
    "label": "Whisper Stone of Green Storage",
    "table": 2,
    "row": 6,
    "description": "You may place an object of your choice into a patch of moss. At any point after that, you may pull the item back out from any patch of moss in the world."
  },
  "lucky": {
    "label": "Whisper Stone of the Lucky",
    "table": 3,
    "row": 1,
    "description": "The user gains a Boon on every check in a scene.\n(Ref: Quinton’s Lucky Charm)"
  },
  "buoyancy": {
    "label": "Whisper Stone of Buoyancy",
    "table": 3,
    "row": 2,
    "description": "Cannot sink in liquid until the user deactivates the stone.\n(Ref: Flivindia’s Floating)"
  },
  "muddyMimicry": {
    "label": "Whisper Stone of Muddy Mimicry",
    "table": 3,
    "row": 3,
    "description": "Creates a mud replica of yourself or a party member. It has all of the copied critter's stats and abilities, but cannot use items, Karma, or Hero Dice. Lasts for one scene."
  },
  "stoneWarp": {
    "label": "Whisper Stone of Stone Warp",
    "table": 3,
    "row": 4,
    "description": "You create two connected portals large enough for one person at a time to fit through. The portals must be created on a stone surface, and last for only 1 scene unless you deactivate them early.\n(Ref: Abrax’s Mirror Walk)"
  },
  "calmingPresence": {
    "label": "Whisper Stone of Calming Presence",
    "table": 3,
    "row": 5,
    "description": "You can convince a wild animal of any size to stand down, help you, or leave. Lasts for one scene. Does not work on Hollow Eyes or Hollow Tongues."
  },
  "sanctuary": {
    "label": "Whisper Stone of Sanctuary",
    "table": 3,
    "row": 6,
    "description": "When activated and placed on the ground, the Whisper Stone will raise moss covered stones from the ground and form a shelter just big enough for you and your party."
  },
  "timeShift": {
    "label": "Whisper Stone of Time Shift",
    "table": 4,
    "row": 1,
    "description": "Time slows down for everyone but you. For the duration of a scene, you are able to move twice as fast and take double the actions."
  },
  "listening": {
    "label": "Whisper Stone of Listening",
    "table": 4,
    "row": 2,
    "description": "The Whisper Stone amplifies all sound. Holding it up to your ear will allow you to hear even the quietest of sounds from an extremely far distance. The amplified sounds will not hurt your ears. Lasts for a day.\n(Ref: Snagtooth’s Snoop)"
  },
  "haze": {
    "label": "Whisper Stone of Haze",
    "table": 4,
    "row": 3,
    "description": "Spores and pollen spew uncontrollably from all surrounding plants and fungi, creating a thick haze that effects only your enemies. For the remainder of the scene, all of your attacks roll with an additional Boon, and your enemies attack with a Bane."
  },
  "reflection": {
    "label": "Whisper Stone of Reflection",
    "table": 4,
    "row": 4,
    "description": "Small stones float and rapidly spin around you, blocking all Ranged Attacks for the scene unless the attacker rolls a 6.\n(Ref: Razduk’s Missile Repellent)"
  },
  "spokenPersuasion": {
    "label": "Whisper Stone of Persuasion",
    "table": 4,
    "row": 5,
    "description": "A creature of your choosing will be overcome by the Green Voice's presence. For three questions, they are unable to lie.\n(Ref: Abozium's Hypnotize)"
  },
  "mossWalk": {
    "label": "Whisper Stone of Moss Walk",
    "table": 4,
    "row": 6,
    "description": "If you touch a patch of moss with any part of your body, you are able to become one with it and travel to wherever the moss is connected. Lasts for one scene."
  },
  "frozenTime": {
    "label": "Whisper Stone of Frozen Time",
    "table": 5,
    "row": 1,
    "description": "A creature or object is frozen in time and space and cannot be interacted with. This effect lasts for the scene or about 10 minutes.\n(Ref: Vaspin’s Void Lock)"
  },
  "binding": {
    "label": "Whisper Stone of Binding",
    "table": 5,
    "row": 2,
    "description": "An unbreakable vine links two beings together. They cannot move more than 10’ apart for up to a day unless one dies."
  },
  "flight": {
    "label": "Whisper Stone of Flight",
    "table": 5,
    "row": 3,
    "description": "For one scene, you have wings and the ability to fly."
  },
  "frozenFloor": {
    "label": "Whisper Stone of Frozen Floor",
    "table": 5,
    "row": 4,
    "description": "Instantly freezes the ground in a small to large area of your choosing that creates a solid sheet of ice. This only effects enemies, and they must roll 4+ on 1d6 before performing any action each turn. Failing the roll will result in them slipping and spending the turn getting back to their feet."
  },
  "parasiticSwarm": {
    "label": "Whisper Stone of Parasitic Swarm",
    "table": 5,
    "row": 5,
    "description": "Fleas, ticks, mites, oh my! Summon a massive swarm of flesh-eating parasites that envelop your foes. Enemies must roll 6+ on 1d6 per turn, taking 1 strike per failed save. The swarm lasts until all enemies are defeated but will stop attacking individual enemies as they make successful saves."
  },
  "favoredLight": {
    "label": "Whisper Stone of Favored Light",
    "table": 5,
    "row": 6,
    "description": "You can bend light in such a way that it makes you completely invisible. Lasts for one scene."
  },
  "open": {
    "label": "Whisper Stone of Removal",
    "table": 6,
    "row": 1,
    "description": "Any mechanical locking mechanism completely fades away from existence."
  },
  "vision": {
    "label": "Whisper Stone of Vision",
    "table": 6,
    "row": 2,
    "description": "For one scene, you are able to see through walls and other objects as though they were not there."
  },
  "mossHorde": {
    "label": "Whisper Stone of Moss Horde",
    "table": 6,
    "row": 3,
    "description": "5 small moss creatures rise up from the ground and attack foes at your command. These creatures can be hit on anything but a 1, and only have 1 Strike, as well as no Boons or Banes to anything. When the scene ends, they will collapse and become regular moss."
  },
  "protection": {
    "label": "Whisper Stone of Protection",
    "table": 6,
    "row": 4,
    "description": "Small stones rise from the ground and swarm around every party member, providing protection. On a failed Armor Save, the stones will take the hit instead and fall to the ground in defeat. Lasts for a scene or until you are hit, whichever comes first."
  },
  "healing": {
    "label": "Whisper Stone of Healing",
    "table": 6,
    "row": 5,
    "description": "Every party member restores 1 strike. If anyone is currently suffering from Poison, it is removed as well."
  },
  "root": {
    "label": "Whisper Stone of the Root",
    "table": 6,
    "row": 6,
    "description": "Moss covered roots rapidly grow from the ground and protrude through any flooring material, grabbing up to 6 nearby targets and holding them in place. Those trapped will need to roll a 6 to break free.\n(Ref: Sabbat’s Spinner)"
  }
};

// Beneficial Whisper Stones whose effect may be directed at the user or one targeted allied Adventurer.
// No target means self; exactly one allied Adventurer target means that ally. Party-wide stones remain party-wide.
const TARGETABLE_BENEFICIAL_WHISPER_STONES = new Set([
  "lucky", "buoyancy", "timeShift", "listening", "reflection", "flight", "favoredLight", "vision", "mossWalk"
]);

const CORRUPTED_POWERS = {
  "": {
    "label": "— Choose Corrupted Power —",
    "description": ""
  },
  "loathingLight": {
    "label": "The Loathing of the Light",
    "description": "You control the light itself, bending it to your will. You can create light so bright that you burn the eyes of others or remove it entirely so that there is nothing but darkness. Make it seem as though the shadows are alive. Warp the light around you to make yourself invisible or even create entire illusions for others to see! If you control the light, then you also control the darkness."
  },
  "howlingHeavens": {
    "label": "The Howling of the Heavens",
    "description": "The weather is yours to command. Create rain to flood an entire room or freezing temperatures to cripple your enemies. Summon tornados to demolish defense walls and lightning storms to smite those who oppose you! The size and intensity of your weather control is up to you, with larger and more powerful weather patterns requiring more difficult rolls."
  },
  "tormentTime": {
    "label": "The Torment of Time",
    "description": "Even time itself bends to the power of Stone. You can force something, or someone, to rapidly age to the point of decaying. Undo actions and events. Reverse wounds. Look to the past, or future, and listen to the voices of old and those to come."
  },
  "lamentLoam": {
    "label": "The Lament of the Loam",
    "description": "The soil beneath you is at your mercy. Create tunnels and holes in nearly an instant. Bury your foes alive, trap their feet so they can’t move. Raise pillars of dirt that come crashing down. Create massive landslides or simply hide your tracks!"
  },
  "grievingGreen": {
    "label": "The Grieving of the Green",
    "description": "Plant life bends to your will. Make it grow rapidly or bend, twist, and form to your command. Walls of thorns can protect you, vine bridges reach new areas, and roots can choke those who oppose you. Remember, there are often roots in the ground we cannot see. Take hold of them and use them to your advantage. Be warned. Such corrupted power will most likely take its toll on the plant and kill it soon after."
  },
  "silenceUnmaking": {
    "label": "The Silence of the Unmaking",
    "description": "You have the power to unmake that which was taken from the natural world and made into something else. You cannot unmake a tree, alive or dead, but you can unmake the bridge it was turned into."
  }
};

// GM-selected Corrupted Whisper Stone item catalog. These are not random rewards.
const CORRUPTED_WHISPER_STONES = CORRUPTED_POWERS;

const SAMMICHES = {
  "": {
    "label": "— Choose Sammich —",
    "description": "",
    "table": 0,
    "row": 0
  },
  "mossHoagie": {
    "label": "Moss Hoagie",
    "table": 1,
    "row": 1,
    "description": "Bad terrain means nothing to you. No matter how bad it gets, you can always move at normal speed. If you’re in a forest or woodsy area and moss is present, you can move twice as fast."
  },
  "deepFriedDelight": {
    "label": "Deep Fried Delight",
    "table": 1,
    "row": 2,
    "description": "Once per encounter you may belch at the top of your lungs as though it were a war cry. Each enemy that fails to roll a 4+ on 1d6 cannot take any actions for that round."
  },
  "bugSammich": {
    "label": "Bug Sammich",
    "table": 1,
    "row": 3,
    "description": "Grants a Boon to a single thing of your choice except for Armor or Miraculous Saves."
  },
  "pepperPanini": {
    "label": "Pepper Panini",
    "table": 1,
    "row": 4,
    "description": "If in melee range, you can use your action to bite an enemy without having to roll. The enemy must roll a 6 on 1d6 to not lose a strike from being burned."
  },
  "gyro": {
    "label": "Gyro",
    "table": 1,
    "row": 5,
    "description": "You can turn 3 Karma into 1 Hero Die."
  },
  "champion": {
    "label": "Champion Sammich",
    "table": 1,
    "row": 6,
    "description": "Gain a Boon to Miraculous Saves."
  },
  "habenero": {
    "label": "Hollerin’ Habenero Hoagie",
    "table": 2,
    "row": 1,
    "description": "You can take an extra attack action in combat each turn, but must roll 1d6 when doing so. Rolling a 1 will result in 1 strike to yourself."
  },
  "iceCream": {
    "label": "Ice Cream Sammich",
    "table": 2,
    "row": 2,
    "description": "Get 3 extra Hero Dice. If you do not use them by the end of the day, they are gone."
  },
  "egg": {
    "label": "Egg Sammich",
    "table": 2,
    "row": 3,
    "description": "Gain +2 strikes for the day."
  },
  "fruitSando": {
    "label": "Fruit Sando",
    "table": 2,
    "row": 4,
    "description": "Gain +1 Karma on failures."
  },
  "fish": {
    "label": "Fish Sammich",
    "table": 2,
    "row": 5,
    "description": "You can speak with aquatic creatures."
  },
  "pbj": {
    "label": "Peanut Butter and Jelly",
    "table": 2,
    "row": 6,
    "description": "Any Hero Dice you spend this day are returned the next day."
  },
  "ghostPepper": {
    "label": "Ghost Pepper Stack",
    "table": 3,
    "row": 1,
    "description": "Your attacks always hit, but you cannot be healed until the following day. This means you will recover no strikes your first night of resting after eating this Sammich."
  },
  "mushroomMelt": {
    "label": "Mushroom Melt",
    "table": 3,
    "row": 2,
    "description": "Once per encounter, you can burp a cloud of spores. For that round, enemies in melee range of you will all attack with a Bane, as well as any enemy making a Ranged Attack against you."
  },
  "froggyFlatbread": {
    "label": "Froggy Flatbread",
    "table": 3,
    "row": 3,
    "description": "You are immune to Poison for the day."
  },
  "sneakySlider": {
    "label": "Sneaky Slider",
    "table": 3,
    "row": 4,
    "description": "Gain a Boon to all stealth tasks."
  },
  "cloverClub": {
    "label": "Clover Club",
    "table": 3,
    "row": 5,
    "description": "Your crits now confirm on 5+"
  },
  "mysteryMeat": {
    "label": "Mystery Meat",
    "table": 3,
    "row": 6,
    "description": "Grants the effects of 2 random sammiches (roll to determine). Effects are determined on consumption."
  }
};

const TINKER_TOOLS = {
  "": {
    "label": "— Choose Tinker Tool —",
    "description": "",
    "tier": 1,
    "row": 0
  },
  "gardenTool": {
    "label": "Common Garden Tool",
    "tier": 1,
    "row": 1,
    "description": "Player can choose what type of gardening tool they get."
  },
  "springBoots": {
    "label": "Spring Boots",
    "tier": 1,
    "row": 2,
    "description": "They’re boots with springs! You can now “jump good”."
  },
  "ghillieSuit": {
    "label": "Ghillie Suit",
    "tier": 1,
    "row": 3,
    "description": "A ghillie suit that helps you blend in with 1 environment of your choice."
  },
  "multiTool": {
    "label": "Multi-Tool",
    "tier": 1,
    "row": 4,
    "description": "Can be used for a multitude of handy things, including cutting through metal."
  },
  "climbingGauntlets": {
    "label": "Climbing Gauntlets",
    "tier": 1,
    "row": 5,
    "description": "Climbing becomes easier. Surfaces that were otherwise not able to be climbed now can be!"
  },
  "windupHeadlamp": {
    "label": "Windup Headlamp",
    "tier": 1,
    "row": 6,
    "description": "Use the crank to charge up your headlamp and light up an area for a few minutes."
  },
  "moonberryMarker": {
    "label": "Moonberry Marker",
    "tier": 2,
    "row": 1,
    "description": "A marker that uses moonberries as ink. The markings left behind will glow brightly in the dark."
  },
  "extendoStaff": {
    "label": "Extendo-Staff",
    "tier": 2,
    "row": 2,
    "description": "A metal staff that collapses to the size of your forearm and extends to the length of your body height."
  },
  "grappleHookGun": {
    "label": "Grapple Hook Gun",
    "tier": 2,
    "row": 3,
    "description": "Launch a grappling hook to a location of your choice. Includes rope!"
  },
  "firestarter": {
    "label": "Firestarter",
    "tier": 2,
    "row": 4,
    "description": "Tools for starting a fire almost anywhere so long as you have a few seconds to do so."
  },
  "bigStank": {
    "label": "Big Stank",
    "tier": 2,
    "row": 5,
    "description": "A jar of something questionable that stinks to high heaven. You wear it at all times. Your friends don’t appreciate it, but large animals will spit you out if they try to eat you."
  },
  "diverHelmet": {
    "label": "Diver Helmet",
    "tier": 2,
    "row": 6,
    "description": "A very heavy, and very solid metal helmet that encases your entire head. Allows for extended time underwater."
  },
  "glider": {
    "label": "Glider",
    "tier": 3,
    "row": 1,
    "description": "A backpack styled contraption with collapsible wings that let you glide long distances."
  },
  "bigMagnet": {
    "label": "Big Magnet",
    "tier": 3,
    "row": 2,
    "description": "An incredibly strong magnet. You can even reverse the polarity!"
  },
  "moltedCloak": {
    "label": "Molted Cloak",
    "tier": 3,
    "row": 3,
    "description": "This cloak of snakeskin makes snakes ignore you, assuming you don’t attack them."
  },
  "netLauncher": {
    "label": "Net Launcher",
    "tier": 3,
    "row": 4,
    "description": "Fires a large net made of spider web. You can reuse the net if it doesn’t get ruined."
  },
  "sapLauncher": {
    "label": "Sap Launcher",
    "tier": 3,
    "row": 5,
    "description": "Fires a large glob of extremely sticky sap that hardens over time. Includes tools to tap a tree for more sap."
  },
  "windupDecoy": {
    "label": "Windup Decoy",
    "tier": 3,
    "row": 6,
    "description": "Can be used to lure out or fool larger prey."
  }
};

const SPECIES = {
  "": { label: "— Choose Species —", abilities: "" },
  squirrel: { label: "Squirrel", abilities: `Perfect Landing — Voluntary falls cause no damage; if pushed or knocked from a harmful height, take 1 Strike only on a roll of 1.\n\nExpert Climber — Boon to climbing. Using all four limbs, you can move across walls and ceilings.\n\nCaches and Stashes — Automatically spot most hidden compartments, traps, and doors; sophisticated hiding places may require a Boon roll.` },
  mouse: { label: "Mouse", abilities: `Forager — On the party's daily Supplies roll, you always bring back something useful even if no Supply is found.\n\nTiny — Squeeze into places most cannot and gain a Boon to hiding.\n\nSilver Tongue — Gain a Boon to non-intimidating speech checks.` },
  hedgehog: { label: "Hedgehog", abilities: `Sharp Defense — Once per combat, after a successful Armor Save against a melee attack, deal 1 Strike to the attacker.\n\nGrapple Free — Roll with a Boon when an enemy grapples you. On a 6, also deal 1 Strike to that enemy.` },
  otter: { label: "Otter", abilities: `Aquatic Aspirations — Boon to swimming and difficult non-combat underwater tasks; you can hold your breath for a very long time.\n\nUnderwater Movement — While fully submerged, Armor Saves roll with a Boon.\n\nNatural Engineer — Outside combat, improvise a makeshift device from surrounding objects. If the RR approves, roll 2d6 and succeed on 4+; on failure you cannot retry that scene.` },
  badger: { label: "Badger", abilities: `Honey Badger Don't Care — Boost Predator Rating by +1 die.\n\nBeefy — Gain +1 maximum Strike.\n\nStrong — Boon to strength-related tasks.`, strikeBonus: 1, predatorBonus: 1 },
  mole: { label: "Mole", abilities: `Burrow — Boon to digging; you dig much faster than most and can burrow underground.\n\nBlind Sense — Darkness does not hinder you.\n\nArt of the Sniff — Detect poisonous food, plants and foul water. Stealth cannot surprise you; against a sudden attack based on speed, roll 4+ on 1d6 to avoid surprise.` },
  hare: { label: "Hare", abilities: `Lucky Rabbit Feet — Miraculous Saves roll with a Boon.\n\nBig Eared — Exceptional hearing lets you detect Hollow Tongue whispers early and distinguish a Hollow Tongue from a Whisper Stone.` },
  stoat: { label: "Stoat", abilities: `Slippery — Roll 4+ to escape a bad situation such as a grapple; this takes no action, though it cannot negate a combat hit.\n\nWar Dance — Once per combat, if not surprised, add +2 Boons to the party Predator Roll. You may decide after the roll.\n\nVictory Dance — After landing a killing blow, your next attack gains an extra Boon.` }
};

const PATHS = {
  "": { label: "— Choose Adventurer Path —", strikes: 3, armor: 6, miraculous: 6, predator: 1, abilities: "" },
  shieldBearer: { label: "Warrior — Shield Bearer", strikes: 3, armor: 5, miraculous: 6, predator: 2, abilities: `Unmovable — You can only use melee attacks; they ignore all Banes. Your melee attacks cannot crit, but a rolled 6 gives +1 Karma.\n\nExtra Defense — With a shield, Armor Saves gain a Boon; a 6 deals 1 Strike to the attacker only if the attacker was in melee range.\n\nShield Expertise — Once per scene, your shield can absorb 1 Strike from a failed Armor Save for you or a close ally.\n\nIntercept — When an adjacent ally is attacked, you may make the Armor Save for them, using your own Karma. Unlimited uses per round.\n\nStaying Alive — Miraculous Saves gain a Boon when you can use your intact shield in the process.\n\nNot Today! — Once per scene as a free action, shield yourself or a close ally from all attack damage for a round, destroying the shield. May be declared after damage is rolled, including suitable area or cleave attacks. Spend 5 Karma to prevent the break; otherwise reflect the absorbed damage to the attacker. A broken shield disables Extra Defense, Shield Expertise and Staying Alive.` },
  barbarian: { label: "Warrior — Barbarian", strikes: 4, armor: 5, miraculous: 5, predator: 3, abilities: `Large Weapon — Two-handed large weapons crit on 5–6.\n\nEverything is a Weapon — Melee attacks with weapons, or other two-handed objects, roll with a Boon.\n\nToo Angry to Die — When you would lose your last Strike, roll 1d6. On a 6, ignore the hit and immediately attack back.\n\nBloodlust — After a killing blow, if another adjacent enemy has not been attacked by you this turn, make another attack. If it hits, it is automatically a crit and can confirm normally.` },
  hollowTongueHunter: { label: "Warrior — Hollow Hunter", strikes: 3, armor: 5, miraculous: 5, predator: 2, abilities: `Polearm Expert — Polearm attacks gain 1 Boon and extra reach. You can intercept an approaching enemy and make a free attack when one tries to leave; on a hit, it cannot move away.\n\nNimble — Gain an additional Boon when a Miraculous Save can be performed by jumping.\n\nJump — Leap out of reach until your next turn, then crash onto a Near or Far enemy. The landing automatically hits for a crit and counts as your movement and attack.\n\nLegendary — When fighting The Hollow, gain a Boon to melee attacks, Armor Saves and Miraculous Saves; add two Boons to the party Predator Roll.\n\nMade for This — When fighting The Hollow, retain access to your Predator Ability regardless of the Predator Roll.` },
  scholar: { label: "Student — Scholar", strikes: 3, armor: 6, miraculous: 5, predator: 1, abilities: `Tactician — You may use Karma on the Predator Roll, but must use your own Predator Rating for it.\n\nWhisper Stone Enthusiast — Identify Whisper Stones immediately.\n\nCollector — Start with 3 random Whisper Stones and gain a random one when visiting a Tier 2 or Tier 3 Safe Zone.\n\nI Read the Manual — When using a Whisper Stone, roll 1d6. On a 6 it is not consumed.` },
  priest: { label: "Student — Priest", strikes: 3, armor: 6, miraculous: 4, predator: 2, abilities: `I Believe in Miracles — You may perform Miracles using the core EZD6 rules.\n\nEssential Tools of the Faith — You have 2 special Whisper Stones that recharge each night with random effects. When revealed, you may reroll the effect once and keep the preferred result.\n\nFear No Evil — Gain +2 Boons to your Predator Roll against Hollow Tongues.\n\nRighteous Fury — When fighting The Hollow, you may use Karma regardless of the Predator Roll.` },
  corrupted: { label: "Student — Corrupted", strikes: 5, armor: 6, miraculous: 6, predator: 5, abilities: `A Deal Made — Begin with one Corrupted Whisper Stone power as part of your nature.\n\nJust a Little More — You may spend Hero Dice to reroll 1s when using your Corrupted Whisper Stone, including multiple Hero Dice.\n\nNot the Same Critter — Consumables, healing, and temporary Strikes do not affect you. At the beginning of each day, roll 2d6, keep the lowest, and heal that many Strikes.\n\nDancing with the Devil — You may use Corrupted Whisper Stone casting for Armor and Miraculous Saves.\n\nOne With the Stone — Strike loss from Corrupted Whisper Stone casting is normal rather than permanent, but you still gain Flaws.\n\nA Deal Kept — At 0 Strikes, you become a Hollow Tongue and are no longer under player control.` },
  mossMedic: { label: "Healer — Moss Medic", strikes: 3, armor: 6, miraculous: 5, predator: 1, abilities: `Bag of Moss — 6 uses; with downtime between scenes, spend 1 use to heal 1 Strike. Refill at any Safe Zone.\n\nRegrowth — Each morning roll 1d6 and refill that many uses, to a maximum of 6.\n\nAbsorption — Spend 1 use to treat Poison at any stage. The effects remain for the day, but the target wakes cured next morning.\n\nPrayer — Once per day roll 1d6; on anything but 1, heal yourself and all allies in the scene for 1 Strike. Hero Dice may be used.\n\nEdible Healing — Spend three Moss uses to feed the party for one night when Supplies are exhausted.` },
  combatMedic: { label: "Healer — Combat Medic", strikes: 3, armor: 6, miraculous: 6, predator: 1, abilities: `Med Kit — 6 uses, each healing 1 Strike. With a few minutes between scenes, heal as often as you have uses. Refill at Tier 2 or 3 Safe Zones.\n\nRapid Bandage — In combat, heal 1 Strike each round by using your attack action and 1 kit use.\n\nAntidote — Outside combat, cure Poison by healing the afflicted critter to full; if already full, this costs 1 kit use.\n\nSurprise Supplies — Once per enemy, trade a confirmed crit for +1 Med Kit use instead of extra damage.` },
  harvester: { label: "Healer — Harvester", strikes: 3, armor: 6, miraculous: 5, predator: 3, abilities: `Poison Kit — 6 uses. As a free action, coat a weapon for one hit; choose to inflict a Bane to all enemy actions or deal +1 Strike. Ranged misses consume the use.\n\nTools of the Trade — After encounters, harvest parts for +2 Boons to offense or defense. Harvested tools break if any die rolls 1, though the action can still succeed.\n\nBlood for Blood — Consume a harvest to heal 1 Strike for yourself or an ally.\n\nYou Don't Need That Anymore — After defeating a poison-capable enemy, consume the harvest and roll 2d6 keep lowest to refill the Poison Kit by that amount.\n\nPoison Removal — Outside combat, after the target fails a Poison Save, make your own Poison Save on their behalf (including yourself). Poison is removed either way and you gain +1 kit use; on failure, the target also loses 1 Strike.\n\nQuestionable Ethics — Your Predator Rating rolls with two Boons against other Critters.` },
  reptileRider: { label: "Wanderer — Reptile Rider", strikes: 3, armor: 5, miraculous: 5, predator: 2, abilities: `Trusted Companion — You have a rideable reptile with 3 Strikes. It shares your attack action and rolls reptile actions, including bites, with a Boon. Choose a special reptile ability with the RR.\n\nRanger Training — Boon to ranged attacks.\n\nMounted Calvary — While mounted and shooting, crit and crit-confirm on 5+.\n\nScary Scales — While mounted, add 1 Boon to the party Predator Rating.\n\nSaddle Bags — Each Safe Zone provides 2 additional Supplies for the journey.\n\nEvasive Maneuvers — While mounted, once per round reroll a 1 on an Armor Save without a Hero Die.\n\nBonded — When dismounted, your reptile uses your Armor and Miraculous Save ratings. You both move independently, but only one of you takes the attack action.` },
  swarmMaster: { label: "Wanderer — Swarm Master", strikes: 4, armor: 5, miraculous: 5, predator: 2, abilities: `Scrappy — Boon to melee attacks using your bare paws.\n\nThe Swarm — Control a swarm of small bugs. It has no actions, Strikes, or Armor of its own and works in tandem with you.\n\nBug-Fu — Make one extra melee attack in combat; it only hits on 6 and may confirm crits.\n\nFist of Fury — Once per combat roll 3d6 as three separate attacks. Each successful die deals 1 Strike; Karma and crit confirmation apply to each die individually.\n\nSwarm Strike — Send the swarm as a normal ranged attack: 1d6, cannot crit.\n\nTandem Troubles — Armor Saves have a Bane against cleaving and area attacks.` },
  frogTosser: { label: "Wanderer — Frog Tosser", strikes: 3, armor: 5, miraculous: 5, predator: 2, abilities: `Traveler — Choose a Boon to either melee or ranged attacks.\n\nFrog Friend — You have a pet frog that understands basic commands.\n\nThe Way of the Frog — Gain an extra Inclination or one Boon of your choice; explain how the frog grants it.\n\nPester — Attach the frog to a single enemy without using your attack action; only its attacks against you gain a Bane. Cannot combine with Expose.\n\nExpose — Attach the frog to an enemy without using your attack action; only your attacks against that target crit and confirm on 5+. Cannot combine with Pester.\n\nSacrifice — After you or an ally fails an Armor Save, your frog may take the blow and deal 1 Strike to the attacker; the frog is knocked out for the rest of the scene.` }
};

const INCLINATIONS = {
  "": { label: "— Choose Inclination —", rules: "" },
  meleeTraining: { label: "Melee Training", rules: "Boon to melee attacks. This does not stack with other melee Boons." },
  rangedTraining: { label: "Ranged Training", rules: "Boon to ranged attacks. This does not stack with other ranged Boons." },
  mossPack: { label: "Moss Pack", rules: "Start the session with 6 Karma instead of 3." },
  squirrelyInspiration: { label: "Squirrely Inspiration", rules: "You can only be knocked prone by a crit, and you have a 4+ Miraculous Save when falling." },
  salescritter: { label: "Salescritter", rules: "Boon to social checks involving lying or deceit." },
  familiarScents: { label: "Familiar Scents", rules: "Choose a group of creatures. They will not harm you unless provoked." },
  mossTouched: { label: "Moss Touched", rules: "Start with 2 Hero Dice instead of 1." },
  mossGiver: { label: "Moss Giver", rules: "You can share your Karma with anyone you can see." },
  lockpicking: { label: "Lockpicking", rules: "With lockpicking tools, normal mechanical locks always open. Roll 1d6 for how long it takes; lower is slower. Start with 3 lockpicks; a 1 breaks one." },
  snakeInTheGrass: { label: "Snake in the Grass", rules: "Boon to hiding and moving around unseen." },
  quickPaws: { label: "Quick Paws", rules: "Given the opportunity, steal small objects unnoticed unless you roll a 1." },
  highStrung: { label: "High Strung", rules: "After a trap triggers, roll with a Boon to avoid its consequences. If an ambush leaves you Surprised, your Armor Saves have a Boon during the first round." },
  dumpsterDiver: { label: "Dumpster Diver", rules: "You sense nearby hidden treasure, though not necessarily its exact location." },
  sneakAttack: { label: "Sneak Attack", rules: "After successfully sneaking up on an enemy, automatically hit for a guaranteed crit; crit confirmations succeed on 5+." },
  motivator: { label: "Motivator", rules: "Use your combat action to give another player an additional Boon to an action of their choice." },
  chef: { label: "Chef", rules: "Start with 2 sammiches of your choice. At a Safe Zone, make a number of random sammiches equal to the Safe Zone Tier." },
  hollowTongueKiller: { label: "Hollow Killer", rules: "A rolled 6 against a Hollow counts as 2 Strikes and crits normally." },
  engineer: { label: "Engineer", rules: "Carry 2 Tinker Tools. For Tinker Tool acquisition, you may roll a Tier higher than the Safe Zone or roll twice." },
  predator: { label: "Predator", rules: "+1 Boon to your Predator Rating." },
  climber: { label: "Climber", rules: "Boon to climbing." },
  toughHide: { label: "Tough Hide", rules: "Gain +1 Strike." },
  lightSleeper: { label: "Light Sleeper", rules: "You can remain alert while sleeping, preventing sneak attacks." },
  poisonResistance: { label: "Poison Resistance", rules: "You can use Karma on Poison Saves." },
  biter: { label: "Biter", rules: "When grappled, bite the creature holding you as a free action; deal 1 Strike without rolling." },
  meleeSpecialist: { label: "Melee Specialist", rules: "Melee attacks crit on 5+." },
  rangedSpecialist: { label: "Ranged Specialist", rules: "Ranged attacks crit on 5+." },
  possumTricks: { label: "Possum Tricks", rules: "If you are the last one standing, pretend to be dead on 5+ to trick predators into leaving you alone. Karma may be used." },
  evenTrade: { label: "Even Trade", rules: "Take a Boon on an action in exchange for a Bane on the next action in the same scene. No further Boon until the owed Bane has been rolled." },
  allInTheVibes: { label: "All in the Vibes", rules: "Roll 4+ on 1d6 to identify a Whisper Stone. Karma may be used, but you may only roll once." },
  scarred: { label: "Scarred", rules: "Gain +1 Boon to any two action types of your choice; these Boons can stack. You are permanently unable to use Karma on your rolls." },
  strongEyes: { label: "Strong Eyes", rules: "Protect your eyes from blinding effects such as dirt or bright light on anything but a 1." },
  trainedNose: { label: "Trained Nose", rules: "With a sniff, tell whether food or a plant is poisonous." },
  combatTested: { label: "Combat Tested", rules: "Enemies need 4+ to hit you instead of the normal 3+." },
  callOfTheWild: { label: "Call of the Wild", rules: "In the wilderness, imitate a large animal’s cry and roll 1d6. Higher rolls mean faster arrival. In combat the animal attacks your enemies first; escape before it turns on you." },
  greensFavored: { label: "The Green's Favored", rules: "Boon to Miraculous Saves, including Poison Saves (which still prohibit Hero Dice and normally prohibit Karma)." },
  agile: { label: "Agile", rules: "Boon to precarious actions such as balancing, catching a ledge, or staying upright on unstable ground." }
};

const PREDATOR_ABILITIES = {
  "": { label: "— Choose Predator Ability —", rules: "" },
  unpredictableCritter: { label: "Unpredictable Critter", rules: "You may also choose the Unpredictable Critter option, in which case you will roll a random Predator Ability at the start of each encounter." },
  meatEater: { label: "Meat Eater", rules: "When landing the finishing blow with a Melee Attack, restore 1 strike. Can only work once per combat scene." },
  durable: { label: "Durable", rules: "+1 Temporary Strike. Can only be triggered once per combat scene." },
  taunt: { label: "Taunt", rules: "An enemy of your choice must attack you first with the most dangerous attack they have available that turn. If the enemy has multiple attacks, then those may hit players directly Next to you. If no players are next to you, then all attacks will focus on you." },
  stoneTouched: { label: "Stone Touched", rules: "If you are carrying any Whisper Stones, a random one will activate. This will not consume the Whisper Stone's charge, and it can only happen once per combat." },
  distract: { label: "Distract", rules: "You can negate an enemy’s confirmed crits at the cost of 1 Karma for each crit confirmed. This is a free action and can be used whenever and however many times you want in the round, but it only works on one enemy per round." },
  rideEmCowboy: { label: "Ride 'em, Cowboy", rules: "If the enemy is Near and larger than you, you can automatically climb and mount them and the enemy will roll as though they are grappled. Your attacks on the creature you mounted will have an additional Boon. If you are thrown off, you must perform an Armor Save." },
  predatorPanic: { label: "Predator Panic", rules: "When you lose the Predator Roll, you become panicked. Your movement speed is doubled and you receive a Boon to avoiding grapples and Ranged Attacks." },
  counterAttack: { label: "Counter-Attack", rules: "Once per round on a successful Armor Save, you can make an attack in retaliation." },
  defiant: { label: "Defiant", rules: "When you are on your last strike, add 1 Boon to your Armor Save." },
  berserker: { label: "Berserker", rules: "When you are on your last strike, all successful attacks now deal 2 strikes." },
  takingYouWithMe: { label: "Taking You With Me", rules: "If you are brought to 0 strikes, you keep on fighting so long as you keep winning the Predator Roll. If you fail the Predator Roll, you are dead. If you’re still at 0 Strikes when combat ends, you die." },
  rally: { label: "Rally", rules: "Gain a Boon to the next Predator Roll, and an additional Boon for each ally adjacent to you when the round ends." },
  analyzer: { label: "Analyzer", rules: "When you use this ability, you can opt to assess the enemy instead of attacking. You or a player of your choice will gain a Boon to their crit confirms. This cannot stack with itself, but will stack with other inclinations." },
  letErRip: { label: "Let 'er Rip!", rules: "You release a pungent odor. Enemies will only target you if no other target is available for that round." },
  closeTheGap: { label: "Close the Gap", rules: "You rush to your enemy. If they are in Far range, you may close the distance for free, even if there is rough terrain. When using this ability to close the distance, you will gain two Boons on your first attack against that enemy." },
  eyeForAnEye: { label: "Eye for an Eye", rules: "Whenever you take damage, the creature attacking you also takes 1 damage." },
  brutalPaws: { label: "Brutal Paws", rules: "After landing a hit on an enemy, you may attack another enemy that is Next to you. You can keep doing this once per enemy as long as the previous attack hits. Missing an attack will stop the chain." },
  crouchingCritter: { label: "Crouching Critter, Hidden Predator", rules: "If you fail the Predator Roll, your next successful attack is a guaranteed crit and crit confirms roll with a Boon. Works once per failed Predator Roll." }
};




// v1.2.0 — Moss & Stone side-based Combat Tracker / Predator initiative
function mossCombatSide(combatant) {
  const type = combatant?.actor?.type;
  if (type === "adventurer") return "adventurer";
  if (type === "enemy") return "enemy";
  return "other";
}

function mossCombatSideLabel(side) {
  return side === "adventurer" ? "ADVENTURERS" : side === "enemy" ? "ENEMIES" : "OTHER";
}

function mossCombatReady(combatant, combat) {
  if (!combatant || !combat) return false;
  return Number(combatant.getFlag?.(SYSTEM_ID, "actedRound") ?? 0) !== Number(combat.round ?? 0);
}

async function mossApplyCombatSideOrder(combat, state, pcResult, enemyResult) {
  if (!combat) return;
  // v1.7.0: Adventurers always act first. Predator determines the round's
  // permissions/penalties, not initiative order.
  const firstSide = "adventurer";
  const secondSide = "enemy";
  const round = Math.max(1, Number(combat.round ?? 1));

  const updates = [];
  for (const c of combat.combatants ?? []) {
    const side = mossCombatSide(c);
    let initiative = 0;
    if (side === firstSide) initiative = 20;
    else if (side === secondSide) initiative = 10;
    updates.push({_id:c.id, initiative, [`flags.${SYSTEM_ID}.actedRound`]:0});
  }
  if (updates.length) await combat.updateEmbeddedDocuments("Combatant", updates);

  await combat.update({
    turn: 0,
    [`flags.${SYSTEM_ID}.sideCombat`]: true,
    [`flags.${SYSTEM_ID}.firstSide`]: firstSide,
    [`flags.${SYSTEM_ID}.activeSide`]: firstSide,
    [`flags.${SYSTEM_ID}.predatorState`]: state,
    [`flags.${SYSTEM_ID}.playerPredatorResult`]: Number(pcResult ?? 0),
    [`flags.${SYSTEM_ID}.enemyPredatorResult`]: Number(enemyResult ?? 0),
    [`flags.${SYSTEM_ID}.predatorResolvedRound`]: round
  });
}

async function mossEnsurePredatorRound(combat) {
  if (!game.user?.isGM || !combat?.started) return;
  const round = Math.max(1, Number(combat.round ?? 1));
  if (Number(combat.getFlag?.(SYSTEM_ID, "predatorResolvedRound") ?? 0) === round) return;
  if (combat.getFlag?.(SYSTEM_ID, "predatorResolving")) return;

  await combat.setFlag(SYSTEM_ID, "predatorResolving", true);
  try {
    const combatants = Array.from(combat.combatants ?? []);
    const adventurer = combatants.find(c => c.actor?.type === "adventurer")?.actor;
    const party = game.actors?.find(a => a.type === "party") ?? null;
    const controller = party ?? adventurer;
    if (!controller?.sheet?._resolvePredatorRound) {
      ui.notifications?.warn("Moss & Stone could not find a sheet to resolve the Predator Roll.");
      return;
    }
    await controller.sheet._resolvePredatorRound();
  } finally {
    await combat.unsetFlag(SYSTEM_ID, "predatorResolving");
  }
}

function mossCanEnemySurprise(combat) {
  if (!combat?.started || !game.user?.isGM) return false;
  const round = Number(combat.round ?? 1);
  const activeSide = combat.getFlag?.(SYSTEM_ID, "activeSide") || "adventurer";
  const firstSide = combat.getFlag?.(SYSTEM_ID, "firstSide") || "adventurer";
  if (activeSide !== "adventurer" || firstSide !== "adventurer") return false;

  // Surprise is only available before anyone has acted in the current round.
  return Array.from(combat.combatants ?? []).every(c =>
    c.isDefeated || Number(c.getFlag?.(SYSTEM_ID, "actedRound") ?? 0) !== round
  );
}

async function mossEnemySurprise(combat) {
  if (!game.user?.isGM || !mossCanEnemySurprise(combat)) {
    return ui.notifications?.warn("Enemy Surprise can only be used before anyone has acted this round.");
  }

  const updates = [];
  for (const c of combat.combatants ?? []) {
    const side = mossCombatSide(c);
    const initiative = side === "enemy" ? 20 : side === "adventurer" ? 10 : 0;
    updates.push({_id: c.id, initiative});
  }
  if (updates.length) await combat.updateEmbeddedDocuments("Combatant", updates);

  await combat.unsetFlag(SYSTEM_ID, "spotlightCombatantId");
  await combat.update({
    turn: 0,
    [`flags.${SYSTEM_ID}.firstSide`]: "enemy",
    [`flags.${SYSTEM_ID}.activeSide`]: "enemy",
    [`flags.${SYSTEM_ID}.enemySurpriseRound`]: Number(combat.round ?? 1)
  });

  ui.notifications?.info("Enemy Surprise! Enemies act first this round.");
  mossRefreshSpotlightTurnMarker(combat);
}

async function mossAdvanceSideIfComplete(combat) {
  if (!combat?.started) return;
  const activeSide = combat.getFlag(SYSTEM_ID, "activeSide") || "adventurer";
  const firstSide = combat.getFlag(SYSTEM_ID, "firstSide") || "adventurer";
  const living = Array.from(combat.combatants ?? []).filter(c => mossCombatSide(c) === activeSide && !c.isDefeated);
  const remaining = living.filter(c => mossCombatReady(c, combat));
  if (remaining.length) return;

  if (activeSide === firstSide) {
    const other = firstSide === "adventurer" ? "enemy" : "adventurer";
    await combat.unsetFlag(SYSTEM_ID, "spotlightCombatantId");
    await combat.setFlag(SYSTEM_ID, "activeSide", other);
    ui.notifications?.info(`${mossCombatSideLabel(other)} may act now.`);
    return;
  }

  if (game.user?.isGM) await combat.nextRound();
}

async function mossMarkCombatantActed(combat, combatantId) {
  const combatant = combat?.combatants?.get?.(combatantId) ?? Array.from(combat?.combatants ?? []).find(c => c.id === combatantId);
  if (!combatant) return;
  const side = mossCombatSide(combatant);
  const activeSide = combat.getFlag(SYSTEM_ID, "activeSide") || "adventurer";
  if (side !== activeSide) return ui.notifications?.warn(`${mossCombatSideLabel(activeSide)} are acting right now.`);
  if (!game.user?.isGM && !combatant.actor?.isOwner) return ui.notifications?.warn("You do not control that combatant.");
  if (!mossCombatReady(combatant, combat)) return;

  // Players normally cannot update the Combat document. Relay their own Done
  // request to the active GM so the tracker remains player-controlled in play.
  if (!game.user?.isGM) {
    const gm = Array.from(game.users ?? []).find(u => u.active && u.isGM);
    if (!gm) return ui.notifications?.warn("An active GM is required to update combat turns.");
    game.socket?.emit(`system.${SYSTEM_ID}`, {
      type: "combatDone",
      gmId: gm.id,
      requesterId: game.user?.id,
      combatId: combat.id,
      combatantId
    });
    return;
  }

  if (combat.getFlag(SYSTEM_ID, "spotlightCombatantId") === combatantId) {
    await combat.unsetFlag(SYSTEM_ID, "spotlightCombatantId");
  }
  await combatant.setFlag(SYSTEM_ID, "actedRound", Number(combat.round ?? 1));
  await mossAdvanceSideIfComplete(combat);
  mossRefreshSpotlightTurnMarker(combat);
}

function mossRemoveCustomTurnRing(token) {
  const ring = token?.getChildByName?.("mossTurnRing") ?? token?.children?.find?.(c => c?.name === "mossTurnRing");
  if (!ring) return;
  if (ring._mossTicker && canvas?.app?.ticker) canvas.app.ticker.remove(ring._mossTicker);
  try { ring.destroy({children:true}); } catch (_) { try { token.removeChild(ring); } catch (_) {} }
}

function mossHideNativeTurnMarkers(combat) {
  if (!canvas?.ready || !combat) return;
  for (const c of Array.from(combat.combatants ?? [])) {
    const token = c?.token?.object ?? canvas?.tokens?.get?.(c?.tokenId ?? c?.token?.id);
    const marker = token?.turnMarker;
    if (marker?.mesh) marker.mesh.alpha = 0;
  }
}

function mossClearAllTurnRings(combat, {restoreNative=false}={}) {
  if (!canvas?.ready || !combat) return;
  for (const c of Array.from(combat.combatants ?? [])) {
    const token = c?.token?.object ?? canvas?.tokens?.get?.(c?.tokenId ?? c?.token?.id);
    if (!token) continue;
    mossRemoveCustomTurnRing(token);
    if (restoreNative && token.turnMarker?.mesh) token.turnMarker.mesh.alpha = 1;
    else if (token.turnMarker?.mesh) token.turnMarker.mesh.alpha = 0;
  }
}

function mossStyleSpotlightTurnMarker(combat) {
  if (!canvas?.ready || !combat?.started) return;

  // Moss & Stone owns the combat markers; Foundry's orange individual-turn
  // spinner is suppressed while side combat is active.
  mossHideNativeTurnMarkers(combat);
  mossClearAllTurnRings(combat);

  const activeSide = combat.getFlag?.(SYSTEM_ID, "activeSide") || "adventurer";
  const spotlightId = combat.getFlag?.(SYSTEM_ID, "spotlightCombatantId") || "";
  const predatorState = combat.getFlag?.(SYSTEM_ID, "predatorState") || "";
  const playersWon = predatorState === "win";
  const green = 0x39C64A;
  const red = 0xD94A45;
  const sideColor = activeSide === "enemy" ? red : green;
  const spotlightColor = 0xFFF0A3;

  for (const c of Array.from(combat.combatants ?? [])) {
    if (mossCombatSide(c) !== activeSide || c.isDefeated) continue;
    const token = c?.token?.object ?? canvas?.tokens?.get?.(c?.tokenId ?? c?.token?.id);
    if (!token) continue;

    const w = Number(token.w ?? token.document?.width ?? 1);
    const h = Number(token.h ?? token.document?.height ?? 1);
    const radius = Math.max(18, Math.max(w, h) * 0.58);
    const line = Math.max(4, Math.min(9, radius * 0.08));
    const isSpotlight = c.id === spotlightId;

    const ring = new PIXI.Container();
    ring.name = "mossTurnRing";
    ring.eventMode = "none";
    ring.position.set(w / 2, h / 2);
    ring.zIndex = 9999;

    // Every living token on the active side gets a side ring: green Adventurers, red NPCs.
    const base = new PIXI.Graphics();
    base.lineStyle(line, sideColor, 1);
    base.drawCircle(0, 0, radius);
    ring.addChild(base);

    // Only Adventurer rings pulse when the party actually won the Predator Roll.
    // A failed/tied Predator Roll keeps their first turn, but the rings stay flat.
    if (activeSide === "adventurer" && playersWon) {
      const glow = new PIXI.Graphics();
      glow.lineStyle(line * 2.6, green, 0.24);
      glow.drawCircle(0, 0, radius);
      ring.addChildAt(glow, 0);

      let t = 0;
      ring._mossTicker = () => {
        t += canvas.app.ticker.deltaMS / 1000;
        const pulse = (Math.sin(t * Math.PI * 2 * 1.15) + 1) / 2;
        const scale = 1 + (pulse * 0.10);
        ring.scale.set(scale);
        glow.alpha = 0.18 + pulse * 0.38;
        base.alpha = 0.84 + pulse * 0.16;
      };
      canvas.app.ticker.add(ring._mossTicker);
    }

    // Take Turn does not remove the side ring. It adds a clear pointer and
    // light inner ring so everyone can see which member of the side is acting.
    if (isSpotlight) {
      const inner = new PIXI.Graphics();
      inner.lineStyle(Math.max(2, line * 0.55), spotlightColor, 1);
      inner.drawCircle(0, 0, Math.max(8, radius - line * 1.7));
      ring.addChild(inner);

      const pointer = new PIXI.Graphics();
      pointer.lineStyle(2, 0x3A3218, 0.9);
      pointer.beginFill(spotlightColor, 1);
      pointer.moveTo(-10, -radius - 16);
      pointer.lineTo(10, -radius - 16);
      pointer.lineTo(0, -radius - 3);
      pointer.closePath();
      pointer.endFill();
      ring.addChild(pointer);
    }

    token.addChild(ring);
  }
}

function mossRefreshSpotlightTurnMarker(combat) {
  mossStyleSpotlightTurnMarker(combat);
  requestAnimationFrame(() => {
    mossStyleSpotlightTurnMarker(combat);
    requestAnimationFrame(() => mossStyleSpotlightTurnMarker(combat));
  });
}

async function mossSpotlightCombatant(combat, combatantId) {
  const combatant = combat?.combatants?.get?.(combatantId) ?? Array.from(combat?.combatants ?? []).find(c => c.id === combatantId);
  if (!combatant) return;
  const activeSide = combat.getFlag(SYSTEM_ID, "activeSide") || "adventurer";
  if (mossCombatSide(combatant) !== activeSide) return ui.notifications?.warn(`${mossCombatSideLabel(activeSide)} are acting right now.`);
  if (!game.user?.isGM && !combatant.actor?.isOwner) return ui.notifications?.warn("You do not control that combatant.");
  if (!mossCombatReady(combatant, combat)) return ui.notifications?.warn(`${combatant.name} has already acted this phase.`);

  // Relay player Take Turn requests to the GM because the spotlight is stored
  // on the Combat document. This lets players control their own tracker buttons.
  if (!game.user?.isGM) {
    const gm = Array.from(game.users ?? []).find(u => u.active && u.isGM);
    if (!gm) return ui.notifications?.warn("An active GM is required to update combat turns.");
    game.socket?.emit(`system.${SYSTEM_ID}`, {
      type: "combatTakeTurn",
      gmId: gm.id,
      requesterId: game.user?.id,
      combatId: combat.id,
      combatantId
    });
    return;
  }

  await combat.setFlag(SYSTEM_ID, "spotlightCombatantId", combatant.id);

  // Keep Foundry's current turn synchronized for tracker accessibility, while
  // our own side rings remain the visible initiative language on the canvas.
  const turns = Array.from(combat.turns ?? []);
  const turnIndex = turns.findIndex(c => c.id === combatant.id);
  if (turnIndex >= 0 && Number(combat.turn ?? -1) !== turnIndex) {
    try { await combat.update({turn: turnIndex}); }
    catch (err) { console.debug("Moss and Stone | Could not set native combat turn spotlight", err); }
  }

  mossRefreshSpotlightTurnMarker(combat);
}

function mossCombatTrackerRoot(html) {
  return html?.[0] ?? html;
}

function mossRenderSideCombatTracker(app, html) {
  const root = mossCombatTrackerRoot(html);
  const combat = game.combat;
  if (!root?.querySelector || !combat) return;

  root.querySelectorAll(".moss-side-status").forEach(el => el.remove());
  const host = root.querySelector(".combat-tracker") || root.querySelector("[data-application-part='combat-tracker']") || root;
  const status = document.createElement("div");
  status.className = "moss-side-status";

  if (!combat.started) {
    status.innerHTML = `<strong>Moss & Stone Side Combat</strong><span>Predator Rolls begin automatically when combat starts.</span>`;
  } else {
    const activeSide = combat.getFlag(SYSTEM_ID, "activeSide") || "adventurer";
    const pc = Number(combat.getFlag(SYSTEM_ID, "playerPredatorResult") ?? 0);
    const enemy = Number(combat.getFlag(SYSTEM_ID, "enemyPredatorResult") ?? 0);
    const ready = Array.from(combat.combatants ?? []).filter(c => mossCombatSide(c) === activeSide && !c.isDefeated && mossCombatReady(c, combat)).length;
    const gmControls = game.user?.isGM
      ? `<span class="moss-combat-gm-controls"><button type="button" data-moss-combat-action="predator">Roll Predator</button>${mossCanEnemySurprise(combat) ? `<button type="button" data-moss-combat-action="surprise" title="Enemies act before the Adventurers for this round only">Enemy Surprise</button>` : ""}</span>`
      : "";
    status.innerHTML = `<strong>Round ${Number(combat.round ?? 1)} · ${mossCombatSideLabel(activeSide)} ACTING</strong><span>Predator: Adventurers ${pc} · Enemies ${enemy} · ${ready} Ready</span>${gmControls}`;
  }
  host.prepend(status);

  status.querySelector("[data-moss-combat-action='predator']")?.addEventListener("click", async ev => {
    ev.preventDefault(); ev.stopPropagation();
    await combat.unsetFlag(SYSTEM_ID, "predatorResolvedRound");
    await mossEnsurePredatorRound(combat);
  });

  status.querySelector("[data-moss-combat-action='surprise']")?.addEventListener("click", async ev => {
    ev.preventDefault(); ev.stopPropagation();
    await mossEnemySurprise(combat);
  });

  const activeSide = combat.started ? (combat.getFlag(SYSTEM_ID, "activeSide") || "adventurer") : "";
  root.querySelectorAll(".combatant[data-combatant-id], li[data-combatant-id]").forEach(row => {
    const id = row.dataset.combatantId;
    const c = combat.combatants?.get?.(id) ?? Array.from(combat.combatants ?? []).find(x => x.id === id);
    if (!c) return;
    row.classList.toggle("moss-side-active", combat.started && mossCombatSide(c) === activeSide);
    row.classList.toggle("moss-side-acted", combat.started && !mossCombatReady(c, combat));
    const spotlightId = combat.getFlag(SYSTEM_ID, "spotlightCombatantId") || "";
    row.classList.toggle("moss-turn-spotlight", combat.started && c.id === spotlightId);
    row.querySelectorAll(".moss-combat-done, .moss-combat-take-turn, .moss-combat-actions").forEach(el => el.remove());
    if (!combat.started || mossCombatSide(c) !== activeSide || c.isDefeated || !mossCombatReady(c, combat)) return;
    if (!game.user?.isGM && !c.actor?.isOwner) return;

    const actions = document.createElement("span");
    actions.className = "moss-combat-actions";

    const takeTurn = document.createElement("button");
    takeTurn.type = "button";
    takeTurn.className = "moss-combat-take-turn";
    takeTurn.textContent = c.id === spotlightId ? "Acting" : "Take Turn";
    takeTurn.title = c.id === spotlightId ? `${c.name} is currently acting` : `Highlight ${c.name} as the combatant currently acting`;
    takeTurn.addEventListener("click", async ev => {
      ev.preventDefault(); ev.stopPropagation();
      await mossSpotlightCombatant(combat, id);
    });

    const done = document.createElement("button");
    done.type = "button";
    done.className = "moss-combat-done";
    done.textContent = "Done";
    done.title = "Mark this combatant as having acted this side phase";
    done.addEventListener("click", async ev => {
      ev.preventDefault(); ev.stopPropagation();
      await mossMarkCombatantActed(combat, id);
    });

    actions.append(takeTurn, done);
    (row.querySelector(".token-name") || row.querySelector(".combatant-controls") || row).append(actions);
  });
}


function mossRelabelActorCreateDialog(app, html) {
  const root = html?.[0] ?? html;
  if (!root?.querySelector) return;
  const select = root.querySelector('select[name="type"]');
  if (!select) return;

  const title = String(app?.title ?? app?.options?.window?.title ?? "");
  const documentName = app?.documentName ?? app?.documentType ?? app?.options?.documentName ?? "";
  const actorDialog = documentName === "Actor" || /create\s+actor/i.test(title);
  const itemDialog = documentName === "Item" || /create\s+item/i.test(title);
  if (actorDialog) {
    const enemyOption = select.querySelector('option[value="enemy"]');
    if (enemyOption) enemyOption.textContent = "NPC";
  }
  if (itemDialog) {
    const corruptedOption = select.querySelector('option[value="corruptedWhisperStone"]');
    if (corruptedOption) corruptedOption.textContent = "Corrupted Whisper Stone";
  }
}

let mossOracleApp = null;

function mossOracleStrikes(actor) {
  const value = Number(actor?.system?.strikes?.value ?? actor?.system?.strikes ?? 0);
  const max = Number(actor?.system?.strikes?.max ?? value);
  return {value, max};
}

function mossRandomCatalogEntry(catalog, {exclude=[]}={}) {
  const keys = Object.keys(catalog).filter(k => k && !exclude.includes(k));
  if (!keys.length) return null;
  const key = keys[Math.floor(Math.random() * keys.length)];
  return {key, data: catalog[key]};
}

async function mossGrantOracleSammich(actor) {
  if (!game.user?.isGM || actor?.type !== "adventurer") return;
  const picked = mossRandomCatalogEntry(SAMMICHES);
  if (!picked) return;
  const {key, data} = picked;
  await actor.createEmbeddedDocuments("Item", [{
    name: data.label,
    type: "sammich",
    system: {
      preset: key,
      description: data.description ?? "",
      table: Number(data.table ?? 0),
      row: Number(data.row ?? 0)
    }
  }]);
  await ChatMessage.create({content: mossCard("Oracle — Random Sammich", `<p><strong>${actor.name}</strong> receives <strong>${data.label}</strong>.</p>`, "success")});
  ui.notifications.info(`${actor.name} receives ${data.label}.`);
}

function mossOracleWhisperAutoIdentifies(actor) {
  // Scholar's Whisper Stone Enthusiast identifies stones immediately. Other
  // identification methods remain available through their normal rules/actions.
  return actor?.system?.path === "scholar";
}

async function mossGrantOracleWhisperStone(actor) {
  if (!game.user?.isGM || actor?.type !== "adventurer") return;
  const picked = mossRandomCatalogEntry(WHISPER_STONES);
  if (!picked) return;
  const {key, data} = picked;
  const identified = mossOracleWhisperAutoIdentifies(actor);
  const itemName = identified ? data.label : "Unidentified Whisper Stone";
  await actor.createEmbeddedDocuments("Item", [{
    name: itemName,
    type: "whisperStone",
    system: {
      preset: key,
      description: data.description ?? "",
      identified,
      drained: false,
      table: Number(data.table ?? 0),
      row: Number(data.row ?? 0)
    },
    flags: {[SYSTEM_ID]: {oracleGranted:true, hiddenWhisperName: !identified}}
  }]);

  if (identified) {
    await ChatMessage.create({content: mossCard("Oracle — Whisper Stone", `<p><strong>${actor.name}</strong> receives <strong>${data.label}</strong>.</p><p><small>Whisper Stone Enthusiast identifies it immediately.</small></p>`, "success")});
  } else {
    await ChatMessage.create({content: mossCard("Oracle — Whisper Stone", `<p><strong>${actor.name}</strong> receives an <strong>Unidentified Whisper Stone</strong>.</p><p><small>Its identity remains hidden until it is identified.</small></p>`, "quiet")});
    ui.notifications.info(`Oracle result for ${actor.name}: ${data.label}`);
  }
}

async function mossEnsureWhisperPreset(item) {
  if (item.system?.preset && WHISPER_STONES[item.system.preset]) return item.system.preset;
  const roll=await (new Roll("2d6")).evaluate();
  const [table,row]=roll.dice[0]?.results?.map(r=>Number(r.result))??[];
  const key=Object.keys(WHISPER_STONES).find(k=>k && WHISPER_STONES[k].table===table && WHISPER_STONES[k].row===row);
  if (!key) throw Error("Could not determine Whisper Stone table and row.");
  const data=WHISPER_STONES[key];
  await item.update({"system.preset":key,"system.description":data.description,"system.table":table,"system.row":row});
  return key;
}

async function mossRevealWhisperStone(item) {
  if (!item || item.type !== "whisperStone") return;
  const preset = await mossEnsureWhisperPreset(item);
  const data = WHISPER_STONES[preset];
  if (!data) return item.update({"system.identified":true});
  return item.update({
    "system.identified": true,
    name: data.label,
    [`flags.${SYSTEM_ID}.hiddenWhisperName`]: false
  });
}

class MossOracle extends foundry.applications.api.HandlebarsApplicationMixin(foundry.applications.api.ApplicationV2) {
  static DEFAULT_OPTIONS = {
    id: "moss-oracle",
    classes: [SYSTEM_ID, "moss-oracle-window"],
    window: {title: "Moss & Stone Oracle", resizable: true},
    position: {width: 650, height: 640}
  };
  static PARTS = {main: {template: `systems/${SYSTEM_ID}/templates/oracle.hbs`, scrollable: [".moss-oracle"]}};

  async _prepareContext(options={}) {
    if (!game.user?.isGM) throw new Error("GM access required");
    const data = await super._prepareContext(options);
    // The Oracle is scene-focused: only tokens on the GM's currently viewed
    // canvas are listed. Using TokenDocument.actor also supports unlinked NPC
    // tokens whose current Strikes live on their synthetic Actor.
    const scene = canvas?.scene ?? null;
    const tokens = scene ? Array.from(scene.tokens ?? []) : [];

    const adventurers = tokens.filter(token => token.actor?.type === "adventurer").map(token => {
      const actor = token.actor;
      const strikes = mossOracleStrikes(actor);
      return {
        tokenId: token.id,
        actorId: actor.id,
        name: token.name || actor.name,
        img: token.texture?.src || actor.img,
        strikes: strikes.value,
        maxStrikes: strikes.max,
        path: PATHS[actor.system?.path]?.label ?? actor.system?.path ?? "",
        isScholar: actor.system?.path === "scholar",
        poisonActive: Boolean(actor.system?.poisonActive) || Number(actor.system?.poisonMarks ?? 0) > 0,
        poisonMarks: Number(actor.system?.poisonMarks ?? 0),
        poisonDays: Number(actor.system?.poisonDays ?? 0)
      };
    }).sort((a,b) => a.name.localeCompare(b.name));

    const npcs = tokens.filter(token => token.actor?.type === "enemy").map(token => {
      const actor = token.actor;
      const strikes = mossOracleStrikes(actor);
      return {
        tokenId: token.id,
        actorId: actor.id,
        name: token.name || actor.name,
        img: token.texture?.src || actor.img,
        strikes: strikes.value,
        maxStrikes: strikes.max,
        hollowEyes: Boolean(actor.system?.isHollowEyes),
        hollowTongue: Boolean(actor.system?.isHollowTongue)
      };
    }).sort((a,b) => a.name.localeCompare(b.name));

    const partyActor = game.actors?.find(a => a.type === "party") ?? null;
    const combat = game.combat;
    const combatActors = Array.from(combat?.combatants ?? []).map(c => c.actor).filter(Boolean);
    const combatRoster = combatActors.map(a => ({
      name: a.name,
      typeLabel: a.type === "adventurer" ? "Adventurer" : a.type === "enemy" ? "NPC" : a.type,
      strikes: Number(a.system?.strikes?.value ?? 0),
      maxStrikes: Number(a.system?.strikes?.max ?? 0),
      predatorDice: Number(a.system?.predatorDice ?? 1)
    }));

    return {
      ...data,
      sceneName: scene?.name ?? "No Scene",
      adventurers,
      npcs,
      hasParty: Boolean(partyActor),
      partyActorUuid: partyActor?.uuid ?? "",
      predatorRoundLabel: partyActor?.system?.predatorRoundStatus || "No Predator Round resolved yet.",
      hasActiveCombat: Boolean(combat?.started && combatRoster.length),
      combatRoster
    };
  }

  async _onRender(context, options) {
    await super._onRender(context, options);
    const root = this.element;
    if (!root?.querySelectorAll) return;
    root.querySelectorAll("[data-oracle-open-token]").forEach(el => el.addEventListener("click", ev => {
      if (!game.user?.isGM) return;
      ev.preventDefault();
      const token = canvas?.scene?.tokens?.get(ev.currentTarget.dataset.oracleOpenToken);
      token?.actor?.sheet?.render(true);
    }));
    root.querySelectorAll("[data-oracle-party-action]").forEach(el => el.addEventListener("click", async ev => {
      if (!game.user?.isGM) return;
      ev.preventDefault();
      const partyActor = game.actors?.find(a => a.type === "party");
      if (!partyActor) return ui.notifications.warn("Create a Party Actor to use these GM controls.");
      ev.currentTarget.disabled = true;
      try {
        await partyActor.sheet?._runPartyAction?.(ev.currentTarget.dataset.oraclePartyAction);
      } finally {
        ev.currentTarget.disabled = false;
        if (this.rendered) await this.render({force:false});
      }
    }));
    root.querySelectorAll("[data-oracle-reward]").forEach(el => el.addEventListener("click", async ev => {
      if (!game.user?.isGM) return;
      ev.preventDefault();
      const token = canvas?.scene?.tokens?.get(ev.currentTarget.dataset.tokenId);
      const actor = token?.actor ?? game.actors.get(ev.currentTarget.dataset.actorId);
      if (!actor) return;
      ev.currentTarget.disabled = true;
      try {
        if (ev.currentTarget.dataset.oracleReward === "sammich") await mossGrantOracleSammich(actor);
        if (ev.currentTarget.dataset.oracleReward === "whisper") await mossGrantOracleWhisperStone(actor);
      } finally {
        ev.currentTarget.disabled = false;
        if (this.rendered) await this.render({force:false});
      }
    }));
  }
}

const mossOpenOracle = registerGMTool({
  name: "mossOracle", title: "Moss & Stone Oracle", icon: "moss-acorn-control-icon",
  open: async () => {
    mossOracleApp ??= new MossOracle();
    await mossOracleApp.render({force:true});
    mossOracleApp.bringToFront();
  }
});

function mossRefreshOracleIfOpen() {
  if (game.user?.isGM && mossOracleApp?.rendered) mossOracleApp.render({force:false}).catch(error => console.error("Moss & Stone Oracle refresh", error));
}
Hooks.on("preUpdateActor",(actor,changes,options)=>{
  if (actor.type !== "adventurer") return;
  const sys=actor.system;
  const next=changes["system.heroDice"] ?? changes.system?.heroDice;
  if (next !== undefined && !options?.mossSkipSammichAccounting) {
    const spent=Math.max(0,Number(sys.heroDice??0)-Number(next));
    if (spent) {
      if (Number(sys.sammichExtraHeroDice??0)>0) changes["system.sammichExtraHeroDice"]=Math.max(0,Number(sys.sammichExtraHeroDice)-spent);
      if ([sys.activeSammichPreset,sys.activeSammichSecondaryPreset].includes("pbj")) changes["system.sammichHeroDiceOwed"]=Number(sys.sammichHeroDiceOwed??0)+spent;
    }
  }
  const hp=changes["system.strikes.value"] ?? changes.system?.strikes?.value;
  if (hp !== undefined && Number(hp)<=0 && sys.path==="corrupted") changes["system.corruptedTransformed"]=true;
});
Hooks.on("updateActor", mossRefreshOracleIfOpen);
Hooks.on("createActor", mossRefreshOracleIfOpen);
Hooks.on("deleteActor", mossRefreshOracleIfOpen);
Hooks.on("createItem", mossRefreshOracleIfOpen);
Hooks.on("deleteItem", mossRefreshOracleIfOpen);
Hooks.on("createToken", mossRefreshOracleIfOpen);
Hooks.on("updateToken", mossRefreshOracleIfOpen);
Hooks.on("deleteToken", mossRefreshOracleIfOpen);
Hooks.on("canvasReady", mossRefreshOracleIfOpen);

Hooks.on("renderDocumentCreateDialog", mossRelabelActorCreateDialog);
Hooks.on("renderDialogV2", mossRelabelActorCreateDialog);
Hooks.on("renderApplicationV2", mossRelabelActorCreateDialog);

Hooks.once("init", () => {
  console.log(`Moss and Stone | Initializing v${SYSTEM_VERSION}`);
  game.mossAndStone = game.mossAndStone ?? {};
  game.mossAndStone.openOracle = mossOpenOracle;

  game.settings.register(SYSTEM_ID, "starterItemLibraryVersion", {
    name: "Starter Item Library Version",
    hint: "Tracks which Moss and Stone starter item library has been installed in this world.",
    scope: "world",
    config: false,
    type: String,
    default: ""
  });
  game.settings.register(SYSTEM_ID, "v024CoreMigration", {
    name: "v0.24 Core Mechanics Migration",
    hint: "Tracks completion of the Moss & Stone v0.24 Pass 1 data migration.",
    scope: "world",
    config: false,
    type: String,
    default: ""
  });

  // Moss & Stone uses a single Predator Roll for each side rather than individual
  // initiative. Foundry still stores initiative numbers internally, but v1.2.0 assigns
  // those numbers by side after each Predator Roll instead of rolling a d20 per actor.
  class MossAndStoneActor extends Actor {
    getRollData() {
      const data = super.getRollData();
      data.ezd6Initiative = 0;
      return data;
    }
  }
  CONFIG.Actor.documentClass = MossAndStoneActor;
  // Keep the established internal `enemy` subtype for backwards compatibility,
  // but present it to users as NPC everywhere Foundry uses Actor type labels.
  CONFIG.Actor.typeLabels = CONFIG.Actor.typeLabels ?? {};
  CONFIG.Actor.typeLabels.enemy = "NPC";
  CONFIG.Item.typeLabels = CONFIG.Item.typeLabels ?? {};
  CONFIG.Item.typeLabels.corruptedWhisperStone = "Corrupted Whisper Stone";
  CONFIG.Combat.initiative = CONFIG.Combat.initiative ?? {};
  CONFIG.Combat.initiative.formula = "0";
  CONFIG.Combat.initiative.decimals = 0;


  class MossAndStoneItemSheet extends ItemSheet {
    static get defaultOptions() {
      return foundry.utils.mergeObject(super.defaultOptions, {
        classes: [SYSTEM_ID, "sheet", "item"],
        width: 560,
        height: 560,
        resizable: true,
        submitOnChange: true,
        closeOnSubmit: false
      });
    }

    get template() { return `systems/${SYSTEM_ID}/templates/item-sheet.hbs`; }

    async getData(options = {}) {
      const context = await super.getData(options);
      context.system = this.item.system;
      context.itemTypeLabel = ({whisperStone:"Whisper Stone", corruptedWhisperStone:"Corrupted Whisper Stone", sammich:"Sammich", tinkerTool:"Tinker Tool"})[this.item.type] ?? this.item.type;
      const catalog = this.item.type === "whisperStone" ? WHISPER_STONES : this.item.type === "corruptedWhisperStone" ? CORRUPTED_WHISPER_STONES : this.item.type === "sammich" ? SAMMICHES : TINKER_TOOLS;
      context.presetOptions = Object.entries(catalog).map(([key,data]) => ({key,label:data.label,selected:this.item.system.preset===key}));
      context.isWhisperStone = this.item.type === "whisperStone";
      context.isCorruptedWhisperStone = this.item.type === "corruptedWhisperStone";
      context.isSammich = this.item.type === "sammich";
      context.isTinkerTool = this.item.type === "tinkerTool";
      return context;
    }

    async _updateObject(event, formData) { return this.item.update(foundry.utils.expandObject(formData)); }

    activateListeners(html) {
      super.activateListeners(html);
      if (!this.isEditable) return;
      const root = html?.[0] ?? html;
      if (!root?.querySelectorAll) return;
      root.querySelectorAll("[data-item-preset]").forEach(field => field.addEventListener("change", event => this._onPreset(event)));
      root.querySelectorAll("[data-item-post]").forEach(button => button.addEventListener("click", event => this._onPost(event)));
      root.querySelectorAll("input[name], textarea[name], select[name]").forEach(field => {
        if (!field.dataset.itemPreset) field.addEventListener("change", async event => {
          const el=event.currentTarget;
          let value=el.type === "checkbox" ? el.checked : el.value;
          if (el.type === "number") value=Number(value);
          await this.item.update({[el.name]: value});
        });
      });
    }

    async _onPreset(event) {
      const key=event.currentTarget.value;
      const catalog = this.item.type === "whisperStone" ? WHISPER_STONES : this.item.type === "corruptedWhisperStone" ? CORRUPTED_WHISPER_STONES : this.item.type === "sammich" ? SAMMICHES : TINKER_TOOLS;
      const data=catalog[key] ?? catalog[""];
      const updates={"system.preset":key,"system.description":data.description ?? ""};
      if (key) updates.name=data.label;
      if (this.item.type === "whisperStone" || this.item.type === "sammich") {
        updates["system.table"]=Number(data.table ?? 0); updates["system.row"]=Number(data.row ?? 0);
      }
      if (this.item.type === "tinkerTool") {
        updates["system.tier"]=Number(data.tier ?? 1); updates["system.row"]=Number(data.row ?? 0);
      }
      await this.item.update(updates);
      this.render(false);
    }

    async _onPost(event) {
      event.preventDefault();
      const status=this.item.type === "whisperStone" ? (this.item.system.drained ? "<br><strong>Drained</strong>" : "") : "";
      await ChatMessage.create({content:`<div class="moss-chat"><h3>${this.item.name}</h3><p>${this.item.system.description || "No description."}</p>${status}</div>`});
    }
  }

  class MossAndStoneActorSheet extends ActorSheet {
    static get defaultOptions() {
      return foundry.utils.mergeObject(super.defaultOptions, {
        classes: [SYSTEM_ID, "sheet", "actor"],
        width: 720,
        height: 800,
        resizable: true,
        submitOnChange: true,
        closeOnSubmit: false,
        tabs: [{navSelector: ".sheet-tabs", contentSelector: ".sheet-body", initial: "main"}]
      });
    }

    get template() { return `systems/${SYSTEM_ID}/templates/${this.actor.type}-sheet.hbs`; }

    _mossCaptureScrollState() {
      const root = this.element?.[0] ?? this.element;
      if (!root?.querySelector) return;
      const sheet = root.querySelector(".moss-sheet");
      const windowContent = root.querySelector(".window-content");
      const sheetBody = root.querySelector(".sheet-body");
      this._mossSavedScrollState = {
        sheet: sheet?.scrollTop ?? 0,
        windowContent: windowContent?.scrollTop ?? 0,
        sheetBody: sheetBody?.scrollTop ?? 0
      };
    }

    _mossRestoreScrollState() {
      const saved = this._mossSavedScrollState;
      if (!saved) return;
      const root = this.element?.[0] ?? this.element;
      if (!root?.querySelector) return;
      const sheet = root.querySelector(".moss-sheet");
      const windowContent = root.querySelector(".window-content");
      const sheetBody = root.querySelector(".sheet-body");
      if (sheet) sheet.scrollTop = saved.sheet;
      if (windowContent) windowContent.scrollTop = saved.windowContent;
      if (sheetBody) sheetBody.scrollTop = saved.sheetBody;
    }

    async _render(force = false, options = {}) {
      this._mossCaptureScrollState();
      await super._render(force, options);
      this._mossRestoreScrollState();
      return this;
    }

    async getData(options = {}) {
      const context = await super.getData(options);
      context.system = this.actor.system;
      if (this.actor.type === "adventurer") {
        context.speciesOptions = Object.entries(SPECIES).map(([key, data]) => ({key, label: data.label, selected: this.actor.system.species === key}));
        context.pathOptions = Object.entries(PATHS).map(([key, data]) => ({key, label: data.label, selected: this.actor.system.path === key}));
        const sortedOptions = (collection, selectedKey) => {
          const entries = Object.entries(collection);
          const blank = entries.filter(([key]) => key === "");
          const choices = entries
            .filter(([key]) => key !== "")
            .sort(([, a], [, b]) => a.label.localeCompare(b.label, undefined, { sensitivity: "base" }));
          return [...blank, ...choices].map(([key, data]) => ({key, label: data.label, selected: selectedKey === key}));
        };
        context.inclination1Options = sortedOptions(INCLINATIONS, this.actor.system.inclination1);
        context.inclination2Options = sortedOptions(INCLINATIONS, this.actor.system.inclination2);
        context.inclination3Options = sortedOptions(INCLINATIONS, this.actor.system.inclination3);
        context.predatorAbilityOptions = sortedOptions(PREDATOR_ABILITIES, this.actor.system.predatorAbility);
        context.speciesAbilities = SPECIES[this.actor.system.species]?.abilities ?? "";
        context.pathAbilities = PATHS[this.actor.system.path]?.abilities ?? "";
        context.inclination1Rules = INCLINATIONS[this.actor.system.inclination1]?.rules ?? "";
        context.inclination2Rules = INCLINATIONS[this.actor.system.inclination2]?.rules ?? "";
        context.inclination3Rules = INCLINATIONS[this.actor.system.inclination3]?.rules ?? "";
        context.predatorAbilityRules = PREDATOR_ABILITIES[this.actor.system.predatorAbility]?.rules ?? "";
        const effects = this.actor.system.supplyEffects ?? {};
        const effectLabels = [];
        if (Number(effects.starving ?? 0) > 0) effectLabels.push(`Starving x${Number(effects.starving)}: maximum Strikes reduced by ${Number(effects.starving)}`);
        if (effects.fatigued) effectLabels.push("Fatigued: strength tasks and melee attacks suffer 1 Bane");
        if (effects.noAmmo) effectLabels.push("No Ammo: ranged attacks are impossible");
        if (effects.damagedEquipment) effectLabels.push("Damaged Equipment: Armor Save worsened by +1; if Armor was already 6+, enemy crits and confirmations succeed on 5+");
        if (effects.hollow) effectLabels.push("Hollow: choose 1 Inclination to lose until a Safe Zone");
        if (effects.brokenSpirits) effectLabels.push("Broken Spirits: Hero Dice cannot be rolled");
        context.supplyEffectsText = effectLabels.join("\n");
        context.brokenSpiritsActive = Boolean(effects.hollow);
        const allIncsForSuppression = this._allInclinations();
        context.suppressedInclinationOptions = [{key:"",label:"— Choose lost Inclination —",selected:!this.actor.system.suppressedInclination}, ...allIncsForSuppression.map(key => ({key,label:INCLINATIONS[key]?.label ?? key,selected:this.actor.system.suppressedInclination===key}))];
        context.damagedEquipmentCritVulnerable = Boolean(this.actor.system.damagedEquipmentCritVulnerable);
        context.predatorStateLabel = this.actor.system.predatorState === "win" ? "PREDATOR" : this.actor.system.predatorState === "tie" ? "TIE" : this.actor.system.predatorState === "loss" ? "PREY" : "NOT RESOLVED";
        const activeCombatActorsForKarma = game.combat?.started ? game.combat.combatants?.map(c => c.actor).filter(Boolean) ?? [] : [];
        const hollowTongueForKarma = activeCombatActorsForKarma.some(a => a.type === "enemy" && Boolean(a.system.isHollowTongue));
        const scarredForKarma = this._activeInclinations().includes("scarred");
        context.karmaStateLabel = scarredForKarma ? "LOCKED — SCARRED" : this.actor.system.path === "priest" && mossFightingHollow() ? "AVAILABLE — RIGHTEOUS FURY" : hollowTongueForKarma && this.actor.system.path !== "priest" ? "LOCKED — HOLLOW TONGUE" : this.actor.system.predatorState ? (this.actor.system.karmaAvailable ? "AVAILABLE" : "LOCKED") : "NORMAL";
        const predatorAbility = mossEffectivePredatorAbility(this.actor);
        const predatorState = this.actor.system.predatorState;
        context.predatorAbilityStateLabel = this.actor.system.path === "hollowTongueHunter" && mossFightingHollow() ? "ACTIVE — MADE FOR THIS" : predatorAbility === "predatorPanic" && predatorState === "loss" ? "ACTIVE — Prey trigger" : predatorAbility === "crouchingCritter" && this.actor.system.crouchingCritterPrimed ? "PRIMED — next successful attack" : this.actor.system.predatorAbilityActive ? "ACTIVE" : predatorState ? "INACTIVE" : "NOT RESOLVED";
        context.attackStyleLabel = ({melee:"Melee Weapon",largeMelee:"Large / Two-Handed Melee",natural:"Natural / Bare Paws",polearm:"Polearm",ranged:"Ranged",mountedRanged:"Mounted Ranged",swarmStrike:"Swarm Strike (Ranged)"})[this.actor.system.attackStyle] ?? "Melee Weapon";
        const autoNotes = [];
        const incs = this._activeInclinations();
        const activeCombatActors = game.combat?.started ? game.combat.combatants?.map(c => c.actor).filter(Boolean) ?? [] : [];
        const activeEnemies = activeCombatActors.filter(a => a.type === "enemy");
        const hollowTongueActive = activeEnemies.some(a => Boolean(a.system.isHollowTongue));
        const hollowEyesActive = activeEnemies.some(a => Boolean(a.system.isHollowEyes));
        if (this.actor.system.path === "hollowTongueHunter" && mossFightingHollow()) autoNotes.push("Made for This: Predator Ability access remains available while fighting The Hollow.");
        if (this.actor.system.path === "priest" && mossFightingHollow() && !scarredForKarma) autoNotes.push("Righteous Fury: Karma is available while fighting The Hollow.");
        if (hollowTongueActive) autoNotes.push(this.actor.system.path === "priest" ? "Hollow Tongue present: Hero Dice are unavailable; Righteous Fury still permits Karma." : "Hollow Tongue present: Karma and Hero Dice are unavailable.");
        else if (hollowEyesActive) autoNotes.push("Hollow Eyes present: Hero Dice are unavailable.");
        if (incs.includes("scarred")) autoNotes.push(`Scarred: Karma can never be used on your rolls.${[this.actor.system.scarredBoon1,this.actor.system.scarredBoon2].filter(Boolean).length ? ` Chosen Boons: ${[this.actor.system.scarredBoon1,this.actor.system.scarredBoon2].filter(Boolean).join(", ")}.` : ""}`);
        if (incs.includes("mossPack")) autoNotes.push("Moss Pack: start each session with 6 Karma.");
        if (incs.includes("mossTouched")) autoNotes.push("Moss Touched: start each session with 2 Hero Dice.");
        if (incs.includes("hollowTongueKiller")) autoNotes.push("Hollow Killer: a kept 6 against a targeted Hollow deals 2 base Strikes and crits normally.");
        if (incs.includes("combatTested")) autoNotes.push("Combat Tested: enemies need 4+ to hit you.");
        if (this.actor.system.species === "hare") autoNotes.push("Hare: Miraculous Saves automatically gain 1 Boon.");
        if (incs.includes("greensFavored")) autoNotes.push("The Green's Favored: Miraculous Saves and Poison Saves automatically gain 1 Boon.");
        if (predatorAbility === "defiant" && this.actor.system.predatorAbilityActive && Number(this.actor.system.strikes?.value ?? 0) === 1) autoNotes.push("Defiant is active: Armor Saves automatically gain 1 Boon while on your last Strike.");
        if (predatorAbility === "berserker" && this.actor.system.predatorAbilityActive && Number(this.actor.system.strikes?.value ?? 0) === 1) autoNotes.push("Berserker is active: successful attacks deal 2 base Strikes while on your last Strike.");
        if (predatorAbility === "predatorPanic" && predatorState === "loss") autoNotes.push("Predator Panic is active: movement is doubled and you gain a Boon to avoiding grapples and ranged attacks.");
        if (predatorAbility === "crouchingCritter" && this.actor.system.crouchingCritterPrimed) autoNotes.push("Crouching Critter is primed: your next successful attack is a guaranteed crit and confirmation rolls gain a Boon.");
        const activeSammichPresets = [this.actor.system.activeSammichPreset, this.actor.system.activeSammichSecondaryPreset].filter(Boolean);
        if (activeSammichPresets.includes("champion")) autoNotes.push("Champion Sammich: Miraculous Saves automatically gain 1 Boon.");
        if (activeSammichPresets.includes("froggyFlatbread")) autoNotes.push("Froggy Flatbread: immune to Poison for the day.");
        if (activeSammichPresets.includes("cloverClub")) autoNotes.push("Clover Club: crit confirmation succeeds on 5+.");
        if (activeSammichPresets.includes("ghostPepper")) autoNotes.push("Ghost Pepper Stack: attacks always hit; healing is blocked until the following day.");
        if (this.actor.system.whisperEffects?.lucky) autoNotes.push("Whisper Stone of the Lucky: +1 Boon on checks for this scene.");
        if (this.actor.system.whisperEffects?.protection) autoNotes.push("Whisper Stone of Protection: the next failed Armor Save is absorbed by the stones.");
        context.itemSceneEffectsText = [this.actor.system.whisperEffects?.lucky ? "Lucky" : "", this.actor.system.whisperEffects?.protection ? "Protection" : ""].filter(Boolean).join(", ");
        context.hasSammichGyroAction = activeSammichPresets.includes("gyro");
        context.hasPepperPanini = activeSammichPresets.includes("pepperPanini");
        context.hasSammichHabeneroAction = activeSammichPresets.includes("habenero");
        context.automaticAbilityNotes = autoNotes.join("\n");
        context.whisperStoneItems = this.actor.items.filter(i => i.type === "whisperStone").map(i => { const known = Boolean(i.system.identified) || this.actor.system.path === "scholar"; const data = WHISPER_STONES[i.system.preset] ?? null; return {id:i.id,name:known && data ? data.label : (known ? i.name : "Unidentified Whisper Stone"),description:i.system.description ?? "",identified:Boolean(i.system.identified),drained:Boolean(i.system.drained),manualPending:Boolean(i.system.manualPending)}; });
        context.corruptedWhisperStoneItems = this.actor.items.filter(i => i.type === "corruptedWhisperStone").map(i => ({id:i.id,name:i.name,description:i.system.description ?? ""}));
        context.sammichItems = this.actor.items.filter(i => i.type === "sammich").map(i => ({id:i.id,name:i.name,description:i.system.description ?? ""}));
        context.tinkerToolItems = this.actor.items.filter(i => i.type === "tinkerTool").map(i => ({id:i.id,name:i.name,description:i.system.description ?? "",tier:Number(i.system.tier ?? 1)}));
        context.studentStoneKnowledge = ["scholar","priest","corrupted"].includes(this.actor.system.path);
        context.tinkerToolLimit = this._activeInclinations().includes("engineer") ? 2 : 1;
        context.tinkerToolOverLimit = context.tinkerToolItems.length > context.tinkerToolLimit;
        context.isMossMedic = this.actor.system.path === "mossMedic";
        context.mossBagUses = Math.max(0, Math.min(6, Number(this.actor.system.mossBagUses ?? 6)));
        context.mossRegrowthReady = !Boolean(this.actor.system.mossRegrowthUsed);
        context.mossPrayerReady = !Boolean(this.actor.system.mossPrayerUsed);
        context.poisonCurePending = Boolean(this.actor.system.poisonCurePending);
        context.isCombatMedic = this.actor.system.path === "combatMedic";
        context.medKitUses = Math.max(0, Math.min(6, Number(this.actor.system.medKitUses ?? 6)));
        context.isHarvester = this.actor.system.path === "harvester";
        context.isShieldBearer = this.actor.system.path === "shieldBearer";
        context.isBarbarian = this.actor.system.path === "barbarian";
        context.isHollowTongueHunter = this.actor.system.path === "hollowTongueHunter";
        context.shieldIntact = this.actor.system.shieldIntact !== false;
        context.shieldExpertiseReady = !Boolean(this.actor.system.shieldExpertiseUsed);
        context.shieldNotTodayReady = !Boolean(this.actor.system.shieldNotTodayUsed);
        context.barbarianBloodlustPrimed = Boolean(this.actor.system.barbarianBloodlustPrimed);
        context.hunterAirborne = Boolean(this.actor.system.hunterAirborne);
        context.isScholar = this.actor.system.path === "scholar";
        context.scholarCollectorInitialized = Boolean(this.actor.system.scholarCollectorInitialized);
        context.scholarTacticianPrimed = Boolean(this.actor.system.scholarTacticianPrimed);
        context.hasMossPack = incs.includes("mossPack");
        context.hasMossTouched = incs.includes("mossTouched");
        context.hasChef = incs.includes("chef");
        context.hasHollowTongueKiller = incs.includes("hollowTongueKiller");
        context.hasCombatTested = incs.includes("combatTested");
        context.hasScarred = incs.includes("scarred");
        const scarredChoices = [
          ["", "— Choose action type —"], ["melee", "Melee Attacks"], ["ranged", "Ranged Attacks"],
          ["armor", "Armor Saves"], ["miraculous", "Miraculous Saves"], ["predator", "Predator Roll"],
          ["checks", "General Checks"]
        ];
        context.scarredBoon1Options = scarredChoices.map(([key,label]) => ({key,label,selected:this.actor.system.scarredBoon1===key}));
        context.scarredBoon2Options = scarredChoices.map(([key,label]) => ({key,label,selected:this.actor.system.scarredBoon2===key}));
        context.chefStartingGranted = Boolean(this.actor.system.chefStartingGranted);
        context.retiredInclinationNotice = ["inclination1","inclination2","inclination3"].some(k => this.actor.getFlag?.(SYSTEM_ID,"v027RetiredChoices")?.[k]) && (!this.actor.system.inclination1 || !this.actor.system.inclination2 || (this.actor.system.path==="frogTosser" && this.actor.system.frogWayChoice==="inclination" && !this.actor.system.inclination3));
        context.hasSalescritter = incs.includes("salescritter");
        context.hasFamiliarScents = incs.includes("familiarScents");
        context.hasSneakAttack = incs.includes("sneakAttack");
        context.hasBiter = incs.includes("biter");
        context.hasEvenTrade = incs.includes("evenTrade");
        context.hasCallOfTheWild = incs.includes("callOfTheWild");
        context.hasInclinationTools = context.hasMossPack || context.hasMossTouched || context.hasChef || context.hasScarred || context.hasSalescritter || context.hasFamiliarScents || context.hasSneakAttack || context.hasBiter || context.hasEvenTrade || context.hasCallOfTheWild;
        context.evenTradeState = this.actor.system.evenTradeState || "";
        context.evenTradeReady = !context.evenTradeState;
        context.evenTradeArmed = context.evenTradeState === "armed";
        context.evenTradeOwed = context.evenTradeState === "owed";
        const stoneStatus = mossStoneTouchedStatus(this.actor);
        context.hasStoneTouched = stoneStatus.selected;
        context.stoneTouchedAvailable = stoneStatus.available;
        context.stoneTouchedStatus = stoneStatus.reason;
        context.stoneTouchedCount = stoneStatus.count;
        const gapStatus = mossMovementPredatorStatus(this.actor,"closeTheGap");
        context.hasCloseGap = gapStatus.selected;
        context.closeGapAvailable = gapStatus.available;
        context.closeGapStatus = gapStatus.reason;
        const cowboyStatus = mossMovementPredatorStatus(this.actor,"rideEmCowboy");
        context.hasCowboy = cowboyStatus.selected;
        context.cowboyAvailable = cowboyStatus.available;
        context.cowboyStatus = cowboyStatus.reason;
        context.cowboyMounted = Boolean(game.combat?.started && this.actor.system.cowboyCombat === game.combat.id && this.actor.system.cowboyTarget);
        context.randomPredatorLabel = this.actor.system.predatorAbility === "unpredictableCritter" && predatorAbility ? PREDATOR_ABILITIES[predatorAbility]?.label : "";
        context.randomPredatorRules = context.randomPredatorLabel ? PREDATOR_ABILITIES[predatorAbility]?.rules : "";
        context.isPriest = this.actor.system.path === "priest";
        context.isCorrupted = this.actor.system.path === "corrupted";
        context.corruptedPowerOptions = Object.entries(CORRUPTED_POWERS).map(([key,data]) => ({key,label:data.label,selected:this.actor.system.corruptedPower === key}));
        context.corruptedPowerDescription = CORRUPTED_POWERS[this.actor.system.corruptedPower]?.description ?? "";
        context.corruptedPending = Boolean(this.actor.system.corruptedCastingPending);
        context.corruptedPendingOnes = Array.isArray(this.actor.system.corruptedCastingResults) ? this.actor.system.corruptedCastingResults.filter(v => Number(v) === 1).length : 0;
        context.corruptedCanReroll = context.corruptedPending && context.corruptedPendingOnes > 0 && Number(this.actor.system.heroDice ?? 0) > 0;
        context.corruptedTransformed = Boolean(this.actor.system.corruptedTransformed);
        context.priestStone1Charged = this.actor.system.priestStone1Charged !== false;
        context.priestStone2Charged = this.actor.system.priestStone2Charged !== false;
        context.priestMiracleReady = !Boolean(this.actor.system.priestMiracleUsed);
        context.priestBlessingReady = !Boolean(this.actor.system.priestMiracleBlessingUsed);
        context.isReptileRider = this.actor.system.path === "reptileRider";
        context.reptileMountedLabel = this.actor.system.reptileMounted ? "Mounted" : "Dismounted";
        context.reptileStrikesValue = Math.max(0, Number(this.actor.system.reptileStrikes?.value ?? 3));
        context.reptileStrikesMax = Math.max(1, Number(this.actor.system.reptileStrikes?.max ?? 3));
        context.isSwarmMaster = this.actor.system.path === "swarmMaster";
        context.isFrogTosser = this.actor.system.path === "frogTosser";
        context.frogWayExtraInclination = context.isFrogTosser && this.actor.system.frogWayChoice === "inclination";
        context.frogTravelerLabel = this.actor.system.frogTraveler === "melee" ? "Melee" : this.actor.system.frogTraveler === "ranged" ? "Ranged" : "Not chosen";
        context.frogWayLabel = this.actor.system.frogWayChoice === "inclination" ? "Extra Inclination" : this.actor.system.frogWayChoice === "boon" ? "Chosen Boon" : "Not chosen";
        context.frogStatusLabel = this.actor.system.frogStatus === "knockedOut" ? "Knocked Out" : this.actor.system.frogMode === "pester" ? `On ${this.actor.system.frogTargetName || "target"} — Pester` : this.actor.system.frogMode === "expose" ? `On ${this.actor.system.frogTargetName || "target"} — Expose` : "Ready";
        const currentCombatIdForSwarm = game.combat?.started ? game.combat.id : "";
        context.swarmFistReady = !currentCombatIdForSwarm || this.actor.system.swarmFistOfFuryCombatId !== currentCombatIdForSwarm;
        context.poisonKitUses = Math.max(0, Math.min(6, Number(this.actor.system.poisonKitUses ?? 6)));
        context.harvesterCoatingLabel = this.actor.system.harvesterCoating === "damage" ? "Extra Damage" : this.actor.system.harvesterCoating === "bane" ? "Bane" : "None";
        context.harvestUses = Math.max(0, Number(this.actor.system.harvestUses ?? 0));
        context.harvestedToolLabel = this.actor.system.harvestedTool === "offense" ? "Offensive Tool (+2 Boons)" : this.actor.system.harvestedTool === "defense" ? "Defensive Tool (+2 Boons)" : "None";
      }
      if (this.actor.type === "party") {
        context.predatorRoundLabel = this.actor.system.predatorRoundStatus || "No Predator Round resolved yet.";
        const combat = game.combat;
        const combatActors = combat ? Array.from(combat.combatants ?? []).map(c => c.actor).filter(Boolean) : [];
        context.hasActiveCombat = Boolean(combat && combatActors.length);
        context.combatRoster = combatActors.map(a => ({
          name: a.name,
          typeLabel: a.type === "adventurer" ? "Adventurer" : a.type === "enemy" ? "Enemy" : a.type,
          strikes: Number(a.system.strikes?.value ?? 0),
          maxStrikes: Number(a.system.strikes?.max ?? 0),
          predatorDice: Number(a.system.predatorDice ?? 1)
        }));
      }
      return context;
    }

    async _updateObject(event, formData) { return this.actor.update(foundry.utils.expandObject(formData)); }

    activateListeners(html) {
      super.activateListeners(html);
      if (!this.isEditable) return;
      const root = html?.[0] ?? html;
      if (!root?.querySelectorAll) return;

      root.querySelectorAll("[data-roll]").forEach(button => button.addEventListener("click", event => this._onRoll(event)));
      root.querySelectorAll("[data-attack]").forEach(button => button.addEventListener("click", event => this._onAttack(event)));
      root.querySelectorAll("[data-npc-attack-action]").forEach(button => button.addEventListener("click", event => this._onNpcAttackAction(event)));
      root.querySelectorAll("[data-npc-attack-field]").forEach(field => field.addEventListener("change", event => this._onNpcAttackField(event)));
      root.querySelectorAll("[data-adjust]").forEach(button => button.addEventListener("click", event => this._onAdjust(event)));
      root.querySelectorAll("[data-autofill]").forEach(field => field.addEventListener("change", event => this._onAutofill(event)));
      root.querySelectorAll("[data-reference-select]").forEach(field => field.addEventListener("change", event => this._onReferenceSelect(event)));
      root.querySelectorAll("[data-flaw-action]").forEach(button => button.addEventListener("click", event => this._onFlawAction(event)));
      root.querySelectorAll("[data-party-action]").forEach(button => button.addEventListener("click", event => this._onPartyAction(event)));
      root.querySelectorAll("[data-item-use]").forEach(button => button.addEventListener("click", event => this._onItemUse(event)));
      root.querySelectorAll("[data-item-edit]").forEach(button => button.addEventListener("click", event => this.actor.items.get(event.currentTarget.dataset.itemEdit)?.sheet?.render(true)));
      root.querySelectorAll("[data-item-delete]").forEach(button => button.addEventListener("click", event => this._onItemDelete(event)));
      root.querySelectorAll("[data-clear-sammich]").forEach(button => button.addEventListener("click", event => this._clearSammich(event)));
      root.querySelectorAll("[data-sammich-action]").forEach(button => button.addEventListener("click", event => this._onSammichAction(event)));
      root.querySelectorAll("[data-clear-item-scene-effects]").forEach(button => button.addEventListener("click", event => this._clearItemSceneEffects(event)));
      root.querySelectorAll("[data-moss-medic-action]").forEach(button => button.addEventListener("click", event => this._onMossMedicAction(event)));
      root.querySelectorAll("[data-combat-medic-action]").forEach(button => button.addEventListener("click", event => this._onCombatMedicAction(event)));
      root.querySelectorAll("[data-harvester-action]").forEach(button => button.addEventListener("click", event => this._onHarvesterAction(event)));
      root.querySelectorAll("[data-warrior-action]").forEach(button => button.addEventListener("click", event => this._onWarriorAction(event)));
      root.querySelectorAll("[data-scholar-action]").forEach(button => button.addEventListener("click", event => this._onScholarAction(event)));
      root.querySelectorAll("[data-priest-action]").forEach(button => button.addEventListener("click", event => this._onPriestAction(event)));
      root.querySelectorAll("[data-corrupted-action]").forEach(button => button.addEventListener("click", event => this._onCorruptedAction(event)));
      root.querySelectorAll("[data-reptile-rider-action]").forEach(button => button.addEventListener("click", event => this._onReptileRiderAction(event)));
      root.querySelectorAll("[data-swarm-master-action]").forEach(button => button.addEventListener("click", event => this._onSwarmMasterAction(event)));
      root.querySelectorAll("[data-frog-tosser-action]").forEach(button => button.addEventListener("click", event => this._onFrogTosserAction(event)));
      root.querySelectorAll("[data-frog-config]").forEach(field => field.addEventListener("change", event => this._onFrogConfigChange(event)));
      root.querySelectorAll("[data-inclination-action]").forEach(button => button.addEventListener("click", event => this._onInclinationAction(event)));
      root.querySelectorAll("[data-predator-action]").forEach(button => button.addEventListener("click", event => this._onPredatorAbilityAction(event)));
      root.querySelectorAll("[data-scarred-config]").forEach(field => field.addEventListener("change", event => this._onScarredConfigChange(event)));
      root.querySelectorAll("input[name], textarea[name], select[name]").forEach(field => {
        if (!field.dataset.autofill && !field.dataset.referenceSelect && !field.dataset.frogConfig && !field.dataset.scarredConfig && !field.dataset.npcAttackField) field.addEventListener("change", event => this._onFieldChange(event));
      });
    }

    _allInclinations(actor = this.actor) {
      const s = actor.system;
      return [s.inclination1, s.inclination2, ...(s.path === "frogTosser" && s.frogWayChoice === "inclination" ? [s.inclination3] : [])].filter(Boolean);
    }

    _activeInclinations(actor = this.actor) {
      const s = actor.system;
      const suppressed = s.supplyEffects?.hollow ? String(s.suppressedInclination ?? "") : "";
      return this._allInclinations(actor).filter(i => i !== suppressed && Boolean(INCLINATIONS[i]));
    }

    _targetToHit(actor) {
      if (!actor) return 3;
      let target = Math.max(2, Math.min(6, Number(actor.system?.toHit ?? 3)));
      // Combat Tested has always made this Adventurer harder to hit. Preserve that
      // automatic rule while the editable To Hit field remains the actor's baseline.
      if (actor.type === "adventurer" && this._activeInclinations(actor).includes("combatTested")) target = Math.max(target, 4);
      return target;
    }

    _scarredBoonCount(type, actor = this.actor) {
      if (!this._activeInclinations(actor).includes("scarred")) return 0;
      return [actor.system.scarredBoon1, actor.system.scarredBoon2].filter(v => v === type).length;
    }

    async _onScarredConfigChange(event) {
      event.preventDefault();
      const field = event.currentTarget;
      const path = field?.name;
      const value = field?.value ?? "";
      if (!path) return;
      const other = path.endsWith("1") ? String(this.actor.system.scarredBoon2 ?? "") : String(this.actor.system.scarredBoon1 ?? "");
      if (value && value === other) {
        ui.notifications.warn("Scarred grants Boons to two action types. Choose two different types; its Boons can stack with other sources.");
        return this.render(false);
      }
      await this.actor.update({[path]:value});
      this.render(false);
    }

    async _chooseSammichPreset(title = "Choose Sammich") {
      const options = Object.entries(SAMMICHES).filter(([k])=>k).map(([key,data])=>`<option value="${key}">${data.label}</option>`).join("");
      return foundry.applications.api.DialogV2.prompt({
        window:{title},
        content:`<p>Choose a Sammich.</p><select name="preset">${options}</select>`,
        ok:{label:"Choose",callback:(event,button,dialog)=>dialog.element.querySelector('[name="preset"]').value}
      });
    }

    async _grantSammich(actor, preset) {
      const data = SAMMICHES[preset];
      if (!data) return null;
      const [item] = await actor.createEmbeddedDocuments("Item", [{name:data.label,type:"sammich",system:{preset,description:data.description??"",table:Number(data.table??0),row:Number(data.row??0)}}]);
      return item;
    }

    async _evenTradeModifier(notes) {
      if (this.actor.type !== "adventurer" || !this._activeInclinations().includes("evenTrade")) return 0;
      const state = this.actor.system.evenTradeState;
      if (state === "armed") {
        await this.actor.update({"system.evenTradeState":"owed"});
        notes.push("Even Trade: +1 Boon; next action owes a Bane");
        return 1;
      }
      if (state === "owed") {
        await this.actor.update({"system.evenTradeState":""});
        notes.push("Even Trade: +1 Bane; debt cleared");
        return -1;
      }
      return 0;
    }

    async _onPredatorAbilityAction(event) {
      event.preventDefault();
      if (this.actor.type !== "adventurer" || (!game.user.isGM && !this.actor.isOwner)) return;
      this._preserveScrollForNextRender();
      const action = event.currentTarget.dataset.predatorAction;
      const s = this.actor.system;
      const combat = game.combat;
      const ability = mossEffectivePredatorAbility(this.actor);
      if (!combat?.started) return ui.notifications.warn("Start a combat encounter first.");
      if (action === "cowboy-off" && s.cowboyCombat === combat.id && s.cowboyTarget) {
        const matching = Array.from(combat.combatants ?? []).filter(c=>c.actor?.uuid === this.actor.uuid && c.token?.uuid);
        const selected = mossAttackTokenDocument(this.actor);
        const token = matching.find(c=>c.token.uuid === selected?.uuid)?.token ?? (matching.length===1 ? matching[0].token : null);
        if (!token) return ui.notifications.warn("Select your Adventurer's exact combat token to resolve the fall.");
        if (!game.user.isGM && !Array.from(game.users ?? []).some(u=>u.active && u.isGM)) return ui.notifications.warn("An active GM is required to resolve fall damage.");
        if (event.currentTarget.disabled) return;
        event.currentTarget.disabled = true;
        try {
          await this.actor.update({"system.cowboyTarget":"","system.cowboyCombat":""});
          const message = await ChatMessage.create({
            speaker:ChatMessage.getSpeaker({actor:this.actor}),
            flavor:mossCard("Ride ’em, Cowboy — Thrown Off",`<p>${foundry.utils.escapeHTML(this.actor.name)} is thrown off. Armor Save against 1 pending Strike.</p><div class="moss-npc-defense"><p>Resolving Armor Save…</p></div>`),
            content:"",
            flags:{[SYSTEM_ID]:{cowboyFall:true}}
          });
          return await this._rollNpcAttackArmorResponse({message,npcName:"Fall",attackName:"Thrown Off",npcResult:1,damage:1,targetTokenUuid:token.uuid,attackerTokenUuid:""});
        } finally { event.currentTarget.disabled = false; }
      }
      if (action === "cowboy-dismount" && s.cowboyCombat === combat.id && s.cowboyTarget) {
        await this.actor.update({"system.cowboyTarget":"","system.cowboyCombat":""});
        return this.render(false);
      }
      if (!s.predatorAbilityActive || action !== ability) return ui.notifications.warn("This Predator Ability is not available this round.");
      if (action === "stoneTouched") {
        const status = mossStoneTouchedStatus(this.actor,combat);
        if (!status.available) return ui.notifications.warn(status.reason);
        const stones = this.actor.items.filter(i => i.type === "whisperStone" && !i.system?.drained && !i.system?.manualPending && (!i.system?.preset || Boolean(WHISPER_STONES[i.system.preset])));
        const targets = Array.from(game.user?.targets ?? []);
        if (targets.length > 1 || (targets.length === 1 && targets[0].actor?.type !== "adventurer")) return ui.notifications.warn("Clear targets or target one allied Adventurer before Stone Touched.");
        const gm = Array.from(game.users ?? []).find(u=>u.active && u.isGM);
        if (!game.user.isGM && !gm && stones.some(i=>!i.system.preset || ["healing","protection"].includes(i.system.preset)) && this._playerAdventurers().some(a=>!a.isOwner)) return ui.notifications.warn("An active GM is needed for possible party-wide Stone Touched effects.");
        const roll = stones.length > 1 ? await (new Roll("1d"+stones.length)).evaluate() : null;
        const item = stones[roll ? Number(roll.total)-1 : 0];
        // Mark the activation before applying its effect so it cannot be rolled repeatedly.
        await this.actor.update({"system.stoneTouchedCombat":combat.id,"system.stoneTouchedItem":item.id});
        await this._onItemUse({preventDefault(){},stopPropagation(){},currentTarget:{dataset:{itemUse:item.id}}},{preserveCharge:true});
        return this.render(false);
      }
      if (action === "closeTheGap" || action === "rideEmCowboy") {
        const status = mossMovementPredatorStatus(this.actor,action,combat);
        if (!status.available) return ui.notifications.warn(status.reason || "This Predator Ability is not selected.");
        const target = mossSingleAttackTarget(this.actor);
        if (!target) return ui.notifications.warn("Target exactly one NPC.");
        const cowboy = action === "rideEmCowboy";
        if (cowboy && s.cowboyCombat === combat.id && s.cowboyTarget) return ui.notifications.warn("Dismount before mounting another enemy.");
        const ok = await foundry.applications.api.DialogV2.confirm({window:{title:cowboy?"Ride ’em, Cowboy":"Close the Gap"},content:cowboy?"<p>Confirm the target is larger than you and Near.</p>":"<p>Confirm the target is Far and you are closing the distance. Move your token as appropriate.</p>",yes:{label:"Confirm"},no:{label:"Cancel"},rejectClose:false});
        if (!ok) return;
        await this.actor.update(cowboy ? {"system.cowboyTarget":mossTokenUuidFromTarget(target),"system.cowboyCombat":combat.id} : {"system.closeGapTarget":mossTokenUuidFromTarget(target),"system.closeGapRound":combat.id+":"+combat.round});
        await ChatMessage.create({speaker:ChatMessage.getSpeaker({actor:this.actor}),content:mossCard(cowboy?"Ride ’em, Cowboy":"Close the Gap",`<p>${foundry.utils.escapeHTML(target.name)}: ${cowboy?"mounted; target rolls as grappled (RR applies situational modifiers). Your attacks against it gain a Boon.":"free movement from Far; first attack against this target gains two Boons."}</p>`)});
        return this.render(false);
      }
    }

    async _onInclinationAction(event) {
      event.preventDefault();
      const action = event.currentTarget.dataset.inclinationAction;
      const incs = this._activeInclinations();
      if (!game.user.isGM && !this.actor.isOwner) return;
      if (action === "even-arm" && incs.includes("evenTrade") && !this.actor.system.evenTradeState) {
        await this.actor.update({"system.evenTradeState":"armed"}); return this.render(false);
      }
      if (action === "even-cancel" && incs.includes("evenTrade") && this.actor.system.evenTradeState === "armed") {
        await this.actor.update({"system.evenTradeState":""}); return this.render(false);
      }
      if (action === "even-manual" && incs.includes("evenTrade") && this.actor.system.evenTradeState) {
        const owed = this.actor.system.evenTradeState === "owed";
        const ok = await foundry.applications.api.DialogV2.confirm({window:{title:"Even Trade"},content:owed?"<p>Confirm you rolled the owed Bane on a manually resolved action.</p>":"<p>Confirm you used the Boon on a manually resolved action.</p>",yes:{label:"Confirm"},no:{label:"Cancel"},rejectClose:false});
        if (ok) await this.actor.update({"system.evenTradeState":owed?"":"owed"});
        return this.render(false);
      }
      if (action === "salescritter" && incs.includes("salescritter")) return this._onRoll({preventDefault(){},currentTarget:{dataset:{roll:"salescritter"}}});
      if (action === "call-wild" && incs.includes("callOfTheWild")) {
        const ok = await foundry.applications.api.DialogV2.confirm({window:{title:"Call of the Wild"},content:"<p>Confirm you are in the wilderness.</p>",yes:{label:"Call"},no:{label:"Cancel"},rejectClose:false});
        if (!ok) return;
        const roll = await (new Roll("1d6")).evaluate();
        await roll.toMessage({speaker:ChatMessage.getSpeaker({actor:this.actor}),flavor:mossCard("Call of the Wild",`<p>Arrival roll: <strong>${roll.total}</strong>. Higher means faster arrival; the RR decides timing and creature. In combat it attacks your enemies first.</p>`)});
        return;
      }
      if ((action === "biter" && incs.includes("biter")) || (action === "sneak" && incs.includes("sneakAttack"))) {
        const target = mossSingleAttackTarget(this.actor);
        if (!target) return ui.notifications.warn("Target exactly one NPC.");
        const sneak = action === "sneak";
        if (sneak && this.actor.system.path === "shieldBearer") return ui.notifications.warn("Sneak Attack conflicts with Unmovable’s no-crit rule. Resolve with the RR.");
        const ok = await foundry.applications.api.DialogV2.confirm({window:{title:sneak?"Sneak Attack":"Biter"},content:sneak?"<p>Confirm you successfully snuck up on this enemy and no no-crit restriction applies.</p>":"<p>Confirm this creature is currently grappling you. This bite is a free action.</p>",yes:{label:"Confirm hit"},no:{label:"Cancel"},rejectClose:false});
        if (!ok) return;
        const tokenUuid=mossTokenUuidFromTarget(target);
        await mossRequestStrikeDamage(tokenUuid,1);
        await ChatMessage.create({speaker:ChatMessage.getSpeaker({actor:this.actor}),flavor:mossCard(sneak?"Sneak Attack":"Biter",`<p>Automatic hit against <strong>${foundry.utils.escapeHTML(target.name)}</strong>: 1 Strike.</p>${sneak?mossExplodeHtml(this.actor,1,5):"<p>Free action; no attack roll.</p>"}`),content:"",flags:{[SYSTEM_ID]:{attackTargetTokenUuid:tokenUuid}}});
        return;
      }
      if (action === "moss-pack-start") {
        if (!incs.includes("mossPack")) return;
        await this.actor.update({"system.karma":6});
        ui.notifications.info("Moss Pack: session starting Karma set to 6.");
        return this.render(false);
      }
      if (action === "moss-touched-start") {
        if (!incs.includes("mossTouched")) return;
        await this.actor.update({"system.heroDice":2});
        ui.notifications.info("Moss Touched: session starting Hero Dice set to 2.");
        return this.render(false);
      }
      if (action === "chef-start") {
        if (!incs.includes("chef")) return;
        if (this.actor.system.chefStartingGranted) return ui.notifications.warn("Chef starting Sammiches have already been granted.");
        const first = await this._chooseSammichPreset("Chef — Starting Sammich 1");
        if (!first) return;
        const second = await this._chooseSammichPreset("Chef — Starting Sammich 2");
        if (!second) return;
        const a = await this._grantSammich(this.actor, first);
        const b = await this._grantSammich(this.actor, second);
        await this.actor.update({"system.chefStartingGranted":true});
        await ChatMessage.create({speaker:ChatMessage.getSpeaker({actor:this.actor}),content:mossCard("Chef — Starting Sammiches",`<p><strong>${this.actor.name}</strong> starts with:</p><p><strong>${a?.name ?? "Sammich"}<br>${b?.name ?? "Sammich"}</strong></p>`,`success`)});
        return this.render(false);
      }
      if (action === "chef-safezone") {
        if (!incs.includes("chef")) return;
        const party = game.actors.find(a=>a.type==="party");
        const tier = Number(party?.system?.safeZoneTier ?? 0);
        if (tier < 1 || tier > 3) return ui.notifications.warn("Set the Party sheet Safe Zone Tier to 1, 2, or 3 first.");
        const keys = Object.keys(SAMMICHES).filter(k=>k);
        const names = [];
        for (let i=0;i<tier;i++) {
          const key = keys[Math.floor(Math.random()*keys.length)];
          const item = await this._grantSammich(this.actor,key);
          if (item) names.push(item.name);
        }
        await ChatMessage.create({speaker:ChatMessage.getSpeaker({actor:this.actor}),content:mossCard("Chef — Safe Zone Sammiches",`<p>At a Tier ${tier} Safe Zone, <strong>${this.actor.name}</strong> makes ${tier} random Sammich${tier===1?"":"es"}:</p><p><strong>${names.join("<br>")}</strong></p>`,`success`)});
        return this.render(false);
      }
    }

    _heroDiceBlocked(actor = this.actor) {
      if (actor.system.supplyEffects?.brokenSpirits) return true;
      const threats = this._activeHollowThreats();
      return Boolean(threats.hollowEyes || threats.hollowTongue);
    }

    _derivedStatsFor({speciesKey=null, pathKey=null, inclination1=null, inclination2=null, inclination3=null} = {}) {
      const sys = this.actor.system;
      const species = SPECIES[speciesKey ?? sys.species] ?? SPECIES[""];
      const resolvedPathKey = pathKey ?? sys.path;
      const path = PATHS[resolvedPathKey] ?? PATHS[""];
      const thirdInclinationActive = resolvedPathKey === "frogTosser" && sys.frogWayChoice === "inclination";
      let incs = [inclination1 ?? sys.inclination1, inclination2 ?? sys.inclination2, ...(thirdInclinationActive ? [inclination3 ?? sys.inclination3] : [])].filter(Boolean);
      if (sys.supplyEffects?.hollow && sys.suppressedInclination) incs = incs.filter(i => i !== sys.suppressedInclination);
      const toughHide = incs.includes("toughHide") ? 1 : 0;
      const predatorInclination = incs.includes("predator") ? 1 : 0;
      const sammichBonus = Number(sys.sammichTempStrikeBonus ?? 0);
      const starving = Number(sys.supplyEffects?.starving ?? 0);
      return {
        maxStrikes: Math.max(0, Number(path.strikes ?? 3) + Number(species.strikeBonus ?? 0) + toughHide + sammichBonus - starving - Math.max(0,Number(sys.corruptionPermanentLoss??0))),
        predatorDice: Math.max(1, Number(path.predator ?? 1) + Number(species.predatorBonus ?? 0) + predatorInclination),
        armorSave: Number(path.armor ?? 6),
        miraculousSave: Number(path.miraculous ?? 6)
      };
    }

    async _recalculateDerivedStats(overrides = {}, {resetCurrent=false} = {}) {
      const d = this._derivedStatsFor(overrides);
      const current = Number(this.actor.system.strikes?.value ?? d.maxStrikes);
      const updates = {
        "system.strikes.max": d.maxStrikes,
        "system.strikes.value": resetCurrent ? d.maxStrikes : Math.min(current, d.maxStrikes),
        "system.predatorDice": d.predatorDice
      };
      if (overrides.pathKey !== undefined || overrides.speciesKey !== undefined) {
        updates["system.armorSave"] = d.armorSave;
        updates["system.miraculousSave"] = d.miraculousSave;
      }
      await this.actor.update(updates);
    }

    async _onAutofill(event) {
      const field = event.currentTarget;
      const choice = field.value;
      const kind = field.dataset.autofill;
      const currentSpecies = kind === "species" ? choice : this.actor.system.species;
      const currentPath = kind === "path" ? choice : this.actor.system.path;
      const species = SPECIES[currentSpecies] ?? SPECIES[""];
      const path = PATHS[currentPath] ?? PATHS[""];

      const updates = {};
      if (kind === "species") updates["system.species"] = choice;
      if (kind === "path") {
        updates["system.path"] = choice;
      }

      // Recalculate displayed combat stats from Path + Species + numerical Inclination modifiers.
      const inc1 = this.actor.system.inclination1;
      const inc2 = this.actor.system.inclination2;
      const derived = this._derivedStatsFor({speciesKey: currentSpecies, pathKey: currentPath, inclination1: inc1, inclination2: inc2});
      updates["system.strikes.max"] = derived.maxStrikes;
      updates["system.strikes.value"] = derived.maxStrikes;
      updates["system.armorSave"] = derived.armorSave;
      updates["system.miraculousSave"] = derived.miraculousSave;
      updates["system.predatorDice"] = derived.predatorDice;

      await this.actor.update(updates);
      this.render(false);
    }

    _mossScrollElement() {
      const root = this.element?.[0] ?? this.element;
      return root?.querySelector?.(".moss-sheet") ?? null;
    }

    _preserveScrollForNextRender() {
      const scrollTop = Number(this._mossScrollElement()?.scrollTop ?? 0);
      let hookId = null;
      hookId = Hooks.on("renderActorSheet", (app) => {
        if (app !== this) return;
        const el = this._mossScrollElement();
        if (el) el.scrollTop = scrollTop;
        if (hookId !== null) Hooks.off("renderActorSheet", hookId);
      });
      // Safety cleanup in case this sheet never renders again.
      setTimeout(() => { if (hookId !== null) Hooks.off("renderActorSheet", hookId); }, 3000);
    }

    async _onReferenceSelect(event) {
      const field = event.currentTarget;
      const path = field?.name;
      const value = field?.value ?? "";
      if (!path) return;

      // Inclination and Predator Ability choices rerender their rules text. Keep the
      // player's place on the sheet instead of jumping back to the top.
      this._preserveScrollForNextRender();

      const inclinationPaths = ["system.inclination1", "system.inclination2", "system.inclination3"];
      if (inclinationPaths.includes(path) && value) {
        const choices = [this.actor.system.inclination1, this.actor.system.inclination2, this.actor.system.inclination3];
        const idx = Number(path.slice(-1)) - 1;
        choices[idx] = value;
        const activeChoices = choices.filter((v, i) => v && (i < 2 || (this.actor.system.path === "frogTosser" && this.actor.system.frogWayChoice === "inclination")));
        if (new Set(activeChoices).size !== activeChoices.length) {
          ui.notifications.warn("Choose different Inclinations.");
          return this.render(false);
        }
      }
      const selectionUpdates = {[path]: value};
      if (path === "system.predatorAbility") { selectionUpdates["system.closeGapTarget"]=""; selectionUpdates["system.cowboyTarget"]=""; }
      if (inclinationPaths.includes(path) && value === "mossPack" && Number(this.actor.system.karma ?? 0) < 6) selectionUpdates["system.karma"] = 6;
      if (inclinationPaths.includes(path) && value === "mossTouched" && Number(this.actor.system.heroDice ?? 0) < 2) selectionUpdates["system.heroDice"] = 2;
      await this.actor.update(selectionUpdates);
      if (inclinationPaths.includes(path)) {
        const overrides = path.endsWith("1") ? {inclination1:value} : path.endsWith("2") ? {inclination2:value} : {inclination3:value};
        await this._recalculateDerivedStats(overrides, {resetCurrent:false});
      }
      if (path === "system.suppressedInclination") await this._recalculateDerivedStats({}, {resetCurrent:false});
      this.render(false);
    }

    _mossMedicTarget() {
      const targets = Array.from(game.user?.targets ?? []).map(t => t.actor).filter(a => a?.type === "adventurer");
      if (targets.length > 1) {
        ui.notifications.warn("Target only one Adventurer for this Moss Medic action.");
        return null;
      }
      return targets[0] ?? this.actor;
    }

    _mossMedicHealingAllowed(target) {
      if (!target || target.type !== "adventurer") return false;
      if (target.system.path === "corrupted") {
        ui.notifications.warn(`${target.name} is Corrupted and cannot be healed by normal healing.`);
        return false;
      }
      if ([target.system.activeSammichPreset, target.system.activeSammichSecondaryPreset].includes("ghostPepper")) {
        ui.notifications.warn(`${target.name} cannot be healed today because of Ghost Pepper Stack.`);
        return false;
      }
      return true;
    }

    async _onMossMedicAction(event, targetOverride = null) {
      event.preventDefault();
      const action = event.currentTarget.dataset.mossMedicAction;
      if (this.actor.type !== "adventurer" || this.actor.system.path !== "mossMedic") return;

      const uses = Math.max(0, Math.min(6, Number(this.actor.system.mossBagUses ?? 6)));

      if (action === "heal") {
        if (uses <= 0) return ui.notifications.warn("The Bag of Moss is empty.");
        const target = this._mossMedicTarget();
        if (!target || !this._mossMedicHealingAllowed(target)) return;
        const current = Number(target.system.strikes?.value ?? 0);
        const max = Number(target.system.strikes?.max ?? current);
        if (current >= max) return ui.notifications.warn(`${target.name} is already at maximum Strikes.`);
        await target.update({"system.strikes.value": Math.min(max, current + 1)});
        await this.actor.update({"system.mossBagUses": uses - 1});
        await ChatMessage.create({speaker: ChatMessage.getSpeaker({actor:this.actor}), content:mossCard("Bag of Moss", `<p><strong>${this.actor.name}</strong> spends 1 Moss use to heal <strong>${target.name}</strong> for 1 Strike.</p><p>Moss remaining: <strong>${uses - 1}/6</strong>.</p>`, "success")});
        return this.render(false);
      }

      if (action === "regrowth") {
        if (this.actor.system.mossRegrowthUsed) return ui.notifications.warn("Regrowth has already been used this morning.");
        const roll = await (new Roll("1d6")).evaluate();
        const grown = Number(roll.total ?? 0);
        const newUses = Math.min(6, uses + grown);
        await this.actor.update({"system.mossBagUses":newUses,"system.mossRegrowthUsed":true});
        await roll.toMessage({speaker:ChatMessage.getSpeaker({actor:this.actor}), flavor:mossCard("Regrowth", `<p>Regrow <strong>${grown}</strong> Moss use${grown===1?"":"s"}. Bag: <strong>${uses}/6 → ${newUses}/6</strong>.</p><p><small>Regrowth may be used once each morning.</small></p>`, "success")});
        return this.render(false);
      }

      if (action === "absorption") {
        if (uses <= 0) return ui.notifications.warn("The Bag of Moss is empty.");
        const target = targetOverride ?? this._mossMedicTarget();
        if (!target || target.type !== "adventurer") return;
        if (!game.user?.isGM && !target.isOwner) return mossRequestPathTreatment(this.actor,target,"absorption");
        if (target.system.poisonDead) return ui.notifications.warn("Absorption cannot revive a deceased Adventurer.");
        if (target.system.poisonCurePending) return ui.notifications.warn("This Adventurer already has an Absorption cure pending.");
        const poisoned = Boolean(target.system.poisonActive) || Number(target.system.poisonMarks ?? 0) > 0;
        if (!poisoned) return ui.notifications.warn(`${target.name} is not currently Poisoned.`);
        await target.update({"system.poisonCurePending":true});
        await this.actor.update({"system.mossBagUses":uses-1});
        await ChatMessage.create({speaker:ChatMessage.getSpeaker({actor:this.actor}), content:mossCard("Absorption", `<p><strong>${this.actor.name}</strong> spends 1 Moss use to treat <strong>${target.name}</strong>'s Poison.</p><p>The Poison remains active for the rest of the day, but will be completely cured after the next night's sleep.</p><p>Moss remaining: <strong>${uses-1}/6</strong>.</p>`, "success")});
        return this.render(false);
      }

      if (action === "prayer") {
        if (this.actor.system.mossPrayerUsed) return ui.notifications.warn("Prayer has already been used today.");
        const roll = await (new Roll("1d6")).evaluate();
        const result = Number(roll.total ?? 0);
        await this.actor.update({"system.mossPrayerUsed":true});
        let healed = 0, blocked = 0;
        const actors = [];
        const add = a => { if (a?.type === "adventurer" && !actors.some(x => x.uuid === a.uuid)) actors.push(a); };
        add(this.actor);
        for (const token of canvas?.scene?.tokens ?? []) add(token.actor);
        if (result !== 1) {
          for (const target of actors) {
            if (target.system.path === "corrupted" || [target.system.activeSammichPreset,target.system.activeSammichSecondaryPreset].includes("ghostPepper")) { blocked++; continue; }
            const current = Number(target.system.strikes?.value ?? 0);
            const max = Number(target.system.strikes?.max ?? current);
            if (current < max) { await target.update({"system.strikes.value":Math.min(max,current+1)}); healed++; }
          }
        }
        const body = result === 1
          ? `<p>Prayer roll: <strong>1</strong> — the prayer does not heal anyone.</p><p><small>A Hero Die may still be used to reroll this result manually.</small></p>`
          : `<p>Prayer roll: <strong>${result}</strong> — success.</p><p><strong>${healed}</strong> Adventurer${healed===1?"":"s"} in the current scene restored 1 Strike.${blocked ? ` ${blocked} healing effect${blocked===1?" was":"s were"} blocked by Path/item restrictions.` : ""}</p>`;
        await roll.toMessage({speaker:ChatMessage.getSpeaker({actor:this.actor}), flavor:mossCard("Prayer to the Green Voice", body, result===1?"danger":"success")});
        return this.render(false);
      }

      if (action === "edible") {
        if (uses < 3) return ui.notifications.warn("Edible Healing costs 3 Moss uses.");
        const party = game.actors?.find(a => a.type === "party");
        if (!party) return ui.notifications.warn("Create a Party Actor first.");
        if (Number(party.system.supplies?.value ?? 0) > 0) return ui.notifications.warn("Edible Healing is for a night when Supplies are exhausted.");
        if (this._playerAdventurers().some(a => a.system.mossEdibleHealingPending)) return ui.notifications.warn("The party already has a Moss meal prepared for tonight.");
        await this.actor.update({"system.mossBagUses":uses-3,"system.mossEdibleHealingPending":true});
        await ChatMessage.create({speaker:ChatMessage.getSpeaker({actor:this.actor}),content:mossCard("Edible Healing","<p>Spent 3 Moss uses to feed the party tonight. Use Night Without Supplies on the Party sheet to resolve the night's rest without rolling a shortage penalty.</p>","success")});
        return this.render(false);
      }
    }

    _combatMedicTarget() {
      const targets = Array.from(game.user?.targets ?? []).map(t => t.actor).filter(a => a?.type === "adventurer");
      if (targets.length > 1) {
        ui.notifications.warn("Target only one Adventurer for this Combat Medic action.");
        return null;
      }
      return targets[0] ?? this.actor;
    }

    _combatMedicHealingAllowed(target) {
      if (!target || target.type !== "adventurer") return false;
      if (target.system.path === "corrupted") {
        ui.notifications.warn(`${target.name} is Corrupted and cannot be healed by normal healing.`);
        return false;
      }
      if ([target.system.activeSammichPreset, target.system.activeSammichSecondaryPreset].includes("ghostPepper")) {
        ui.notifications.warn(`${target.name} cannot be healed today because of Ghost Pepper Stack.`);
        return false;
      }
      return true;
    }

    async _onCombatMedicAction(event) {
      event.preventDefault();
      const action = event.currentTarget.dataset.combatMedicAction;
      if (this.actor.type !== "adventurer" || this.actor.system.path !== "combatMedic") return;

      const uses = Math.max(0, Math.min(6, Number(this.actor.system.medKitUses ?? 6)));

      if (action === "heal") {
        if (uses <= 0) return ui.notifications.warn("The Med Kit is empty.");
        const target = this._combatMedicTarget();
        if (!target || !this._combatMedicHealingAllowed(target)) return;
        const current = Number(target.system.strikes?.value ?? 0);
        const max = Number(target.system.strikes?.max ?? current);
        const missing = Math.max(0, max - current);
        if (missing <= 0) return ui.notifications.warn(`${target.name} is already at maximum Strikes.`);
        const maxSpend = Math.min(uses, missing);
        let spend = 1;
        if (maxSpend > 1) {
          spend = await foundry.applications.api.DialogV2.prompt({
            window: {title: "Heal with Med Kit"},
            content: `<div style="text-align:center"><p>How many Strikes should <strong>${target.name}</strong> recover?</p><input type="number" name="uses" value="${maxSpend}" min="1" max="${maxSpend}" style="width:70px;text-align:center"></div>`,
            ok: {label:"Heal", callback:(event, button, dialog) => Number(dialog.element.querySelector('[name="uses"]').value)}
          });
          if (!spend) return;
          spend = Math.max(1, Math.min(maxSpend, Number(spend) || 1));
        }
        await target.update({"system.strikes.value": Math.min(max, current + spend)});
        await this.actor.update({"system.medKitUses": uses - spend});
        await ChatMessage.create({speaker: ChatMessage.getSpeaker({actor:this.actor}), content:mossCard("Med Kit", `<p><strong>${this.actor.name}</strong> spends <strong>${spend}</strong> Med Kit use${spend===1?"":"s"} to heal <strong>${target.name}</strong> for ${spend} Strike${spend===1?"":"s"}.</p><p>Med Kit remaining: <strong>${uses-spend}/6</strong>.</p>`, "success")});
        return this.render(false);
      }

      if (action === "rapid") {
        const combat = game.combat;
        if (!combat?.started) return ui.notifications.warn("Rapid Bandage can only be used during an active combat encounter.");
        if (uses <= 0) return ui.notifications.warn("The Med Kit is empty.");
        const roundKey = `${combat.id}:${Number(combat.round ?? 0)}`;
        if (this.actor.system.combatMedicRapidBandageRound === roundKey) return ui.notifications.warn("Rapid Bandage has already been used this round.");
        const target = this._combatMedicTarget();
        if (!target || !this._combatMedicHealingAllowed(target)) return;
        const current = Number(target.system.strikes?.value ?? 0);
        const max = Number(target.system.strikes?.max ?? current);
        if (current >= max) return ui.notifications.warn(`${target.name} is already at maximum Strikes.`);
        await target.update({"system.strikes.value": Math.min(max, current + 1)});
        await this.actor.update({"system.medKitUses": uses - 1, "system.combatMedicRapidBandageRound": roundKey});
        await ChatMessage.create({speaker:ChatMessage.getSpeaker({actor:this.actor}), content:mossCard("Rapid Bandage", `<p><strong>${this.actor.name}</strong> uses their attack action and 1 Med Kit use to heal <strong>${target.name}</strong> for 1 Strike.</p><p>Med Kit remaining: <strong>${uses-1}/6</strong>. Rapid Bandage is now used for this round.</p>`, "success")});
        return this.render(false);
      }

      if (action === "antidote") {
        if (game.combat?.started) return ui.notifications.warn("Antidote can only be used outside combat.");
        if (uses <= 0) return ui.notifications.warn("The Med Kit is empty.");
        const target = this._combatMedicTarget();
        if (!target || !this._combatMedicHealingAllowed(target)) return;
        const poisoned = Boolean(target.system.poisonActive) || Number(target.system.poisonMarks ?? 0) > 0;
        if (!poisoned) return ui.notifications.warn(`${target.name} is not currently Poisoned.`);
        const current = Number(target.system.strikes?.value ?? 0);
        const max = Number(target.system.strikes?.max ?? current);
        const cost = Math.max(1, max - current);
        if (cost > uses) return ui.notifications.warn(`Antidote requires ${cost} Med Kit uses to heal ${target.name} to full, but only ${uses} remain.`);
        await target.update({"system.strikes.value":max,"system.poisonMarks":0,"system.poisonActive":false,"system.poisonDays":0,"system.poisonDailySaveUsed":false,"system.poisonDead":false,"system.poisonTerminal":false,"system.poisonCurePending":false});
        await this.actor.update({"system.medKitUses":uses-cost});
        await ChatMessage.create({speaker:ChatMessage.getSpeaker({actor:this.actor}), content:mossCard("Antidote", `<p><strong>${this.actor.name}</strong> spends <strong>${cost}</strong> Med Kit use${cost===1?"":"s"}, heals <strong>${target.name}</strong> to full Strikes, and completely cures their Poison.</p><p>Med Kit remaining: <strong>${uses-cost}/6</strong>.</p>`, "success")});
        return this.render(false);
      }

      if (action === "surprise") {
        if (uses >= 6) return ui.notifications.warn("The Med Kit is already full.");
        const targetTokens = Array.from(game.user?.targets ?? []).filter(t => t.actor?.type === "enemy");
        if (targetTokens.length !== 1) return ui.notifications.warn("Target exactly one enemy whose confirmed crit you are trading for Surprise Supplies.");
        const targetToken = targetTokens[0];
        const key = targetToken.document?.uuid ?? targetToken.actor?.uuid ?? targetToken.id;
        const used = Array.isArray(this.actor.system.combatMedicSurpriseUsedEnemies) ? [...this.actor.system.combatMedicSurpriseUsedEnemies] : [];
        if (used.includes(key)) return ui.notifications.warn(`Surprise Supplies has already been used against ${targetToken.name} this encounter.`);
        used.push(key);
        await this.actor.update({"system.medKitUses":Math.min(6,uses+1),"system.combatMedicSurpriseUsedEnemies":used});
        await ChatMessage.create({speaker:ChatMessage.getSpeaker({actor:this.actor}), content:mossCard("Surprise Supplies", `<p><strong>${this.actor.name}</strong> trades a confirmed crit against <strong>${targetToken.name}</strong> for <strong>+1 Med Kit use</strong> instead of the extra damage.</p><p>Med Kit: <strong>${uses}/6 → ${Math.min(6,uses+1)}/6</strong>.</p><p><small>This can only be used once per enemy.</small></p>`, "success")});
        return this.render(false);
      }
    }

    async _swarmMasterArmorSaveWithBane() {
      const s = this.actor.system;
      let boons = 0;
      const notes = ["Tandem Troubles: +1 Bane against cleaving/area attacks"];
      if (mossEffectivePredatorAbility(this.actor) === "defiant" && s.predatorAbilityActive && Number(s.strikes?.value ?? 0) === 1) {
        boons += 1;
        notes.push("Defiant: +1 Boon");
      }
      if (s.whisperEffects?.lucky) { boons += 1; notes.push("Whisper Stone of the Lucky: +1 Boon"); }
      const outcome = await this._rollTargetPool("Armor Save — Area/Cleave", Number(s.armorSave ?? 6), boons, 1, notes);
      if (!outcome?.success && s.whisperEffects?.protection) {
        await this.actor.update({"system.whisperEffects.protection": false});
        await ChatMessage.create({speaker:ChatMessage.getSpeaker({actor:this.actor}),content:`<div class="moss-chat"><h3>Whisper Stone of Protection</h3><p>${this.actor.name}'s Armor Save failed, but the orbiting stones take the hit instead. The Protection effect is now spent.</p></div>`});
        this.render(false);
      }
      return outcome;
    }

    async _swarmMasterBugFu() {
      const roll = await (new Roll("1d6")).evaluate();
      const result = Number(roll.total);
      const hit = result === 6;
      let strikes = hit ? 1 : 0;
      const confirms = [];
      if (hit) {
        let confirming = true;
        while (confirming) {
          const r = await (new Roll("1d6")).evaluate();
          const value = Number(r.total);
          confirms.push(value);
          if (value === 6) strikes += 1;
          else confirming = false;
        }
      }
      const critText = hit ? `<br><strong>CRIT!</strong>${confirms.length ? ` Confirmation rolls: ${confirms.join(", ")}.` : ""}` : "";
      const damageText = hit ? `<br>Damage: <strong>${strikes} Strike${strikes===1?"":"s"}</strong>` : "";
      await roll.toMessage({speaker:ChatMessage.getSpeaker({actor:this.actor}),flavor:`<strong>${this.actor.name} — Bug-Fu</strong><br>Extra melee attack; only a natural 6 hits.<br>Rolled <strong>${result}</strong> — <strong>${hit?"HIT":"MISS"}</strong>${critText}${damageText}<br><small>Bug-Fu specifically only hits on a natural 6, regardless of the target's To Hit.</small>`});
    }

    async _swarmMasterSwarmStrike() {
      const s = this.actor.system;
      if (s.supplyEffects?.noAmmo) {
        // Swarm Strike uses the swarm, not ammunition; intentionally ignore No Ammo.
      }
      const targetToken = mossSingleAttackTarget(this.actor);
      if (!targetToken) return ui.notifications.warn("Target exactly one NPC before using Swarm Strike.");
      const target = this._targetToHit(targetToken.actor);
      let boons = 0, banes = 0;
      const notes = ["Swarm Strike: cannot crit"];
      if (s.whisperEffects?.lucky) { boons += 1; notes.push("Whisper Stone of the Lucky: +1 Boon"); }
      const net = boons - banes;
      const diceCount = 1 + Math.abs(net);
      const keepLow = net < 0;
      const formula = diceCount > 1 ? `${diceCount}d6${keepLow?"kl1":"kh1"}` : "1d6";
      const roll = await (new Roll(formula)).evaluate();
      const results = roll.dice[0]?.results?.map(r=>r.result) ?? [roll.total];
      const kept = keepLow ? Math.min(...results) : Math.max(...results);
      let hit = kept === 1 ? false : (kept === 6 ? true : kept >= target);
      if (this._activeSammichPresets().includes("ghostPepper")) { hit = true; notes.push("Ghost Pepper Stack: attack automatically hits"); }
      const poolText = net===0?"1d6":net>0?`${diceCount}d6 keep highest`:`${diceCount}d6 keep lowest`;
      if (!hit) await this._awardFailureKarma(this.actor, "Swarm Strike");
      await roll.toMessage({speaker:ChatMessage.getSpeaker({actor:this.actor}),flavor:`<strong>${this.actor.name} — Swarm Strike</strong> (target ${target}+)<br>${poolText}; kept <strong>${kept}</strong><br><strong>${hit?"HIT":"MISS"}</strong>${hit?"<br>Damage: <strong>1 Strike</strong>":""}<br><small>${notes.join(" • ")}</small>`});
      if (hit) await mossRequestStrikeDamage(mossTokenUuidFromTarget(targetToken), 1);
    }

    async _swarmMasterFistOfFury() {
      const combat = game.combat;
      if (!combat?.started) return ui.notifications.warn("Fist of Fury can only be used during an active combat encounter.");
      if (this.actor.system.swarmFistOfFuryCombatId === combat.id) return ui.notifications.warn("Fist of Fury has already been used in this combat.");
      const targetToken = mossSingleAttackTarget(this.actor);
      if (!targetToken) return ui.notifications.warn("Target exactly one NPC before using Fist of Fury.");
      const target = this._targetToHit(targetToken.actor);
      const roll = await (new Roll("3d6")).evaluate();
      const results = roll.dice[0]?.results?.map(r=>r.result) ?? [];
      let totalStrikes = 0;
      const rows = [];
      for (let i=0;i<results.length;i++) {
        const die = Number(results[i]);
        const hit = die === 1 ? false : (die === 6 ? true : die >= target);
        let strikes = hit ? 1 : 0;
        const confirms = [];
        if (hit && die === 6) {
          let confirming = true;
          while (confirming) {
            const r = await (new Roll("1d6")).evaluate();
            const value = Number(r.total);
            confirms.push(value);
            if (value === 6) strikes += 1;
            else confirming = false;
          }
        }
        totalStrikes += strikes;
        rows.push(`<li>Attack ${i+1}: <strong>${die}</strong> — <strong>${hit?"HIT":"MISS"}</strong>${hit?` — ${strikes} Strike${strikes===1?"":"s"}`:""}${confirms.length?` (confirmations: ${confirms.join(", ")})`:""}</li>`);
      }
      await this.actor.update({"system.swarmFistOfFuryCombatId": combat.id});
      if (results.some(die => !(Number(die) === 6 || (Number(die) !== 1 && Number(die) >= target)))) {
        await this._awardFailureKarma(this.actor, "Fist of Fury");
      }
      await roll.toMessage({speaker:ChatMessage.getSpeaker({actor:this.actor}),flavor:mossCard("Fist of Fury",`<p>Three independent attacks against <strong>${foundry.utils.escapeHTML(targetToken.name ?? targetToken.actor?.name ?? "NPC")}</strong> (To Hit <strong>${target}+</strong>).</p><ul>${rows.join("")}</ul><p><strong>Total Strikes: ${totalStrikes}</strong></p><p><small>Karma may be applied to the individual attack dice manually. Fist of Fury is now used for this combat.</small></p>`,totalStrikes?"success":"danger")});
      if (totalStrikes > 0) await mossRequestStrikeDamage(mossTokenUuidFromTarget(targetToken), totalStrikes);
      this.render(false);
    }

    async _onFrogConfigChange(event) {
      event.preventDefault();
      if (this.actor.type !== "adventurer" || this.actor.system.path !== "frogTosser") return;
      this._preserveScrollForNextRender();
      const field = event.currentTarget;
      const path = field?.name;
      const value = field?.value ?? "";
      if (!path) return;
      const updates = {[path]: value};
      if (path === "system.frogWayChoice") {
        if (value !== "inclination") updates["system.inclination3"] = "";
        if (value !== "boon") updates["system.frogWayBoon"] = "";
      }
      await this.actor.update(updates);
      if (path === "system.frogWayChoice") await this._recalculateDerivedStats({}, {resetCurrent:false});
      this.render(false);
    }

    _frogEnemyTargetToken() {
      const targets = Array.from(game.user?.targets ?? []).filter(t => t.actor?.type === "enemy");
      if (targets.length !== 1) {
        ui.notifications.warn("Target exactly one enemy for this Frog Tosser action.");
        return null;
      }
      return targets[0];
    }

    async _clearFrogAttachment({setReady=true} = {}) {
      const s = this.actor.system;
      if (s.frogMode === "pester" && s.frogTargetUuid) {
        try {
          const oldTarget = await fromUuid(s.frogTargetUuid);
          if (oldTarget?.type === "enemy" && oldTarget.system?.frogPesterOwnerUuid === this.actor.uuid) {
            await oldTarget.update({"system.frogPesterOwnerUuid":"","system.frogPesterOwnerName":""});
          }
        } catch (err) { console.warn("Moss & Stone | Could not clear prior Frog Pester target", err); }
      }
      const updates = {"system.frogMode":"","system.frogTargetUuid":"","system.frogTargetTokenUuid":"","system.frogTargetName":""};
      if (setReady) updates["system.frogStatus"] = "ready";
      await this.actor.update(updates);
    }

    _randomWhisperPreset() {
      const keys = Object.keys(WHISPER_STONES).filter(k => k);
      return keys[Math.floor(Math.random() * keys.length)] ?? "";
    }

    async _priestChooseRandomWhisperEffect(originalPreset = "") {
      const first = originalPreset || this._randomWhisperPreset();
      const firstData = WHISPER_STONES[first] ?? WHISPER_STONES[""];
      const reroll = await Dialog.confirm({
        title: "Essential Tools of the Faith",
        content: `<div class="moss-chat"><p>The stone reveals <strong>${firstData.label}</strong>.</p><p>${firstData.description}</p><p><strong>Reroll this effect once?</strong></p></div>`,
        yes: () => true,
        no: () => false,
        defaultYes: false
      });
      if (!reroll) return first;
      const second = this._randomWhisperPreset();
      const secondData = WHISPER_STONES[second] ?? WHISPER_STONES[""];
      const chooseSecond = await Dialog.confirm({
        title: "Keep the Preferred Effect",
        content: `<div class="moss-chat"><p><strong>Original:</strong> ${firstData.label}</p><p><strong>Reroll:</strong> ${secondData.label}</p><p>Use the <strong>rerolled</strong> effect? Choose No to keep the original.</p></div>`,
        yes: () => true,
        no: () => false,
        defaultYes: true
      });
      return chooseSecond ? second : first;
    }

    async _grantRandomWhisperStones(actor, count = 1) {
      const keys = Object.keys(WHISPER_STONES).filter(k => k);
      const docs = [];
      for (let i=0;i<count;i++) {
        const key = keys[Math.floor(Math.random()*keys.length)];
        const data = WHISPER_STONES[key];
        docs.push({name:data.label,type:"whisperStone",system:{preset:key,description:data.description??"",identified:true,drained:false,table:Number(data.table??0),row:Number(data.row??0)}});
      }
      if (docs.length) await actor.createEmbeddedDocuments("Item", docs);
      return docs.map(d=>d.name);
    }

    async _onScholarAction(event) {
      event.preventDefault();
      if (this.actor.type !== "adventurer" || this.actor.system.path !== "scholar") return;
      const action = event.currentTarget.dataset.scholarAction;
      if (action === "collector-start") {
        if (this.actor.system.scholarCollectorInitialized) return ui.notifications.warn("Collector starting Whisper Stones have already been granted.");
        const names = await this._grantRandomWhisperStones(this.actor, 3);
        await this.actor.update({"system.scholarCollectorInitialized":true});
        await ChatMessage.create({speaker:ChatMessage.getSpeaker({actor:this.actor}),content:mossCard("Collector — Starting Stones",`<p>${this.actor.name} gains 3 random Whisper Stones:</p><p><strong>${names.join("<br>")}</strong></p>`,"success")});
        return this.render(false);
      }
      if (action === "collector-safezone") {
        const party = game.actors.find(a=>a.type==="party");
        const tier = Number(party?.system?.safeZoneTier ?? 0);
        if (tier < 2) return ui.notifications.warn("Collector grants a random Whisper Stone only at a Tier 2 or Tier 3 Safe Zone.");
        const names = await this._grantRandomWhisperStones(this.actor, 1);
        await ChatMessage.create({speaker:ChatMessage.getSpeaker({actor:this.actor}),content:mossCard("Collector — Safe Zone",`<p>${this.actor.name} acquires a random Whisper Stone at this Tier ${tier} Safe Zone:</p><p><strong>${names[0]}</strong></p><p><small>Use this once per Safe Zone visit.</small></p>`,"success")});
        return this.render(false);
      }
      if (action === "tactician") {
        const next = !Boolean(this.actor.system.scholarTacticianPrimed);
        await this.actor.update({"system.scholarTacticianPrimed":next});
        ui.notifications.info(next ? "Tactician primed: the next Predator Round will use this Scholar's Predator Rating and may spend Karma." : "Tactician cancelled.");
        return this.render(false);
      }
    }

    async _onPriestAction(event) {
      event.preventDefault();
      if (this.actor.type !== "adventurer" || this.actor.system.path !== "priest") return;
      const action = event.currentTarget.dataset.priestAction;
      const s = this.actor.system;

      if (action === "stone-1" || action === "stone-2") {
        const idx = action.endsWith("1") ? 1 : 2;
        const chargedPath = `priestStone${idx}Charged`;
        if (s[chargedPath] === false) return ui.notifications.warn(`Faith Stone ${idx} has already been used today. It recharges after a night's rest.`);
        const chosen = await this._priestChooseRandomWhisperEffect();
        const data = WHISPER_STONES[chosen] ?? WHISPER_STONES[""];
        const automated = await this._applyWhisperStoneEffect(chosen);
        await this.actor.update({[`system.${chargedPath}`]: false});
        await ChatMessage.create({speaker:ChatMessage.getSpeaker({actor:this.actor}), content:mossCard(`Essential Tools of the Faith — Stone ${idx}`, `<p><strong>${data.label}</strong></p><p>${data.description}</p>${automated ? `<p><strong>Automated:</strong> ${automated}</p>` : ""}<p><small>This faith stone is spent until the next night's rest.</small></p>`, "success")});
        return this.render(false);
      }

      if (action === "miracle") {
        if (s.priestMiracleUsed) return ui.notifications.warn("A miracle has already been petitioned for this scene. The core rules allow only one miracle per scene/situation.");
        const prayerDice = Math.max(1, Math.min(3, Number(s.priestMiracleUrgency ?? 1)));
        const aloofDice = Math.max(1, Math.min(12, Number(s.priestMiracleAloofness ?? 3)));
        const prayer = await (new Roll(`${prayerDice}d6`)).evaluate();
        const aloof = await (new Roll(`${aloofDice}d6`)).evaluate();
        const prayerResults = prayer.dice[0]?.results?.map(r => Number(r.result)) ?? [Number(prayer.total)];
        const aloofResults = aloof.dice[0]?.results?.map(r => Number(r.result)) ?? [Number(aloof.total)];
        const prayerHigh = Math.max(...prayerResults), aloofHigh = Math.max(...aloofResults);
        const hasOne = prayerResults.includes(1);
        const success = !hasOne && prayerHigh >= aloofHigh;
        await this.actor.update({
          "system.priestMiracleUsed": true,
          "system.priestMiracleLastPrayer": prayerResults,
          "system.priestMiracleLastAloofness": aloofResults,
          "system.priestMiracleLastAloofnessHigh": aloofHigh
        });
        const request = String(s.priestMiracleRequest ?? "").trim() || "No prayer request entered.";
        await prayer.toMessage({speaker:ChatMessage.getSpeaker({actor:this.actor}), flavor:mossCard("I Believe in Miracles", `<p><strong>Prayer:</strong> ${request.replace(/\n/g,"<br>")}</p><p>Urgency: <strong>${prayerDice}d6</strong> → ${prayerResults.join(", ")} (high ${prayerHigh})</p><p>Aloofness: <strong>${aloofDice}d6</strong> → ${aloofResults.join(", ")} (high ${aloofHigh})</p><p class="moss-result ${success ? "success" : "failure"}">${success ? "MIRACLE PETITION SUCCEEDS" : "MIRACLE PETITION FAILS"}</p>${hasOne ? "<p><strong>A prayer die rolled 1, which automatically fails the petition.</strong></p>" : ""}<p><small>No Karma may be used. A Hero Die may reroll one prayer die. A sufficient offering may allow the once-per-day Blessing Reroll of all prayer dice. Miracles cannot cause harm or damage; the RR has final approval.</small></p>`, success ? "success" : "danger")});
        return this.render(false);
      }

      if (action === "blessing-reroll") {
        if (s.priestMiracleBlessingUsed) return ui.notifications.warn("The once-per-day miracle Blessing Reroll has already been used.");
        const previous = Array.isArray(s.priestMiracleLastPrayer) ? s.priestMiracleLastPrayer : [];
        const aloofHigh = Number(s.priestMiracleLastAloofnessHigh ?? 0);
        if (!previous.length || !aloofHigh) return ui.notifications.warn("Make a miracle petition first. The Blessing rerolls all prayer dice from that petition.");
        const prayerDice = previous.length;
        const reroll = await (new Roll(`${prayerDice}d6`)).evaluate();
        const results = reroll.dice[0]?.results?.map(r => Number(r.result)) ?? [Number(reroll.total)];
        const high = Math.max(...results);
        const hasOne = results.includes(1);
        const success = !hasOne && high >= aloofHigh;
        await this.actor.update({"system.priestMiracleBlessingUsed": true,"system.priestMiracleLastPrayer":results});
        await reroll.toMessage({speaker:ChatMessage.getSpeaker({actor:this.actor}), flavor:mossCard("Miracle — Blessed Offering Reroll", `<p>Prayer dice rerolled: ${results.join(", ")} (high <strong>${high}</strong>)</p><p>Aloofness to equal or beat: <strong>${aloofHigh}</strong></p><p class="moss-result ${success ? "success" : "failure"}">${success ? "MIRACLE PETITION SUCCEEDS" : "MIRACLE PETITION FAILS"}</p>${hasOne ? "<p>A prayer die rolled 1, automatically failing the petition.</p>" : ""}<p><small>This once-per-day reroll assumes the RR approved the offering as sufficient.</small></p>`, success ? "success" : "danger")});
        return this.render(false);
      }
    }

    _corruptedPowerLabel() {
      return CORRUPTED_POWERS[this.actor.system.corruptedPower]?.label || "Corrupted Whisper Stone";
    }

    async _corruptedStartCast({purpose="casting"} = {}) {
      if (this.actor.system.corruptedTransformed) return ui.notifications.warn(`${this.actor.name} has become a Hollow Tongue and is no longer under player control.`);
      const power = this.actor.system.corruptedPower;
      if (!power) return ui.notifications.warn("Choose your Corrupted Whisper Stone power first.");
      if (this.actor.system.corruptedCastingPending) return ui.notifications.warn("Resolve the current Corrupted casting before starting another.");
      const dice = Math.max(1, Math.min(12, Number(this.actor.system.corruptedCastingDice ?? 1) || 1));
      const intent = String(this.actor.system.corruptedCastingIntent ?? "").trim();
      const roll = await (new Roll(`${dice}d6`)).evaluate();
      const results = roll.dice[0]?.results?.map(r => Number(r.result)) ?? [];
      const ones = results.filter(v => v === 1).length;
      await this.actor.update({
        "system.corruptedCastingPending": true,
        "system.corruptedCastingResults": results,
        "system.corruptedCastingPurpose": purpose,
        "system.corruptedCastingPendingIntent": intent
      });
      const purposeText = purpose === "armor" ? "Dancing with the Devil — Armor Save" : purpose === "miraculous" ? "Dancing with the Devil — Miraculous Save" : "Corrupted Whisper Stone Casting";
      const autoText = purpose === "armor" ? "The Armor Save succeeds through corrupted power." : purpose === "miraculous" ? "The Miraculous Save succeeds through corrupted power." : "The intended corrupted effect works.";
      await roll.toMessage({speaker:ChatMessage.getSpeaker({actor:this.actor}), flavor:mossCard(purposeText, `<p><strong>${this._corruptedPowerLabel()}</strong></p>${intent ? `<p><strong>Intent:</strong> ${intent.replace(/\n/g,"<br>")}</p>` : ""}<p>${autoText}</p><p>Casting dice: <strong>${results.join(", ") || roll.total}</strong></p><p>${ones ? `<strong>${ones} die${ones===1?"":"s"} rolled 1.</strong> You may spend Hero Dice to reroll individual 1s before resolving.` : "No 1s were rolled. Resolve the casting with no corruption damage."}</p><small>The Corrupted Path overrides the normal restriction and may spend Hero Dice specifically to reroll 1s from this casting. Karma cannot be used.</small>`, ones ? "danger" : "success")});
      this.render(false);
    }

    async _corruptedRerollOne() {
      const results = Array.isArray(this.actor.system.corruptedCastingResults) ? [...this.actor.system.corruptedCastingResults].map(Number) : [];
      const idx = results.findIndex(v => v === 1);
      if (idx < 0) return ui.notifications.warn("There are no 1s left to reroll.");
      if (this._heroDiceBlocked()) return ui.notifications.warn("Hero Dice cannot be rolled right now (Broken Spirits or Hollow threat restriction).");
      const hero = Number(this.actor.system.heroDice ?? 0);
      if (hero < 1) return ui.notifications.warn("You have no Hero Dice to spend.");
      const roll = await (new Roll("1d6")).evaluate();
      results[idx] = Number(roll.total);
      await this.actor.update({"system.heroDice":hero-1,"system.corruptedCastingResults":results});
      const remaining = results.filter(v => v === 1).length;
      await roll.toMessage({speaker:ChatMessage.getSpeaker({actor:this.actor}), flavor:mossCard("Just a Little More", `<p>Spend <strong>1 Hero Die</strong> to reroll one corrupted casting result of 1.</p><p>New result: <strong>${roll.total}</strong></p><p>Current pool: <strong>${results.join(", ")}</strong></p><p>${remaining ? `${remaining} result${remaining===1?" remains":"s remain"} at 1.` : "No 1s remain."}</p>`, remaining ? "danger" : "success")});
      this.render(false);
    }

    async _corruptedResolveCast() {
      if (!this.actor.system.corruptedCastingPending) return ui.notifications.warn("There is no Corrupted casting waiting to be resolved.");
      const results = Array.isArray(this.actor.system.corruptedCastingResults) ? this.actor.system.corruptedCastingResults.map(Number) : [];
      const ones = results.filter(v => v === 1).length;
      const old = Number(this.actor.system.strikes?.value ?? 0);
      const next = Math.max(0, old - ones);
      const flawCount = Number(this.actor.system.corruptedFlawCount ?? 0) + ones;
      const transformed = next <= 0 && ones > 0;
      const updates = {
        "system.strikes.value": next,
        "system.corruptedFlawCount": flawCount,
        "system.corruptedCastingPending": false,
        "system.corruptedCastingResults": [],
        "system.corruptedCastingPurpose": "",
        "system.corruptedCastingPendingIntent": ""
      };
      if (transformed) updates["system.corruptedTransformed"] = true;
      await this.actor.update(updates);
      const damageText = ones ? `<p><strong>One With the Stone:</strong> ${this.actor.name} takes <strong>${ones} Strike${ones===1?"":"s"}</strong> as normal damage and gains <strong>${ones} additional Flaw${ones===1?"":"s"}</strong>.</p><p>The RR also introduces <strong>${ones} complication${ones===1?"":"s"}</strong> affecting allies, enemies, or the environment rather than directly harming the caster.</p>` : `<p>No 1s remain. The casting resolves without corruption damage or a new Flaw.</p>`;
      const transformText = transformed ? `<p class="moss-result failure"><strong>A DEAL KEPT:</strong> ${this.actor.name} has reached 0 Strikes and becomes a Hollow Tongue. The character is no longer under player control.</p>` : "";
      await ChatMessage.create({speaker:ChatMessage.getSpeaker({actor:this.actor}), content:mossCard("Corrupted Casting Resolved", `${damageText}${transformText}`, transformed ? "danger" : ones ? "danger" : "success")});
      this.render(false);
    }

    async _onCorruptedAction(event) {
      event.preventDefault();
      if (this.actor.type !== "adventurer" || this.actor.system.path !== "corrupted") return;
      const action = event.currentTarget.dataset.corruptedAction;
      if (action === "cast") return this._corruptedStartCast({purpose:"casting"});
      if (action === "stone-armor") return this._corruptedStartCast({purpose:"armor"});
      if (action === "stone-miraculous") return this._corruptedStartCast({purpose:"miraculous"});
      if (action === "reroll-one") return this._corruptedRerollOne();
      if (action === "resolve") return this._corruptedResolveCast();
      if (action === "daily-recovery") return this._recoverCorrupted(this.actor);
      if (action === "clear-transformation") {
        if (!game.user?.isGM) return ui.notifications.warn("Only the GM should return a transformed Corrupted character to player control.");
        await this.actor.update({"system.corruptedTransformed":false});
        return this.render(false);
      }
    }

    async _onReptileRiderAction(event) {
      event.preventDefault();
      const action = event.currentTarget.dataset.reptileRiderAction;
      if (this.actor.type !== "adventurer" || this.actor.system.path !== "reptileRider") return;
      const s = this.actor.system;

      if (action === "mount" || action === "dismount") {
        const mounted = action === "mount";
        await this.actor.update({"system.reptileMounted": mounted});
        await ChatMessage.create({speaker:ChatMessage.getSpeaker({actor:this.actor}), content:mossCard(mounted ? "Mount Up" : "Dismount", `<p><strong>${this.actor.name}</strong> is now <strong>${mounted ? "mounted on" : "dismounted from"}</strong> their reptile companion.</p>${mounted ? "<p>Mounted Calvary, Scary Scales, and Evasive Maneuvers are active.</p>" : "<p>The reptile now uses the Rider's Armor and Miraculous Save ratings. Rider and reptile may move independently, but only one may take the attack action.</p>"}`, "success")});
        return this.render(false);
      }

      if (action === "bite") {
        const targetToken = mossSingleAttackTarget(this.actor);
        if (!targetToken) return ui.notifications.warn("Target exactly one NPC before using Reptile Bite.");
        const target = this._targetToHit(targetToken.actor);
        const roll = await (new Roll("2d6kh1")).evaluate();
        const results = roll.dice[0]?.results?.map(r=>r.result) ?? [roll.total];
        const kept = Math.max(...results);
        const success = kept === 1 ? false : (kept === 6 ? true : kept >= target);
        let strikes = success ? 1 : 0;
        const confirms = [];
        if (success && kept === 6) {
          let confirming = true;
          while (confirming) {
            const cr = await (new Roll("1d6")).evaluate();
            const value = Number(cr.total);
            confirms.push(value);
            if (value === 6) strikes += 1;
            else confirming = false;
          }
        }
        if (!success) await this._awardFailureKarma(this.actor, "Reptile Bite");
        await roll.toMessage({speaker:ChatMessage.getSpeaker({actor:this.actor}), flavor:mossCard("Trusted Companion — Reptile Bite", `<p>Target <strong>${foundry.utils.escapeHTML(targetToken.name ?? targetToken.actor?.name ?? "NPC")}</strong> — To Hit <strong>${target}+</strong></p><p>2d6 keep highest (Trusted Companion Boon): ${results.join(", ")} → <strong>${kept}</strong></p><p class="moss-result ${success ? "success" : "failure"}">${success ? "HIT" : "MISS"}</p>${success ? `<p>Damage: <strong>${strikes} Strike${strikes===1?"":"s"}</strong></p>` : ""}${confirms.length ? `<p>Crit confirmations: ${confirms.join(", ")}</p>` : ""}<p><small>The reptile shares your attack action; this bite is the attack action for the turn.</small></p>`, success ? "success" : "danger")});
        if (success && strikes > 0) await mossRequestStrikeDamage(mossTokenUuidFromTarget(targetToken), strikes);
        return;
      }

      if (action === "reptile-armor") {
        if (s.reptileMounted) return ui.notifications.warn("Bonded gives the reptile your Armor Save while dismounted. Dismount first to use this companion save button.");
        return this._rollTargetPool("Reptile Armor Save — Bonded", Number(s.armorSave ?? 6), 0, 0, ["Dismounted reptile uses the Rider's Armor Save"]);
      }

      if (action === "reptile-miraculous") {
        if (s.reptileMounted) return ui.notifications.warn("Bonded gives the reptile your Miraculous Save while dismounted. Dismount first to use this companion save button.");
        return this._rollTargetPool("Reptile Miraculous Save — Bonded", Number(s.miraculousSave ?? 6), 0, 0, ["Dismounted reptile uses the Rider's Miraculous Save"]);
      }

      if (action === "post-special") {
        const ability = String(s.reptileSpecialAbility ?? "").trim();
        if (!ability) return ui.notifications.warn("Enter the reptile's special ability first.");
        await ChatMessage.create({speaker:ChatMessage.getSpeaker({actor:this.actor}), content:mossCard("Trusted Companion — Special Ability", `<p><strong>${this.actor.name}'s reptile:</strong> ${ability.replace(/\n/g,"<br>")}</p><p><small>Reptile-related actions roll with a Boon when a roll is required.</small></p>`, "success")});
      }
    }

    async _onFrogTosserAction(event) {
      event.preventDefault();
      if (this.actor.type !== "adventurer" || this.actor.system.path !== "frogTosser") return;
      const action = event.currentTarget.dataset.frogTosserAction;
      const s = this.actor.system;

      if (action === "recall") {
        if (s.frogStatus === "knockedOut") return ui.notifications.warn("The frog is knocked out for the rest of the scene and cannot be recalled yet.");
        await this._clearFrogAttachment({setReady:true});
        await ChatMessage.create({speaker:ChatMessage.getSpeaker({actor:this.actor}),content:mossCard("Recall Frog",`<p><strong>${this.actor.name}</strong> recalls their frog. The frog is <strong>Ready</strong>.</p>`,"quiet")});
        return this.render(false);
      }

      if (action === "pester" || action === "expose") {
        if (s.frogStatus === "knockedOut") return ui.notifications.warn("The frog is knocked out for the rest of the scene.");
        const targetToken = this._frogEnemyTargetToken();
        if (!targetToken) return;
        await this._clearFrogAttachment({setReady:false});
        const target = targetToken.actor;
        await this.actor.update({"system.frogStatus":"onTarget","system.frogMode":action,"system.frogTargetUuid":target.uuid,"system.frogTargetTokenUuid":mossTokenUuidFromTarget(targetToken),"system.frogTargetName":target.name});
        const body = action === "pester"
          ? `<p><strong>${this.actor.name}</strong> sends their frog onto <strong>${target.name}</strong>.</p><p>While the frog remains there, ${target.name}'s attacks against ${this.actor.name} suffer <strong>1 Bane</strong>.</p><p><small>For automatic enemy attack handling, target ${this.actor.name}'s token before rolling the enemy's attack.</small></p>`
          : `<p><strong>${this.actor.name}</strong> sends their frog onto <strong>${target.name}</strong>.</p><p>${this.actor.name}'s attacks against ${target.name} <strong>crit and crit-confirm on 5+</strong>.</p><p><small>Target ${target.name}'s token before rolling the attack so Expose applies automatically.</small></p>`;
        await ChatMessage.create({speaker:ChatMessage.getSpeaker({actor:this.actor}),content:mossCard(action === "pester" ? "Pester" : "Expose",body,"success")});
        return this.render(false);
      }

      if (action === "sacrifice") {
        if (s.frogStatus === "knockedOut") return ui.notifications.warn("The frog is already knocked out for this scene.");
        const targetToken = this._frogEnemyTargetToken();
        if (!targetToken) return;
        const target = targetToken.actor;
        await this._clearFrogAttachment({setReady:false});
        await mossRequestStrikeDamage(mossTokenUuidFromTarget(targetToken),1);
        await this.actor.update({"system.frogStatus":"knockedOut","system.frogMode":"","system.frogTargetUuid":"","system.frogTargetTokenUuid":"","system.frogTargetName":""});
        await ChatMessage.create({speaker:ChatMessage.getSpeaker({actor:this.actor}),content:mossCard("Sacrifice",`<p>After a failed Armor Save, <strong>${this.actor.name}'s frog</strong> takes the blow and deals <strong>1 Strike</strong> to <strong>${target.name}</strong>.</p><p>The frog is <strong>Knocked Out</strong> for the rest of the scene.</p>`,"success")});
        return this.render(false);
      }
    }

    async _onSwarmMasterAction(event) {
      event.preventDefault();
      if (this.actor.type !== "adventurer" || this.actor.system.path !== "swarmMaster") return;
      const action = event.currentTarget.dataset.swarmMasterAction;
      if (action === "fist") return this._swarmMasterFistOfFury();
      if (action === "tandem-armor") return this._swarmMasterArmorSaveWithBane();
    }

    _harvesterAdventurerTarget() {
      const targets = Array.from(game.user?.targets ?? []).map(t => t.actor).filter(a => a?.type === "adventurer");
      if (targets.length > 1) {
        ui.notifications.warn("Target only one Adventurer for this Harvester action.");
        return null;
      }
      return targets[0] ?? this.actor;
    }

    async _onHarvesterAction(event, targetOverride = null) {
      event.preventDefault();
      const action = event.currentTarget.dataset.harvesterAction;
      if (this.actor.type !== "adventurer" || this.actor.system.path !== "harvester") return;
      const uses = Math.max(0, Math.min(6, Number(this.actor.system.poisonKitUses ?? 6)));
      const harvests = Math.max(0, Number(this.actor.system.harvestUses ?? 0));

      if (action === "coat-damage" || action === "coat-bane") {
        if (uses <= 0) return ui.notifications.warn("The Poison Kit is empty.");
        if (this.actor.system.harvesterCoating) return ui.notifications.warn("A weapon is already coated. Resolve that coating before preparing another.");
        const mode = action === "coat-damage" ? "damage" : "bane";
        await this.actor.update({"system.harvesterCoating": mode});
        await ChatMessage.create({speaker:ChatMessage.getSpeaker({actor:this.actor}), content:mossCard("Poison Kit — Weapon Coated", `<p><strong>${this.actor.name}</strong> coats a weapon as a free action.</p><p>On the next applicable hit, choose already primed: <strong>${mode === "damage" ? "+1 Strike" : "Bane to all of the enemy's actions"}</strong>.</p><p><small>Melee: the use is consumed on a hit. Ranged: the use is consumed even on a miss.</small></p>`, "quiet")});
        return this.render(false);
      }

      if (action === "clear-coating") {
        if (!this.actor.system.harvesterCoating) return ui.notifications.warn("No Poison coating is currently primed.");
        await this.actor.update({"system.harvesterCoating":""});
        return this.render(false);
      }

      if (action === "harvest-offense" || action === "harvest-defense") {
        const tool = action === "harvest-offense" ? "offense" : "defense";
        await this.actor.update({"system.harvestedTool":tool});
        await ChatMessage.create({speaker:ChatMessage.getSpeaker({actor:this.actor}), content:mossCard("Tools of the Trade", `<p><strong>${this.actor.name}</strong> harvests an <strong>${tool === "offense" ? "offensive" : "defensive"}</strong> tool from the remains.</p><p>It grants <strong>2 Boons</strong> to the appropriate offense or defense roll. If <strong>any die rolls a 1</strong>, the harvested tool breaks after the action, even if another die succeeds.</p><p><small>Only the Harvester can use this tool. Hero Dice may be spent normally to reroll 1s if desired.</small></p>`, "success")});
        return this.render(false);
      }

      if (action === "clear-tool") {
        if (!this.actor.system.harvestedTool) return ui.notifications.warn("No harvested tool is currently recorded.");
        await this.actor.update({"system.harvestedTool":""});
        return this.render(false);
      }

      if (action === "take-harvest") {
        await this.actor.update({"system.harvestUses": harvests + 1});
        await ChatMessage.create({speaker:ChatMessage.getSpeaker({actor:this.actor}), content:mossCard("Harvest Remains", `<p><strong>${this.actor.name}</strong> collects a usable harvest from a defeated enemy.</p><p>Available harvests: <strong>${harvests + 1}</strong>.</p>`, "quiet")});
        return this.render(false);
      }

      if (action === "blood") {
        if (harvests <= 0) return ui.notifications.warn("No harvested remains are available to consume.");
        const target = this._harvesterAdventurerTarget();
        if (!target) return;
        if (target.system.path === "corrupted") return ui.notifications.warn(`${target.name} is Corrupted and cannot be healed by normal healing.`);
        if ([target.system.activeSammichPreset,target.system.activeSammichSecondaryPreset].includes("ghostPepper")) return ui.notifications.warn(`${target.name} cannot be healed today because of Ghost Pepper Stack.`);
        const current=Number(target.system.strikes?.value??0), max=Number(target.system.strikes?.max??current);
        if (current >= max) return ui.notifications.warn(`${target.name} is already at maximum Strikes.`);
        await target.update({"system.strikes.value":Math.min(max,current+1)});
        await this.actor.update({"system.harvestUses":harvests-1});
        await ChatMessage.create({speaker:ChatMessage.getSpeaker({actor:this.actor}), content:mossCard("Blood for Blood", `<p><strong>${this.actor.name}</strong> consumes one harvest to heal <strong>${target.name}</strong> for 1 Strike.</p><p>Harvests remaining: <strong>${harvests-1}</strong>.</p>`, "success")});
        return this.render(false);
      }

      if (action === "poison-refill") {
        if (harvests <= 0) return ui.notifications.warn("No harvested remains are available to consume.");
        if (uses >= 6) return ui.notifications.warn("The Poison Kit is already full.");
        const roll = await (new Roll("2d6kl1")).evaluate();
        const results=roll.dice[0]?.results?.map(r=>r.result)??[roll.total];
        const kept=Math.min(...results);
        const restored=Math.min(6-uses,kept);
        await this.actor.update({"system.harvestUses":harvests-1,"system.poisonKitUses":Math.min(6,uses+kept)});
        await roll.toMessage({speaker:ChatMessage.getSpeaker({actor:this.actor}), flavor:mossCard("You Don't Need That Anymore", `<p>Consume one harvest from a <strong>poison-capable enemy</strong>. Rolled ${results.join(", ")}; keep lowest <strong>${kept}</strong>.</p><p>Poison Kit restores <strong>${restored}</strong> use${restored===1?"":"s"}: ${uses}/6 → <strong>${Math.min(6,uses+kept)}/6</strong>.</p><p><small>The RR/player confirms that the harvested enemy had Poison capabilities.</small></p>`, "success")});
        return this.render(false);
      }

      if (action === "poison-removal") {
        if (game.combat?.started) return ui.notifications.warn("Poison Removal can only be used outside combat.");
        const target=targetOverride ?? this._harvesterAdventurerTarget();
        if (!target || target.type !== "adventurer") return;
        if (!game.user?.isGM && !target.isOwner) return mossRequestPathTreatment(this.actor,target,"poison-removal");
        if (!target.system.poisonActive && Number(target.system.poisonMarks??0)<=0) return ui.notifications.warn(`${target.name} is not currently Poisoned.`);
        if (target.system.poisonDead) return ui.notifications.warn("Poison Removal cannot revive a deceased Adventurer.");
        const tn=Math.max(2,Math.min(6,Number(this.actor.system.miraculousSave??6)));
        const roll=await (new Roll("1d6")).evaluate();
        const die=Number(roll.total);
        const success=die===6 || (die!==1 && die>=tn);
        const updates={"system.poisonMarks":0,"system.poisonActive":false,"system.poisonDays":0,"system.poisonDailySaveUsed":false,"system.poisonDead":false,"system.poisonTerminal":false,"system.poisonCurePending":false};
        if (!success) updates["system.strikes.value"]=Math.max(0,Number(target.system.strikes?.value??0)-1);
        await target.update(updates);
        await this.actor.update({"system.poisonKitUses":Math.min(6,uses+1)});
        await roll.toMessage({speaker:ChatMessage.getSpeaker({actor:this.actor}), flavor:mossCard("Poison Removal", `<p><strong>${this.actor.name}</strong> attempts a second Poison Save for <strong>${target.name}</strong> after their failed normal Poison Save.</p><p>Target ${tn}+; rolled <strong>${die}</strong> — <strong>${success?"SUCCESS":"FAILURE"}</strong>.</p><p>Poison is removed either way and the Poison Kit gains <strong>+1 use</strong>${uses>=6?" (already at maximum)":""}.</p>${success?"":`<p><strong>${target.name}</strong> also loses 1 Strike.</p>`}<p><small>Karma and Hero Dice cannot modify this Poison Save.</small></p>`, success?"success":"danger")});
        return this.render(false);
      }
    }

    async _onFlawAction(event) {
      event.preventDefault();
      const action = event.currentTarget.dataset.flawAction;
      if (action === "reset") {
        await this.actor.update({"system.flawUsed": false});
        return this.render(false);
      }
      if (action !== "invoke") return;
      if (this.actor.system.flawUsed) {
        return ui.notifications.warn("This Flaw has already been invoked this scene. Reset it when a new scene begins.");
      }

      const roll = await (new Roll("2d6kl1")).evaluate();
      const results = roll.dice[0]?.results?.map(r => r.result) ?? [];
      const kept = Math.min(...results);
      const heroDiceGained = results.filter(r => r === 6).length;
      const updates = {
        "system.karma": Number(this.actor.system.karma ?? 0) + 2,
        "system.flawUsed": true
      };
      if (heroDiceGained) updates["system.heroDice"] = Number(this.actor.system.heroDice ?? 0) + heroDiceGained;
      await this.actor.update(updates);

      const flawLabel = this.actor.system.flawName?.trim() || "Flaw";
      await roll.toMessage({
        speaker: ChatMessage.getSpeaker({actor: this.actor}),
        flavor: `<strong>${flawLabel} invoked</strong><br>Roll with a Bane: keep lowest = <strong>${kept}</strong><br>Gain <strong>2 Karma</strong>${heroDiceGained ? ` and <strong>${heroDiceGained} Hero Die${heroDiceGained === 1 ? "" : "s"}</strong>` : ""}.<br><small>Apply the kept die against the action's normal target number. A Flaw may be used once per scene.</small>`
      });
      this.render(false);
    }

    async _onWarriorAction(event) {
      event.preventDefault();
      const action = event.currentTarget.dataset.warriorAction;
      const s = this.actor.system;
      if (s.path === "shieldBearer") {
        if (action === "new-shield") {
          await this.actor.update({"system.shieldIntact":true});
          await ChatMessage.create({speaker:ChatMessage.getSpeaker({actor:this.actor}),content:mossCard("Shield Ready",`<p><strong>${this.actor.name}</strong> has a shield again. Extra Defense, Shield Expertise and Staying Alive are active.</p>`,"success")});
          return this.render(false);
        }
        if (action === "shield-expertise") {
          if (s.shieldIntact === false) return ui.notifications.warn("Shield Expertise is unavailable while the shield is broken.");
          if (s.shieldExpertiseUsed) return ui.notifications.warn("Shield Expertise has already been used this scene.");
          const targetActor = Array.from(game.user?.targets ?? []).map(t=>t.actor).find(a=>a?.type==="adventurer") ?? this.actor;
          const current = Number(targetActor.system.strikes?.value ?? 0), max = Number(targetActor.system.strikes?.max ?? current);
          if (current < max) await targetActor.update({"system.strikes.value":Math.min(max,current+1)});
          await this.actor.update({"system.shieldExpertiseUsed":true});
          await ChatMessage.create({speaker:ChatMessage.getSpeaker({actor:this.actor}),content:mossCard("Shield Expertise",`<p><strong>${this.actor.name}</strong> uses the shield to absorb <strong>1 Strike</strong> from a failed Armor Save for <strong>${targetActor.name}</strong>.</p><p>${current < max ? "The prevented Strike has been restored automatically." : "No Strike was currently missing, so the prevention is recorded without changing Strikes."}</p>`,"success")});
          return this.render(false);
        }
        if (action === "intercept") {
          const ally = Array.from(game.user?.targets ?? []).map(t=>t.actor).find(a=>a?.type==="adventurer" && a.uuid!==this.actor.uuid);
          let boons = s.shieldIntact === false ? 0 : 1;
          const notes = ["Intercept: use the Shield Bearer's own Armor Save", ...(s.shieldIntact === false ? ["Shield broken: Extra Defense inactive"] : ["Extra Defense: +1 Boon"] )];
          const out = await this._rollTargetPool(`Intercept Armor Save${ally?` for ${ally.name}`:""}`, Number(s.armorSave ?? 5), boons, 0, notes);
          await ChatMessage.create({speaker:ChatMessage.getSpeaker({actor:this.actor}),content:mossCard("Intercept",`<p><strong>${this.actor.name}</strong> ${ally?`intercepts the attack on <strong>${ally.name}</strong>`:"intercepts an adjacent ally's attack"}. ${out?.success?"The Armor Save succeeds.":"The Armor Save fails."}</p><p><small>Karma may be spent on this save as normal; adjust Karma manually if used.</small></p>`,out?.success?"success":"danger")});
          return out;
        }
        if (action === "shield-miraculous") {
          if (s.shieldIntact === false) return ui.notifications.warn("Staying Alive requires an intact shield.");
          return this._rollMiraculousSave(true);
        }
        if (action === "not-today-break" || action === "not-today-karma") {
          if (s.shieldNotTodayUsed) return ui.notifications.warn("Not Today! has already been used this scene.");
          if (s.shieldIntact === false) return ui.notifications.warn("Not Today! requires an intact shield.");
          const ally = Array.from(game.user?.targets ?? []).map(t=>t.actor).find(a=>a?.type==="adventurer") ?? this.actor;
          if (action === "not-today-karma") {
            const karma=Number(s.karma??0); if (karma<5) return ui.notifications.warn("Not Today! needs 5 Karma to avoid breaking the shield.");
            await this.actor.update({"system.karma":karma-5,"system.shieldNotTodayUsed":true});
            await ChatMessage.create({speaker:ChatMessage.getSpeaker({actor:this.actor}),content:mossCard("Not Today!",`<p><strong>${this.actor.name}</strong> protects <strong>${ally.name}</strong> from all attack damage for one round and spends <strong>5 Karma</strong> to keep the shield intact.</p><p><small>The RR resolves prevention manually before accepting pending damage. The ability may be declared after damage is rolled; area/cleave absorption requires narrative approval.</small></p>`,"success")});
          } else {
            await this.actor.update({"system.shieldIntact":false,"system.shieldNotTodayUsed":true});
            await ChatMessage.create({speaker:ChatMessage.getSpeaker({actor:this.actor}),content:mossCard("Not Today!",`<p><strong>${this.actor.name}</strong> protects <strong>${ally.name}</strong> from all attack damage for one round. The shield is <strong>destroyed</strong>.</p><p>All absorbed damage is reflected to the attacker. The RR resolves prevention and reflection manually, including suitable area/cleave attacks and hits whose damage has already been rolled.</p><p><small>Extra Defense, Shield Expertise and Staying Alive are inactive until a new shield is found.</small></p>`,"danger")});
          }
          return this.render(false);
        }
      }
      if (s.path === "barbarian") {
        if (action === "too-angry") {
          const roll=await (new Roll("1d6")).evaluate(); const val=Number(roll.total), success=val===6;
          await roll.toMessage({speaker:ChatMessage.getSpeaker({actor:this.actor}),flavor:mossCard("Too Angry to Die",`<p>About to lose the last Strike: rolled <strong>${val}</strong>.</p><p><strong>${success?"6 — Ignore the hit and immediately make an attack back!":"The hit is not prevented."}</strong></p>`,success?"success":"danger")});
          return;
        }
        if (action === "bloodlust") {
          await this.actor.update({"system.barbarianBloodlustPrimed":true});
          await ChatMessage.create({speaker:ChatMessage.getSpeaker({actor:this.actor}),content:mossCard("Bloodlust",`<p>After a killing blow, <strong>${this.actor.name}</strong> primes the free Bloodlust attack against an adjacent enemy not already attacked this turn.</p><p>The next Attack roll is consumed as the Bloodlust attack. If it hits, it is a guaranteed crit and confirms normally.</p>`,"success")});
          return this.render(false);
        }
      }
      if (s.path === "hollowTongueHunter") {
        if (action === "nimble") {
          return this._rollMiraculousSave(false,true);
        }
        if (action === "jump") {
          if (s.hunterAirborne) return ui.notifications.warn("The Hollow Hunter is already airborne. Use Crash Down on the next turn.");
          await this.actor.update({"system.hunterAirborne":true});
          await ChatMessage.create({speaker:ChatMessage.getSpeaker({actor:this.actor}),content:mossCard("Jump",`<p><strong>${this.actor.name}</strong> leaps high into the air and is out of reach until their next turn.</p><p>On the next turn, use <strong>Crash Down</strong> on a Near or Far enemy. The landing counts as movement and attack and automatically hits for a crit.</p>`,"success")});
          return this.render(false);
        }
        if (action === "crash") {
          if (!s.hunterAirborne) return ui.notifications.warn("Use Jump first; Crash Down occurs on the next turn.");
          const landingTarget = mossSingleAttackTarget(this.actor);
          if (!landingTarget) return ui.notifications.warn("Target exactly one NPC for Crash Down.");
          let strikes=1, confirms=[]; let confirming=true;
          while(confirming){ const r=await (new Roll("1d6")).evaluate(); const v=Number(r.total); confirms.push(v); if(v===6) strikes+=1; else confirming=false; await r.toMessage({speaker:ChatMessage.getSpeaker({actor:this.actor}),flavor:mossCard("Jump — Crit Confirmation",`<p>Confirmation roll: <strong>${v}</strong>${v===6?" — +1 Strike and roll again.":" — chain ends."}</p>`,v===6?"success":"quiet")}); }
          await this.actor.update({"system.hunterAirborne":false});
          await mossRequestStrikeDamage(mossTokenUuidFromTarget(landingTarget),strikes);
          await ChatMessage.create({speaker:ChatMessage.getSpeaker({actor:this.actor}),content:mossCard("Jump — Crash Down",`<p><strong>${this.actor.name}</strong> crashes onto a Near or Far enemy. The landing automatically hits for a <strong>crit</strong>.</p><p>Damage: <strong>${strikes} Strike${strikes===1?"":"s"}</strong>. Confirmation rolls: ${confirms.join(", ")}.</p><p><small>This landing uses both movement and attack for the turn.</small></p>`,"success")});
          return this.render(false);
        }
        if (action === "polearm-approach" || action === "polearm-retreat") {
          const desc=action==="polearm-approach"?"an enemy entering your extended reach before it reaches a nearby target":"an enemy trying to move away from you";
          await ChatMessage.create({speaker:ChatMessage.getSpeaker({actor:this.actor}),content:mossCard("Polearm Expert — Reaction",`<p><strong>${this.actor.name}</strong> may make a free polearm attack against ${desc}.</p>${action==="polearm-retreat"?"<p>If the attack hits, the enemy cannot move away.</p>":""}<p><small>Set Attack Style to Polearm and make the free Attack roll; Polearm Expert's Boon is applied automatically.</small></p>`,"quiet")});
          return;
        }
      }
    }

    _npcAttacks() {
      return Array.isArray(this.actor.system?.attacks) ? foundry.utils.deepClone(this.actor.system.attacks) : [];
    }

    async _onNpcAttackField(event) {
      if (this.actor.type !== "enemy") return;
      const row = event.currentTarget.closest("[data-npc-attack-index]");
      const index = Number(row?.dataset.npcAttackIndex ?? -1);
      const field = event.currentTarget.dataset.npcAttackField;
      const attacks = this._npcAttacks();
      if (!attacks[index] || !field) return;
      let value;
      if (event.currentTarget.type === "checkbox") value = Boolean(event.currentTarget.checked);
      else if (event.currentTarget.type === "number") value = Math.max(1, Math.min(20, Number(event.currentTarget.value || 1)));
      else value = String(event.currentTarget.value ?? "");
      attacks[index][field] = value;
      await this.actor.update({"system.attacks": attacks});
    }

    async _onNpcAttackAction(event) {
      event.preventDefault();
      if (this.actor.type !== "enemy") return;
      const action = event.currentTarget.dataset.npcAttackAction;
      const attacks = this._npcAttacks();
      if (action === "add") {
        this._preserveScrollForNextRender();
        attacks.push({name:"New Attack", dice:1, contested:false});
        await this.actor.update({"system.attacks": attacks});
        return this.render(false);
      }
      const row = event.currentTarget.closest("[data-npc-attack-index]");
      const index = Number(row?.dataset.npcAttackIndex ?? -1);
      if (!attacks[index]) return;
      if (action === "remove") {
        this._preserveScrollForNextRender();
        attacks.splice(index, 1);
        await this.actor.update({"system.attacks": attacks});
        return this.render(false);
      }
      if (action !== "roll") return;

      const attack = attacks[index];
      const baseDice = Math.max(1, Math.min(20, Number(attack.dice ?? 1)));
      const defenders = Array.from(game.user?.targets ?? []).filter(t => t.actor?.type === "adventurer");
      const pester = !attack.contested && defenders.length === 1 && mossPesterApplies(this.actor, defenders[0].actor);
      const dice = pester ? (baseDice > 1 ? baseDice - 1 : 2) : baseDice;
      const keepLow = pester && baseDice === 1;
      const formula = dice > 1 ? `${dice}d6${keepLow ? "kl1" : "kh1"}` : "1d6";
      const roll = await (new Roll(formula)).evaluate();
      const results = roll.dice[0]?.results?.map(r => Number(r.result)) ?? [Number(roll.total ?? 0)];
      const kept = keepLow ? Math.min(...results) : Math.max(...results);
      const attackName = String(attack.name || "Attack");
      const poolText = results.length > 1 ? `${results.join(", ")} → kept <strong>${kept}</strong>` : `<strong>${kept}</strong>`;

      let body = `<p>${dice}d6 keep ${keepLow ? "lowest" : "highest"}: ${poolText}</p>${pester ? "<p>Pester: +1 Bane against the Frog Tosser.</p>" : ""}`;
      if (attack.contested) {
        const contestButton = `<button type="button" class="moss-npc-contest-button" data-npc-name="${foundry.utils.escapeHTML(this.actor.name)}" data-attack-name="${foundry.utils.escapeHTML(attackName)}" data-npc-result="${kept}">Contest Roll</button>`;
        body += `<p><strong>Contested:</strong> a player may respond below.</p>${contestButton}`;
      } else {
        const targets = Array.from(game.user?.targets ?? []).filter(t => t.actor?.type === "adventurer");
        if (targets.length !== 1) return ui.notifications.warn("Target exactly one Adventurer before rolling an NPC attack.");
        const target = targets[0];
        const targetTokenUuid = target.document?.uuid ?? "";
        const attackerToken = this.actor.token?.document ?? Array.from(canvas?.tokens?.placeables ?? []).find(t => t.actor?.id === this.actor.id)?.document ?? null;
        const attackerTokenUuid = attackerToken?.uuid ?? "";
        const escapedNpc = foundry.utils.escapeHTML(this.actor.name);
        const escapedAttack = foundry.utils.escapeHTML(attackName);
        const escapedTarget = foundry.utils.escapeHTML(target.name ?? target.actor?.name ?? "Adventurer");
        const targetToHit = this._targetToHit(target.actor);
        const hitsToHit = kept !== 1 && kept >= targetToHit;
        let defenseControl = `<p class="moss-contest-result"><strong>MISS</strong> — ${escapedTarget} does not need to roll Armor.</p>`;
        if (hitsToHit) {
          const threshold = target.actor.system.damagedEquipmentCritVulnerable ? 5 : 6;
          defenseControl = kept >= threshold
            ? `<p><strong>To Hit ${targetToHit}+:</strong> HIT.</p><p><strong>Critical!</strong> The GM may explode the attack before the Armor Roll.</p><button type="button" class="moss-npc-explode-button" data-threshold="${threshold}" data-npc-name="${escapedNpc}" data-attack-name="${escapedAttack}" data-npc-result="${kept}" data-damage="1" data-history="" data-target-token-uuid="${targetTokenUuid}" data-attacker-token-uuid="${attackerTokenUuid}">Explode Dice</button>`
            : `<p><strong>To Hit ${targetToHit}+:</strong> HIT.</p><button type="button" class="moss-npc-armor-button" data-npc-name="${escapedNpc}" data-attack-name="${escapedAttack}" data-npc-result="${kept}" data-damage="1" data-target-token-uuid="${targetTokenUuid}" data-attacker-token-uuid="${attackerTokenUuid}">${escapedTarget}: Roll Armor</button>`;
        }
        body += `<p><strong>Target:</strong> ${escapedTarget} — To Hit <strong>${targetToHit}+</strong></p><div class="moss-npc-defense">${defenseControl}</div>`;
      }
      await roll.toMessage({
        speaker: ChatMessage.getSpeaker({actor:this.actor}),
        flavor: mossCard(`${this.actor.name} — ${attackName}`, body)
      });
    }

    async _onFieldChange(event) {
      const field = event.currentTarget;
      const path = field?.name;
      if (!path) return;
      let value;
      if (field.type === "checkbox") value = field.checked;
      else if (field.type === "number") value = field.value === "" ? null : Number(field.value);
      else value = field.value;
      await this.actor.update({[path]: value});
      if (this.actor.type === "party" && path === "system.safeZoneTier" && Number(value) >= 2) {
        await mossRequestPartyAction(this.actor.uuid, "enter-safe-zone");
      }
    }

    async _rollNpcAttackArmorResponse({message, npcName, attackName, npcResult, damage, targetTokenUuid, attackerTokenUuid}) {
      if (this.actor.type !== "adventurer") return;
      const s = this.actor.system;
      let boons = 0;
      const notes = [];
      if (mossEffectivePredatorAbility(this.actor) === "defiant" && s.predatorAbilityActive && Number(s.strikes?.value ?? 0) === 1) { boons += 1; notes.push("Defiant: +1 Boon"); }
      if (s.whisperEffects?.lucky) { boons += 1; notes.push("Whisper Stone of the Lucky: +1 Boon"); }
      if (s.path === "frogTosser" && s.frogWayChoice === "boon" && s.frogWayBoon === "armor") { boons += 1; notes.push("The Way of the Frog: chosen Armor Save Boon"); }
      if (s.path === "shieldBearer" && s.shieldIntact !== false) { boons += 1; notes.push("Extra Defense: shield grants +1 Boon"); }
      if (s.path === "hollowTongueHunter" && mossFightingHollow()) { boons += 1; notes.push("Legendary: +1 Boon against The Hollow"); }
      const scarredArmorBoon = this._scarredBoonCount("armor");
      if (scarredArmorBoon) { boons += scarredArmorBoon; notes.push(`Scarred: +${scarredArmorBoon} Armor Save Boon${scarredArmorBoon===1?"":"s"}`); }

      const trade = await this._evenTradeModifier(notes);
      const net = boons + trade;
      const diceCount = 1 + Math.abs(net);
      const formula = diceCount > 1 ? `${diceCount}d6${net < 0 ? "kl1" : "kh1"}` : "1d6";
      let roll = await (new Roll(formula)).evaluate();
      let results = roll.dice[0]?.results?.map(r=>Number(r.result)) ?? [Number(roll.total ?? 0)];
      let kept = net < 0 ? Math.min(...results) : Math.max(...results);

      // Reptile Rider's Evasive Maneuvers still gets its once-per-round free reroll of a 1.
      if (s.path === "reptileRider" && s.reptileMounted && kept === 1 && game.combat?.started) {
        const roundKey = `${game.combat.id}:${Number(game.combat.round ?? 0)}`;
        if (s.reptileEvasiveRound !== roundKey) {
          roll = await (new Roll("1d6")).evaluate();
          results = [Number(roll.total ?? 0)];
          kept = results[0];
          notes.push("Evasive Maneuvers: free reroll of 1");
          await this.actor.update({"system.reptileEvasiveRound":roundKey});
        }
      }

      void showSupplemental3DRoll(roll);
      const armorTarget = Number(s.armorSave ?? 6);
      const meetsArmor = kept !== 1 && kept >= armorTarget;
      let blocked = meetsArmor;
      let protectionUsed = false;
      if (!blocked && s.whisperEffects?.protection) {
        blocked = true;
        protectionUsed = true;
        await this.actor.update({"system.whisperEffects.protection":false});
        notes.push("Whisper Stone of Protection absorbed the hit");
      }

      // Shield Bearer retaliation on a natural kept 6. Use the exact attacking token when possible.
      if (blocked && kept === 6 && s.path === "shieldBearer" && s.shieldIntact !== false && attackerTokenUuid && await mossConfirmShieldRetaliation()) {
        await mossRequestStrikeDamage(attackerTokenUuid, 1);
        notes.push("Extra Defense: 1 Strike returned to attacker");
      }

      const poolText = results.length > 1 ? `${results.join(", ")} → kept ${kept}` : `${kept}`;
      const noteText = notes.length ? `<p><small>${notes.join(" • ")}</small></p>` : "";
      const protectionText = protectionUsed ? `<p><strong>Whisper Stone of Protection</strong> takes the hit instead.</p>` : "";
      const fall = Boolean(message.getFlag?.(SYSTEM_ID,"cowboyFall"));
      const armorContext = fall ? "Thrown-off Armor Save." : "The NPC attack already cleared To Hit.";
      let resolved;
      if (blocked) {
        resolved = `<div class="moss-npc-defense resolved"><p><strong>${foundry.utils.escapeHTML(this.actor.name)} Armor:</strong> ${diceCount}d6 keep ${net < 0 ? "lowest" : "highest"} — ${poolText}</p><p>Armor target <strong>${armorTarget}+</strong>. ${armorContext}</p><p class="moss-contest-result"><strong>BLOCKED</strong></p>${protectionText}${noteText}</div>`;
      } else {
        const hero = Number(this.actor.system?.heroDice ?? 0);
        const canHero = hero > 0 && !mossHeroDiceBlocked(this.actor);
        if (fall && !canHero) {
          const applied = await mossRequestStrikeDamage(targetTokenUuid,damage);
          if (applied) {
            resolved = `<div class="moss-npc-defense resolved"><p><strong>${foundry.utils.escapeHTML(this.actor.name)} Armor:</strong> ${poolText} vs ${armorTarget}+</p><p class="moss-contest-result"><strong>ARMOR FAILED — ${damage} STRIKE</strong></p>${noteText}</div>`;
            await mossUpdateNpcDefenseCard(message,targetTokenUuid,resolved);
            return {roll,result:kept,blocked:false,damage,pendingHero:false};
          }
        }
        const naturalOneNote = kept === 1 ? `<p><small><strong>Natural 1:</strong> Karma cannot improve this die.</small></p>` : "";
        const heroButton = canHero ? `<button type="button" class="moss-npc-armor-hero-button" data-actor-uuid="${this.actor.uuid}" data-npc-name="${foundry.utils.escapeHTML(npcName)}" data-npc-result="${Number(npcResult)}" data-damage="${damage}" data-armor-target="${armorTarget}" data-target-token-uuid="${targetTokenUuid}" data-attacker-token-uuid="${attackerTokenUuid}">Use Hero Die (${hero})</button>` : "";
        resolved = `<div class="moss-npc-defense"><p><strong>${foundry.utils.escapeHTML(this.actor.name)} Armor:</strong> ${diceCount}d6 keep ${net < 0 ? "lowest" : "highest"} — ${poolText}</p><p>Armor target <strong>${armorTarget}+</strong>. ${armorContext}</p><p class="moss-contest-result"><strong>ARMOR FAILED</strong></p>${naturalOneNote}${noteText}<span class="moss-chat-actions"><button type="button" class="moss-npc-armor-accept-button" data-actor-uuid="${this.actor.uuid}" data-damage="${damage}" data-target-token-uuid="${targetTokenUuid}">Take Hit (${damage})</button>${heroButton}</span></div>`;
      }
      await mossUpdateNpcDefenseCard(message, targetTokenUuid, resolved);
      return {roll, result:kept, blocked, damage, pendingHero:!blocked};
    }

    async _onRoll(event) {
      event.preventDefault();
      if (!game.user.isGM && (this.actor.system.corruptedStoneHollowed || this.actor.system.corruptedTransformed)) return ui.notifications.warn("This character has Hollowed. The RR takes control.");
      const kind = event.currentTarget.dataset.roll;
      const s = this.actor.system;
      if (["d6","boon","bane","salescritter"].includes(kind)) {
        const lucky = this.actor.type === "adventurer" && this.actor.system.whisperEffects?.lucky ? 1 : 0;
        const frogCheckBoon = this.actor.type === "adventurer" && this.actor.system.path === "frogTosser" && this.actor.system.frogWayChoice === "boon" && this.actor.system.frogWayBoon === "checks" ? 1 : 0;
        const scarredCheckBoon = this.actor.type === "adventurer" ? this._scarredBoonCount("checks") : 0;
        const boons = (kind === "boon" || kind === "salescritter" ? 1 : 0) + lucky + frogCheckBoon + scarredCheckBoon;
        const banes = kind === "bane" ? 1 : 0;
        const notes = [];
        if (lucky) notes.push("Whisper Stone of the Lucky: +1 Boon");
        if (frogCheckBoon) notes.push("The Way of the Frog: chosen general-check Boon");
        if (scarredCheckBoon) notes.push(`Scarred: +${scarredCheckBoon} Boon${scarredCheckBoon===1?"":"s"} to general checks`);
        const label = kind === "salescritter" ? "Salescritter — lying or deceit" : kind === "d6" ? "Check" : kind === "boon" ? "Check with Boon" : "Check with Bane";
        if (kind === "d6") notes.push("General 1d6 checks never explode");
        return this._rollUntargetedPool(label, boons, banes, notes);
      }
      if (kind === "armor") {
        let boons = 0;
        const notes = [];
        if (this.actor.type === "adventurer" && mossEffectivePredatorAbility(this.actor) === "defiant" && s.predatorAbilityActive && Number(s.strikes?.value ?? 0) === 1) {
          boons += 1;
          notes.push("Defiant: +1 Boon");
        }
        if (this.actor.type === "adventurer" && s.whisperEffects?.lucky) { boons += 1; notes.push("Whisper Stone of the Lucky: +1 Boon"); }
        if (this.actor.type === "adventurer" && s.path === "frogTosser" && s.frogWayChoice === "boon" && s.frogWayBoon === "armor") { boons += 1; notes.push("The Way of the Frog: chosen Armor Save Boon"); }
        if (this.actor.type === "adventurer" && s.path === "shieldBearer" && s.shieldIntact !== false) { boons += 1; notes.push("Extra Defense: shield grants +1 Boon"); }
        if (this.actor.type === "adventurer" && s.path === "hollowTongueHunter" && mossFightingHollow()) { boons += 1; notes.push("Legendary: +1 Boon against The Hollow"); }
        const scarredArmorBoon = this.actor.type === "adventurer" ? this._scarredBoonCount("armor") : 0;
        if (scarredArmorBoon) { boons += scarredArmorBoon; notes.push(`Scarred: +${scarredArmorBoon} Armor Save Boon${scarredArmorBoon===1?"":"s"}`); }
        let outcome = await this._rollTargetPool("Armor Save", Number(s.armorSave ?? 6), boons, 0, notes, false);
        if (outcome?.success && Number(outcome.result) === 6 && this.actor.type === "adventurer" && s.path === "shieldBearer" && s.shieldIntact !== false) {
          const enemyTargets = Array.from(game.user?.targets ?? []).filter(t => t.actor?.type === "enemy");
          if (enemyTargets.length === 1 && await mossConfirmShieldRetaliation()) {
            const enemy = enemyTargets[0].actor;
            await mossRequestStrikeDamage(mossTokenUuidFromTarget(enemyTargets[0]), 1);
            await ChatMessage.create({speaker:ChatMessage.getSpeaker({actor:this.actor}),content:mossCard("Extra Defense",`<p><strong>${this.actor.name}</strong> rolls a 6 on the Armor Save. The shield punishes <strong>${enemy.name}</strong> for <strong>1 Strike</strong>.</p>`,"success")});
          } else if (enemyTargets.length !== 1) {
            await ChatMessage.create({speaker:ChatMessage.getSpeaker({actor:this.actor}),content:mossCard("Extra Defense",`<p><strong>${this.actor.name}</strong> rolls a 6 on the Armor Save. If the attacker was in melee range, Extra Defense deals <strong>1 Strike</strong>. Apply it manually or target exactly one enemy before the save.</p>`,"success")});
          }
        }
        if (this.actor.type === "adventurer" && s.path === "reptileRider" && s.reptileMounted && Number(outcome?.result) === 1 && game.combat?.started) {
          const roundKey = `${game.combat.id}:${Number(game.combat.round ?? 0)}`;
          if (s.reptileEvasiveRound !== roundKey) {
            const reroll = await (new Roll("1d6")).evaluate();
            const value = Number(reroll.total);
            const success = value === 6 || (value !== 1 && value >= Number(s.armorSave ?? 6));
            await this.actor.update({"system.reptileEvasiveRound":roundKey});
            await reroll.toMessage({speaker:ChatMessage.getSpeaker({actor:this.actor}), flavor:mossCard("Evasive Maneuvers — Free Reroll", `<p>The mounted Rider rerolls an Armor Save result of 1 once this round without spending a Hero Die.</p><p>Reroll: <strong>${value}</strong> vs ${Number(s.armorSave ?? 6)}+ — <strong>${success ? "SUCCESS" : "FAILURE"}</strong></p>`, success ? "success" : "danger")});
            outcome = {roll:reroll,result:value,success,net:0};
          }
        }
        if (!outcome?.success && this.actor.type === "adventurer" && this.actor.system.whisperEffects?.protection) {
          await this.actor.update({"system.whisperEffects.protection": false});
          await ChatMessage.create({speaker:ChatMessage.getSpeaker({actor:this.actor}),content:`<div class="moss-chat"><h3>Whisper Stone of Protection</h3><p>${this.actor.name}'s Armor Save failed, but the orbiting stones take the hit instead. The Protection effect is now spent.</p></div>`});
          this.render(false);
        }
        return outcome;
      }
      if (kind === "miraculous") return this._rollMiraculousSave(false);
      if (kind === "poison") return this._rollPoisonSave();
      if (kind === "predator") return this._rollCheck("Predator Roll", Number(s.predatorDice ?? 1), "high");
      if (kind === "forage") return this._rollForage(event.currentTarget.dataset.rollMode || "normal");
    }

    async _rollMiraculousSave(shieldAssisted = false, jumpAssisted = false) {
      const s = this.actor.system;
        let boons = shieldAssisted ? 1 : 0;
        const notes = shieldAssisted ? ["Staying Alive: shield-assisted Miraculous Save"] : [];
        if (jumpAssisted) { boons += 1; notes.push("Nimble: jumping Miraculous Save"); }
        const incs = this._activeInclinations();
        const sammiches = this._activeSammichPresets();
        if (this.actor.type === "adventurer" && s.species === "hare") { boons += 1; notes.push("Lucky Rabbit Feet: +1 Boon"); }
        if (this.actor.type === "adventurer" && incs.includes("greensFavored")) { boons += 1; notes.push("The Green's Favored: +1 Boon"); }
        if (this.actor.type === "adventurer" && sammiches.includes("champion")) { boons += 1; notes.push("Champion Sammich: +1 Boon"); }
        if (this.actor.type === "adventurer" && s.whisperEffects?.lucky) { boons += 1; notes.push("Whisper Stone of the Lucky: +1 Boon"); }
        if (this.actor.type === "adventurer" && s.path === "frogTosser" && s.frogWayChoice === "boon" && s.frogWayBoon === "miraculous") { boons += 1; notes.push("The Way of the Frog: chosen Miraculous Save Boon"); }
        if (this.actor.type === "adventurer" && s.path === "hollowTongueHunter" && mossFightingHollow()) { boons += 1; notes.push("Legendary: +1 Boon against The Hollow"); }
        const scarredMiraculousBoon = this.actor.type === "adventurer" ? this._scarredBoonCount("miraculous") : 0;
        if (scarredMiraculousBoon) { boons += scarredMiraculousBoon; notes.push(`Scarred: +${scarredMiraculousBoon} Miraculous Save Boon${scarredMiraculousBoon===1?"":"s"}`); }
        return this._rollTargetPool(jumpAssisted ? "Nimble — Jumping Miraculous Save" : shieldAssisted ? "Staying Alive — Shield Miraculous Save" : "Miraculous Save", Number(s.miraculousSave ?? 6), boons, 0, notes);
    }

    async _onAttack(event) {
      event.preventDefault();
      if (!game.user.isGM && (this.actor.system.corruptedStoneHollowed || this.actor.system.corruptedTransformed)) return ui.notifications.warn("This character has Hollowed. The RR takes control.");
      const s = this.actor.system;
      const mode = event.currentTarget.dataset.attack || "normal";
      const damageTargetToken = mossSingleAttackTarget(this.actor);
      if (!damageTargetToken) return ui.notifications.warn(`Target exactly one ${this.actor.type === "enemy" ? "Adventurer" : "NPC"} before attacking.`);
      const damageTargetTokenUuid = mossTokenUuidFromTarget(damageTargetToken);
      let target = this._targetToHit(damageTargetToken.actor);
      const style = s.attackStyle || "melee";
      const meleeStyles = ["melee", "largeMelee", "natural", "polearm"];
      const rangedStyles = ["ranged", "mountedRanged", "swarmStrike"];
      const isSwarmStrike = this.actor.type === "adventurer" && s.path === "swarmMaster" && style === "swarmStrike";
      const isMelee = meleeStyles.includes(style);
      const isRanged = rangedStyles.includes(style);
      const incs = this._activeInclinations();

      if (this.actor.type === "adventurer" && s.path === "shieldBearer" && isRanged) {
        return ui.notifications.warn("Shield Bearers can only use melee attacks.");
      }
      if (this.actor.type === "adventurer" && isRanged && s.supplyEffects?.noAmmo && !isSwarmStrike) {
        return ui.notifications.warn("No Ammo is active. Ranged attacks are currently impossible.");
      }

      let boons = 0;
      let banes = 0;
      const notes = [];
      if (damageTargetToken.actor?.type === "adventurer" && this._activeInclinations(damageTargetToken.actor).includes("combatTested") && Number(damageTargetToken.actor.system?.toHit ?? 3) < 4) notes.push("Combat Tested: effective To Hit 4+");
      if (isSwarmStrike) notes.push("Swarm Strike: ranged attack using the swarm; ignores No Ammo and cannot crit");
      if (this.actor.type === "enemy" && s.harvesterPoisonBane) { banes += 1; notes.push("Harvester Poison: +1 Bane to all actions"); }
      if (this.actor.type === "enemy" && mossPesterApplies(this.actor, damageTargetToken.actor)) {
        banes += 1; notes.push("Pester: +1 Bane against the Frog Tosser");
      }
      const sammiches = this._activeSammichPresets();
      if (this.actor.type === "adventurer" && s.whisperEffects?.lucky) { boons += 1; notes.push("Whisper Stone of the Lucky: +1 Boon"); }

      // Standard attack-training Boons do not stack with one another. Collapse them to a single Boon.
      let trainedBoon = false;
      if (this.actor.type === "adventurer") {
        if (isMelee && incs.includes("meleeTraining")) { trainedBoon = true; notes.push("Melee Training"); }
        if (isRanged && incs.includes("rangedTraining")) { trainedBoon = true; notes.push("Ranged Training"); }
        if (s.path === "barbarian" && ["melee","largeMelee","polearm"].includes(style)) { trainedBoon = true; notes.push("Everything is a Weapon"); }
        if (s.path === "hollowTongueHunter" && style === "polearm") { trainedBoon = true; notes.push("Polearm Expert"); }
        if (s.path === "hollowTongueHunter" && isMelee && mossFightingHollow()) { boons += 1; notes.push("Legendary: +1 Boon to melee attacks against The Hollow"); }
        if (s.path === "reptileRider" && isRanged) { trainedBoon = true; notes.push("Ranger Training"); }
        if (s.path === "swarmMaster" && style === "natural") { trainedBoon = true; notes.push("Scrappy"); }
        if (s.path === "frogTosser" && ((s.frogTraveler === "melee" && isMelee) || (s.frogTraveler === "ranged" && isRanged))) { trainedBoon = true; notes.push(`Traveler: Boon to ${s.frogTraveler} attacks`); }
        if (s.path === "frogTosser" && s.frogWayChoice === "boon" && ((s.frogWayBoon === "melee" && isMelee) || (s.frogWayBoon === "ranged" && isRanged))) { trainedBoon = true; notes.push("The Way of the Frog: chosen attack Boon"); }
        if (trainedBoon) boons += 1;
        const scarredAttackType = isMelee ? "melee" : isRanged ? "ranged" : "";
        const scarredAttackBoon = scarredAttackType ? this._scarredBoonCount(scarredAttackType) : 0;
        if (scarredAttackBoon) { boons += scarredAttackBoon; notes.push(`Scarred: +${scarredAttackBoon} ${scarredAttackType} attack Boon${scarredAttackBoon===1?"":"s"}`); }
        if (isMelee && s.supplyEffects?.fatigued) { banes += 1; notes.push("Fatigued: +1 Bane"); }
      }

      if (mode === "boon") { boons += 1; notes.push("Manual Boon"); }
      if (mode === "bane") { banes += 1; notes.push("Manual Bane"); }

      if (this.actor.type === "adventurer") {
        const trade = s.path === "shieldBearer" && isMelee && s.evenTradeState === "owed" ? 0 : await this._evenTradeModifier(notes);
        if (trade > 0) boons += trade; else banes -= trade;
        const combat = game.combat;
        const ability = mossEffectivePredatorAbility(this.actor);
        if (combat?.started && ability === "closeTheGap" && s.closeGapTarget === damageTargetTokenUuid && s.closeGapRound === combat.id+":"+combat.round) {
          await this.actor.update({"system.closeGapTarget":"","system.closeGapRound":""});
          if (s.predatorAbilityActive) { boons += 2; notes.push("Close the Gap: +2 Boons to first attack"); }
        }
        if (combat?.started && ability === "rideEmCowboy" && s.cowboyCombat === combat.id && s.cowboyTarget === damageTargetTokenUuid && s.predatorAbilityActive) { boons += 1; notes.push("Ride ’em, Cowboy: +1 Boon against mounted enemy"); }
      }
      // Shield Bearer melee attacks are immune to Banes.
      if (this.actor.type === "adventurer" && s.path === "shieldBearer" && isMelee && banes) {
        notes.push(`Unmovable: ignored ${banes} Bane${banes === 1 ? "" : "s"}`);
        banes = 0;
      }

      const net = boons - banes;
      const diceCount = 1 + Math.abs(net);
      const keep = net < 0 ? "low" : "high";
      const formula = diceCount > 1 ? `${diceCount}d6${keep === "low" ? "kl1" : "kh1"}` : "1d6";
      const roll = await (new Roll(formula)).evaluate();
      const results = roll.dice[0]?.results?.map(r => r.result) ?? [roll.total];
      const kept = keep === "low" ? Math.min(...results) : Math.max(...results);
      let success = kept === 1 ? false : (kept === 6 ? true : kept >= target);
      if (this.actor.type === "adventurer" && sammiches.includes("ghostPepper")) {
        success = true;
        notes.push("Ghost Pepper Stack: attack automatically hits");
      }

      let critThreshold = 6;
      let confirmThreshold = 6;
      let critDisabled = false;
      if (this.actor.type === "enemy") {
        const targets = Array.from(game.user?.targets ?? []).map(t=>t.actor).filter(a=>a?.type==="adventurer");
        if (targets.some(a=>a.system.damagedEquipmentCritVulnerable)) { critThreshold = 5; confirmThreshold = 5; notes.push("Damaged Equipment: target can be crit and crit-confirmed on 5+"); }
      }
      if (this.actor.type === "adventurer") {
        if (isMelee && incs.includes("meleeSpecialist")) { critThreshold = 5; notes.push("Melee Specialist: crit on 5+"); }
        if (isRanged && incs.includes("rangedSpecialist")) { critThreshold = 5; notes.push("Ranged Specialist: crit on 5+"); }
        if (s.path === "barbarian" && style === "largeMelee") { critThreshold = 5; notes.push("Large Weapon: crit on 5+"); }
        if (s.path === "reptileRider" && isRanged && s.reptileMounted) { critThreshold = 5; confirmThreshold = 5; notes.push("Mounted Calvary: mounted ranged attacks crit and confirm on 5+"); }
        else if (s.path === "reptileRider" && style === "mountedRanged" && !s.reptileMounted) { notes.push("Mounted Ranged selected while dismounted: Mounted Calvary is inactive"); }
        if (s.path === "frogTosser" && s.frogStatus !== "knockedOut" && s.frogMode === "expose" && s.frogTargetUuid) {
          const exposed = s.frogTargetTokenUuid ? s.frogTargetTokenUuid === damageTargetTokenUuid : s.frogTargetUuid === damageTargetToken.actor?.uuid;
          if (exposed) { critThreshold = Math.min(critThreshold,5); confirmThreshold = Math.min(confirmThreshold,5); notes.push(`Expose: crit and confirm on 5+ against ${s.frogTargetName || "frog target"}`); }
        }
        if (sammiches.includes("cloverClub")) { confirmThreshold = 5; notes.push("Clover Club: confirm on 5+"); }
        if (s.path === "shieldBearer" && isMelee) { critDisabled = true; notes.push("Unmovable: attacks cannot crit"); }
        if (isSwarmStrike) { critDisabled = true; notes.push("Swarm Strike cannot crit"); }
      }

      const targetedHollowTongue = this.actor.type === "adventurer" && mossIsHollow(damageTargetToken.actor);
      const hollowTongueKillerHit = this.actor.type === "adventurer" && incs.includes("hollowTongueKiller") && targetedHollowTongue && kept === 6 && success;
      if (hollowTongueKillerHit) notes.push("Hollow Killer: rolled 6 against a Hollow, 2 base Strikes");
      const crouchingPrimed = this.actor.type === "adventurer" && mossEffectivePredatorAbility(this.actor) === "crouchingCritter" && s.crouchingCritterPrimed;
      const bloodlustPrimed = this.actor.type === "adventurer" && s.path === "barbarian" && Boolean(s.barbarianBloodlustPrimed);
      if (bloodlustPrimed) notes.push("Bloodlust: next eligible hit is a guaranteed crit");
      const isCrit = success && !critDisabled && (crouchingPrimed || bloodlustPrimed || kept >= critThreshold);
      let strikes = success ? (hollowTongueKillerHit ? 2 : 1) : 0;
      if (this.actor.type === "adventurer" && success && mossEffectivePredatorAbility(this.actor) === "berserker" && s.predatorAbilityActive && Number(s.strikes?.value ?? 0) === 1 && !isSwarmStrike) {
        strikes = 2;
        notes.push("Berserker: 2 base Strikes");
      }

      const confirms = [];

      let harvesterPoisonText = "";
      if (this.actor.type === "adventurer" && s.path === "harvester" && s.harvesterCoating) {
        const coating = s.harvesterCoating;
        const consumes = isRanged || success;
        if (success && coating === "damage") {
          strikes += 1;
          notes.push("Harvester Poison: +1 Strike");
          harvesterPoisonText = "Poison adds +1 Strike.";
        }
        if (success && coating === "bane") {
          const enemyTargets = Array.from(game.user?.targets ?? []).filter(t => t.actor?.type === "enemy");
          if (enemyTargets.length === 1) {
            await enemyTargets[0].actor.update({"system.harvesterPoisonBane":true});
            notes.push(`Harvester Poison: ${enemyTargets[0].name} suffers a Bane to all actions`);
            harvesterPoisonText = `${enemyTargets[0].name} is marked with a Bane to all actions.`;
          } else {
            notes.push("Harvester Poison Bane: mark the hit enemy manually (target exactly one enemy next time for automatic marking)");
            harvesterPoisonText = "Bane poison hit, but no single enemy target was selected; apply the Bane manually.";
          }
        }
        if (consumes) {
          await this.actor.update({"system.poisonKitUses":Math.max(0,Number(s.poisonKitUses??6)-1),"system.harvesterCoating":""});
          notes.push(`Poison Kit use consumed (${Math.max(0,Number(s.poisonKitUses??6)-1)}/6 remaining)`);
        } else {
          notes.push("Melee miss: Poison coating remains primed");
        }
      }

      const updates = {};
      if (this.actor.type === "adventurer" && s.path === "shieldBearer" && isMelee && kept === 6) {
        updates["system.karma"] = Number(s.karma ?? 0) + 1;
        notes.push("Unmovable: rolled 6, +1 Karma");
      }
      if (crouchingPrimed && success && !critDisabled) {
        updates["system.crouchingCritterPrimed"] = false;
        notes.push("Crouching Critter trigger consumed");
      }
      if (bloodlustPrimed) {
        updates["system.barbarianBloodlustPrimed"] = false;
        notes.push("Bloodlust extra attack consumed");
      }
      if (Object.keys(updates).length) await this.actor.update(updates);

      // Swarm Master Bug-Fu is always paired with a Natural / Bare Paws attack.
      // Resolve the extra 1d6 attack automatically so the player only needs one combat click.
      // Supplemental rolls are collected and sent to Dice So Nice only after the
      // parent Attack message is posted, so they animate alongside the main attack
      // instead of delaying it.
      const supplemental3DRolls = [];
      let supplementalImmediateStrikes = 0;
      let bugFuText = "";
      if (this.actor.type === "adventurer" && s.path === "swarmMaster" && style === "natural") {
        const bugRoll = await (new Roll("1d6")).evaluate();
        supplemental3DRolls.push(bugRoll);
        const bugDie = Number(bugRoll.total);
        const bugHit = bugDie === 6;
        let bugStrikes = bugHit ? 1 : 0;
        const bugConfirms = [];
        if (bugHit) {
          let confirming = true;
          while (confirming) {
            const confirmRoll = await (new Roll("1d6")).evaluate();
            supplemental3DRolls.push(confirmRoll);
            const value = Number(confirmRoll.total);
            bugConfirms.push(value);
            if (value === 6) bugStrikes += 1;
            else confirming = false;
          }
        }
        supplementalImmediateStrikes += bugStrikes;
        bugFuText = `<hr><strong>Bug-Fu</strong>: rolled <strong>${bugDie}</strong> — <strong>${bugHit ? "HIT" : "MISS"}</strong>${bugHit ? `<br>Bug-Fu Damage: <strong>${bugStrikes} Strike${bugStrikes === 1 ? "" : "s"}</strong>` : ""}${bugConfirms.length ? `<br>Crit confirmations: ${bugConfirms.join(", ")}` : ""}<br><small>Bug-Fu automatically accompanies Natural / Bare Paws attacks and only hits on a natural 6.</small>`;
      }

      const poolText = net === 0 ? "1d6" : net > 0 ? `${diceCount}d6 keep highest (${net} net Boon${net === 1 ? "" : "s"})` : `${diceCount}d6 keep lowest (${Math.abs(net)} net Bane${Math.abs(net) === 1 ? "" : "s"})`;
      const critText = isCrit ? `<br><strong>CRIT!</strong>${crouchingPrimed ? " Guaranteed by Crouching Critter." : ""}${bloodlustPrimed ? " Guaranteed by Bloodlust." : ""}` : "";
      const noteText = notes.length ? `<br><small>${notes.join(" • ")}</small>` : "";

      // NPC basic attacks use the same To Hit -> Armor sequence as named NPC attacks.
      // Clearing To Hit does not deal damage by itself; it only gives the defender an Armor Save.
      if (this.actor.type === "enemy") {
        const targetName = foundry.utils.escapeHTML(damageTargetToken.name ?? damageTargetToken.actor?.name ?? "Adventurer");
        const attackerToken = this.actor.token?.document ?? Array.from(canvas?.tokens?.placeables ?? []).find(t => t.actor?.id === this.actor.id)?.document ?? null;
        const attackerTokenUuid = attackerToken?.uuid ?? "";
        let defenseText = `<p><strong>${targetName}</strong> does not need to roll Armor.</p>`;
        if (success) {
          defenseText = kept >= critThreshold
            ? `<p><strong>Critical!</strong> The GM may explode the attack before the Armor Roll.</p><button type="button" class="moss-npc-explode-button" data-threshold="${confirmThreshold}" data-npc-name="${foundry.utils.escapeHTML(this.actor.name)}" data-attack-name="Basic Attack" data-npc-result="${kept}" data-damage="${Math.max(1,strikes)}" data-history="" data-target-token-uuid="${damageTargetTokenUuid}" data-attacker-token-uuid="${attackerTokenUuid}">Explode Dice</button>`
            : `<button type="button" class="moss-npc-armor-button" data-npc-name="${foundry.utils.escapeHTML(this.actor.name)}" data-attack-name="Basic Attack" data-npc-result="${kept}" data-damage="${Math.max(1,strikes)}" data-target-token-uuid="${damageTargetTokenUuid}" data-attacker-token-uuid="${attackerTokenUuid}">${targetName}: Roll Armor</button>`;
        }
        await roll.toMessage({
          speaker: ChatMessage.getSpeaker({actor: this.actor}),
          flavor: `<div class="moss-chat moss-roll-card${success ? " moss-chat-success" : " moss-chat-danger"}"><h3>${this.actor.name} — Attack</h3><p>Target: <strong>${targetName}</strong> — To Hit <strong>${target}+</strong></p><p>${poolText}; kept <strong><span class="moss-kept-value">${kept}</span></strong></p><p class="moss-result ${success ? "success" : "failure"}">${success ? "HIT" : "MISS"}</p>${noteText}<div class="moss-npc-defense">${defenseText}</div></div>`,
          flags: {[SYSTEM_ID]: {attackTargetTokenUuid: damageTargetTokenUuid}}
        });
        if (supplemental3DRolls.length) void Promise.allSettled(supplemental3DRolls.map((r) => showSupplemental3DRoll(r)));
        return this.render(false);
      }

      const damageText = success ? (isCrit ? `<br>${mossExplodeHtml(this.actor, strikes, confirmThreshold, "", crouchingPrimed ? 1 : 0)}` : `<br>Damage: <strong>${strikes} Strike${strikes === 1 ? "" : "s"}</strong>`) : "";
      const decisions = !success ? mossDecisionHtml(this.actor, "Attack", kept, target) : "";
      await roll.toMessage({
        speaker: ChatMessage.getSpeaker({actor: this.actor}),
        flavor: `<div class="moss-chat moss-roll-card${success ? " moss-chat-success" : " moss-chat-danger"}"><h3>${this.actor.name} — Attack</h3><p>Target: <strong>${foundry.utils.escapeHTML(damageTargetToken.name ?? damageTargetToken.actor?.name ?? "NPC")}</strong> — To Hit <strong>${target}+</strong></p><p>${poolText}; kept <strong><span class="moss-kept-value">${kept}</span></strong></p><p class="moss-result ${success ? "success" : "failure"}">${success ? "HIT" : "MISS"}</p>${critText}${damageText}${noteText}${bugFuText}${decisions}</div>`,
        flags: {[SYSTEM_ID]: {attackTargetTokenUuid: damageTargetTokenUuid,attackRules:{critThreshold,confirmThreshold,critDisabled,crouching:crouchingPrimed,berserker:mossEffectivePredatorAbility(this.actor)==="berserker" && s.predatorAbilityActive && Number(s.strikes?.value??0)===1 && !isSwarmStrike}}}
      });
      const immediateDamage = (success ? strikes : 0) + supplementalImmediateStrikes;
      if (immediateDamage > 0) await mossRequestStrikeDamage(damageTargetTokenUuid, immediateDamage);
      if (supplemental3DRolls.length) {
        void Promise.allSettled(supplemental3DRolls.map((r) => showSupplemental3DRoll(r)));
      }
      this.render(false);
    }

    _playerAdventurers() {
      // Party-sheet actions are party-wide rules actions, not permission checks.
      // During setup and GM testing, Adventurers may not have player ownership assigned yet,
      // so limiting this list to hasPlayerOwner caused Safe Zone/Rest automation to skip them.
      // Include every world Adventurer, plus any synthetic Adventurer token actors currently
      // on the viewed scene, and de-duplicate by UUID.
      const adventurers = [];
      const add = actor => {
        if (!actor || actor.type !== "adventurer") return;
        if (!adventurers.some(a => a.uuid === actor.uuid)) adventurers.push(actor);
      };
      for (const actor of (game.actors ?? [])) add(actor);
      for (const token of (canvas?.tokens?.placeables ?? [])) add(token.actor);
      return adventurers;
    }

    async _rollPoisonSave() {
      const s = this.actor.system;
      const cureUpdate = {
        "system.poisonMarks": 0,
        "system.poisonActive": false,
        "system.poisonDays": 0,
        "system.poisonDailySaveUsed": false,
        "system.poisonDead": false,
        "system.poisonTerminal": false,
        "system.poisonCurePending": false
      };

      if (s.poisonDead || s.corruptedStoneHollowed) return ui.notifications.warn("This critter is no longer a living Adventurer.");
      if (this.actor.type === "adventurer" && this._activeSammichPresets().includes("froggyFlatbread")) {
        await this.actor.update(cureUpdate);
        await ChatMessage.create({speaker:ChatMessage.getSpeaker({actor:this.actor}),content:`<div class="moss-chat"><h3>Froggy Flatbread</h3><p>${this.actor.name} is immune to Poison for the day. No Poison Save is required.</p></div>`});
        this.render(false);
        return;
      }

      if (s.poisonDead) return ui.notifications.warn("This critter has already perished from Poison.");
      const currentMarks = Math.max(0, Number(s.poisonMarks ?? 0));
      const alreadyPoisoned = Boolean(s.poisonActive) || currentMarks > 0;
      if (alreadyPoisoned && s.poisonDailySaveUsed) {
        return ui.notifications.warn("The daily Poison Save has already been attempted today.");
      }

      const target = Number(s.miraculousSave ?? 6);
      const poisonNotes = [];
      const greenBoon = this._activeInclinations().includes("greensFavored") ? 1 : 0;
      const championBoon = this._activeSammichPresets().includes("champion") ? 1 : 0;
      const luckyBoon = s.whisperEffects?.lucky ? 1 : 0;
      if (championBoon) poisonNotes.push("Champion Sammich: +1 Boon");
      if (luckyBoon) poisonNotes.push("Whisper Stone of the Lucky: +1 Boon");
      const trade = await this._evenTradeModifier(poisonNotes);
      const net = greenBoon + championBoon + luckyBoon + trade;
      const roll = await (new Roll(net ? `${1+Math.abs(net)}d6${net<0?"kl1":"kh1"}` : "1d6")).evaluate();
      const result = Number(roll.total);
      let finalResult = result;
      let karmaSpent = 0;
      const poisonResistance = this._activeInclinations().includes("poisonResistance") && !mossKarmaBlocked(this.actor);

      if (poisonResistance && result !== 1 && result < target) {
        const needed = Math.max(0, target - result);
        const available = Number(s.karma ?? 0);
        if (needed > 0 && available >= needed) {
          const spend = await Dialog.confirm({title:"Poison Resistance",content:`<p>Rolled <strong>${result}</strong> vs ${target}+. Spend <strong>${needed} Karma</strong> to raise the result to ${target} and pass?</p>`});
          if (spend) {
            karmaSpent = needed;
            finalResult += needed;
            await this.actor.update({"system.karma":available-needed});
          }
        }
      }

      const success = finalResult === 6 || (finalResult !== 1 && finalResult >= target);
      const saveLabel = alreadyPoisoned ? "Daily Poison Save" : "Poison Save";
      let flavor;

      if (success) {
        await this.actor.update(cureUpdate);
        flavor = `<strong>${saveLabel}</strong> — target ${target}+<br><strong>SUCCESS</strong><br>Poison completely removed.<br><small>${poisonResistance ? `Poison Resistance allows Karma${karmaSpent ? `; ${karmaSpent} spent on this save` : ""}. ` : ""}Hero Dice cannot be used on Poison Saves.</small>`;
      } else {
        const marks = currentMarks + 1;
        const poisonDays = alreadyPoisoned ? Math.max(1, Number(s.poisonDays ?? 1)) : 1;
        await this.actor.update({
          "system.poisonMarks": marks,
          "system.poisonActive": true,
          "system.poisonDays": poisonDays,
          "system.poisonDailySaveUsed": true,
          "system.poisonDead": false,
          "system.poisonTerminal": false
        });
        await this._awardFailureKarma(this.actor, saveLabel);
        flavor = `<strong>${saveLabel}</strong> — target ${target}+<br><strong>FAILURE</strong><br>Poison Marks: <strong>${marks}</strong><br>Poison Day: <strong>${poisonDays}</strong><br><small>At the beginning of each scene, lose Karma equal to your Poison Marks. A new daily Poison Save becomes available after the night's rest. If Poison remains through the end of Day 3, the critter dies in their sleep. ${poisonResistance ? `Poison Resistance allows Karma${karmaSpent ? `; ${karmaSpent} spent on this save` : ""}. ` : ""}Hero Dice cannot be used on Poison Saves.</small>`;
      }

      await roll.toMessage({speaker: ChatMessage.getSpeaker({actor: this.actor}), flavor:flavor+(greenBoon?"<br><small>The Green’s Favored: +1 Boon.</small>":"")+(poisonNotes.length?"<br><small>"+poisonNotes.join(" • ")+"</small>":"")});
      this.render(false);
    }

    async _rollForage(mode = "normal") {
      const formula = mode === "boon" ? "2d6kh1" : mode === "bane" ? "2d6kl1" : "1d6";
      const roll = await (new Roll(formula)).evaluate();
      const results = roll.dice[0]?.results?.map(r => r.result) ?? [roll.total];
      const kept = mode === "bane" ? Math.min(...results) : Math.max(...results);
      const found = kept === 6;
      if (found && this.actor.type === "party") {
        const current = Number(this.actor.system.supplies?.value ?? 0);
        const max = Number(this.actor.system.supplies?.max ?? 10);
        await this.actor.update({"system.supplies.value": Math.min(max, current + 1)});
      }
      const modeText = mode === "boon" ? "Boon — keep highest" : mode === "bane" ? "Bane — keep lowest" : "Normal";
      await roll.toMessage({speaker: ChatMessage.getSpeaker({actor: this.actor}), flavor: mossCard("Forage for Supplies", `<p>${modeText}; kept <strong>${kept}</strong></p><p class="moss-result ${found ? "success" : "failure"}">${found ? "FOUND 1 SUPPLY" : "NO SUPPLY FOUND"}</p>`, found ? "success" : "danger")});
      this.render(false);
    }

    async _onPartyAction(event) {
      event.preventDefault();
      const action = event.currentTarget.dataset.partyAction;
      if (this.actor.type !== "party" || !action) return;
      return mossRequestPartyAction(this.actor.uuid, action);
    }

    async _runPartyAction(action) {
      if (this.actor.type !== "party") return;
      if (action === "predator-round") return this._resolvePredatorRound();
      if (action === "guarantee-predator") return this._guaranteePredatorRound();
      if (action === "rest-supply") return this._restWithSupply();
      if (action === "safe-rest") return this._safeZoneRest();
      if (action === "resupply") return this._resupplyAtSafeZone();
      if (action === "no-supply") return this._nightWithoutSupplies();
      if (action === "end-scene") return this._endScene();
      if (action === "identify-stones") return this._identifyPartyWhisperStones();
      if (action === "combat-summary") return this._postCombatSummary();
      if (action === "enter-safe-zone") {
        const tier = Number(this.actor.system.safeZoneTier ?? 0);
        const adventurers = this._playerAdventurers();
        const cured = await this._curePoisonAtSafeZone(adventurers, tier);
        if (cured) {
          await ChatMessage.create({
            speaker: ChatMessage.getSpeaker({actor:this.actor}),
            content: mossCard(`Tier ${tier} Safe Zone`, `<p>Safe Zone treatment cures Poison for <strong>${cured}</strong> Adventurer${cured===1?"":"s"}.</p>`, "success")
          });
          ui.notifications.info(`Tier ${tier} Safe Zone cured Poison for ${cured} Adventurer${cured===1?"":"s"}.`);
        }
        this.render(false);
        return cured;
      }
    }

    async _endScene() {
      const adventurers = [];
      const addSceneAdventurer = actor => {
        if (!actor || actor.type !== "adventurer") return;
        if (!adventurers.some(a => a.uuid === actor.uuid)) adventurers.push(actor);
      };
      for (const token of (canvas?.scene?.tokens ?? [])) addSceneAdventurer(token.actor);
      const poisonLosses = [];

      for (const a of adventurers) {
        const marks = (a.system.poisonActive || Number(a.system.poisonMarks ?? 0) > 0) && !a.system.poisonDead
          ? Math.max(0, Number(a.system.poisonMarks ?? 0))
          : 0;
        const karma = Math.max(0, Number(a.system.karma ?? 0));
        const loss = Math.min(karma, marks);
        const updates = {
          "system.flawUsed": false,
          "system.whisperEffects": {lucky:false, protection:false},
          "system.predatorState": "",
          "system.karmaAvailable": true,
          "system.predatorAbilityActive": false,
          "system.evenTradeState": "",
          "system.closeGapTarget": "",
          "system.closeGapRound": "",
          "system.cowboyTarget": "",
          "system.cowboyCombat": "",
          "system.crouchingCritterPrimed": false,
          "system.combatMedicRapidBandageRound": "",
          "system.combatMedicSurpriseUsedEnemies": [],
          "system.swarmFistOfFuryCombatId": "",
          "system.frogStatus": a.system.path === "frogTosser" ? "ready" : (a.system.frogStatus ?? "ready"),
          "system.frogMode": "",
          "system.frogTargetUuid": "",
          "system.frogTargetTokenUuid": "",
          "system.frogTargetName": "",
          "system.priestMiracleUsed": false,
          "system.priestMiracleLastPrayer": [],
          "system.priestMiracleLastAloofness": [],
          "system.priestMiracleLastAloofnessHigh": 0,
          "system.shieldExpertiseUsed": false,
          "system.shieldNotTodayUsed": false,
          "system.barbarianBloodlustPrimed": false,
          "system.hunterAirborne": false
        };
        if (loss > 0) {
          updates["system.karma"] = karma - loss;
          poisonLosses.push(`${a.name}: -${loss} Karma (${marks} Poison Mark${marks===1?"":"s"})`);
        }
        await a.update(updates);
      }

      const frogPesterEnemies = [];
      const addFrogEnemy = a => { if (a?.type === "enemy" && a.system.frogPesterOwnerUuid && !frogPesterEnemies.some(x => x.uuid === a.uuid)) frogPesterEnemies.push(a); };
      for (const enemy of game.actors.filter(a => a.type === "enemy")) addFrogEnemy(enemy);
      for (const token of canvas?.scene?.tokens ?? []) addFrogEnemy(token.actor);
      for (const combatant of game.combat?.combatants ?? []) addFrogEnemy(combatant.actor);
      for (const enemy of frogPesterEnemies) {
        await enemy.update({"system.frogPesterOwnerUuid":"","system.frogPesterOwnerName":""});
      }

      await this.actor.update({"system.predatorRoundStatus":"No Predator Round resolved yet."});
      const poisonText = poisonLosses.length
        ? `<p><strong>Poison at scene start:</strong><br>${poisonLosses.join("<br>")}</p>`
        : "<p>No Poison Karma loss at the start of this scene.</p>";
      await ChatMessage.create({
        speaker:ChatMessage.getSpeaker({actor:this.actor}),
        content:mossCard("Start New Scene", `<p>Previous scene-limited effects are cleared, Flaws are reset, and Predator round states are cleared.</p>${poisonText}`, "quiet")
      });
      ui.notifications.info("Moss & Stone: new scene started and scene effects refreshed.");
      this.render(false);
    }

    async _identifyPartyWhisperStones() {
      const tier = Number(this.actor.system.safeZoneTier ?? 0);
      if (tier < 2) return ui.notifications.warn("Whisper Stones can be identified at a Tier 2 or Tier 3 Safe Zone.");
      const adventurers = this._playerAdventurers();
      let identified = 0;
      for (const a of adventurers) {
        const stones = a.items.filter(i => i.type === "whisperStone" && !i.system.identified);
        for (const stone of stones) {
          await mossRevealWhisperStone(stone);
          identified += 1;
        }
      }
      await ChatMessage.create({speaker:ChatMessage.getSpeaker({actor:this.actor}), content:mossCard("Whisper Stones Identified", `<p>At this Tier ${tier} Safe Zone, <strong>${identified}</strong> unidentified Whisper Stone${identified === 1 ? "" : "s"} carried by the party ${identified === 1 ? "is" : "are"} identified.</p>`, "success")});
      ui.notifications.info(identified ? `Identified ${identified} Whisper Stone${identified===1?"":"s"}.` : "The party has no unidentified Whisper Stones.");
    }

    async _postCombatSummary() {
      const combat = game.combat;
      if (!combat) return ui.notifications.warn("There is no active Combat Encounter.");
      const actors = Array.from(combat.combatants ?? []).map(c => c.actor).filter(Boolean);
      if (!actors.length) return ui.notifications.warn("The active Combat Encounter has no combatants.");
      const rows = actors.map(a => `<tr><td>${a.name}</td><td>${a.type === "adventurer" ? "Adventurer" : a.type === "enemy" ? "Enemy" : a.type}</td><td>${Number(a.system.strikes?.value ?? 0)} / ${Number(a.system.strikes?.max ?? 0)}</td><td>${Number(a.system.predatorDice ?? 1)}d6</td></tr>`).join("");
      const body = `<table class="moss-chat-table"><thead><tr><th>Name</th><th>Side</th><th>Strikes</th><th>Predator</th></tr></thead><tbody>${rows}</tbody></table>`;
      await ChatMessage.create({speaker:ChatMessage.getSpeaker({actor:this.actor}), content:mossCard("Encounter Snapshot", body)});
    }

    _activeHollowThreats() {
      const actors = game.combat?.started ? game.combat.combatants?.map(c => c.actor).filter(Boolean) ?? [] : [];
      const enemies = actors.filter(a => a.type === "enemy");
      return {hollowEyes: enemies.some(a => Boolean(a.system.isHollowEyes)), hollowTongue: enemies.some(a => Boolean(a.system.isHollowTongue))};
    }

    _predatorUpdateTargetsForCombatant(combatant) {
      const targets = [];
      const add = actor => {
        if (!actor || actor.type !== "adventurer") return;
        if (!targets.some(a => a.uuid === actor.uuid)) targets.push(actor);
      };

      // combatant.actor may be a synthetic Token Actor when the token is unlinked.
      add(combatant?.actor);

      // Also update the world Actor that the token was created from. This keeps an
      // already-open base Actor sheet in sync with the Predator Round.
      const baseActor = combatant?.actorId ? game.actors.get(combatant.actorId) : null;
      add(baseActor);
      add(combatant?.token?.baseActor);

      return targets;
    }

    async _guaranteePredatorRound() {
      const combat = game.combat;
      if (!combat) return ui.notifications.warn("Start a Combat Encounter first.");
      const candidates = Array.from(combat.combatants ?? []).map(c=>c.actor).filter(a=>a?.type==="adventurer" && Number(a.system.heroDice??0)>0 && !this._heroDiceBlocked(a));
      if (!candidates.length) return ui.notifications.warn("No Adventurer in the encounter can spend a Hero Die right now.");
      const options = candidates.map(a=>`<option value="${a.uuid}">${a.name} (${Number(a.system.heroDice??0)} Hero Dice)</option>`).join("");
      const chosen = await foundry.applications.api.DialogV2.prompt({window:{title:"Guarantee Predator Win"},content:`<p>Choose the Adventurer who sacrifices 1 Hero Die before the Predator Roll.</p><select name="actorUuid">${options}</select>`,ok:{label:"Spend Hero Die",callback:(event,button,dialog)=>dialog.element.querySelector('[name="actorUuid"]').value}});
      if (!chosen) return;
      const actor = await fromUuid(chosen);
      if (!actor) return;
      if (this._heroDiceBlocked(actor)) return ui.notifications.warn("That Adventurer cannot use Hero Dice right now.");
      const hero = Number(actor.system.heroDice??0);
      if (hero < 1) return ui.notifications.warn("That Adventurer no longer has a Hero Die to spend.");
      await actor.update({"system.heroDice":hero-1});
      await this.actor.update({"system.predatorGuaranteed":true,"system.predatorGuaranteedBy":actor.name});
      await ChatMessage.create({speaker:ChatMessage.getSpeaker({actor}),content:mossCard("Predator Roll Guaranteed",`<p><strong>${actor.name}</strong> sacrifices 1 Hero Die before the Predator Roll. The party's next Predator Roll is guaranteed to win.</p>`,"success")});
      this.render(false);
    }

    async _resolvePredatorRound() {
      const combat = game.combat;
      if (!combat?.started) return ui.notifications.warn("Start Combat in the Combat Tracker first. Predator Rolls require a started encounter.");

      const combatants = Array.from(combat.combatants ?? []);
      const adventurerCombatants = combatants.filter(c => c.actor?.type === "adventurer");
      const enemyCombatants = combatants.filter(c => c.actor?.type === "enemy");
      if (!adventurerCombatants.length || !enemyCombatants.length) return ui.notifications.warn("The active combat needs at least one Adventurer and one Enemy.");

      const primedScholar = adventurerCombatants.find(c => c.actor?.system?.path === "scholar" && Boolean(c.actor.system.scholarTacticianPrimed));
      const bestPCCombatant = primedScholar ?? adventurerCombatants.reduce((a,b) => Number(a.actor.system.predatorDice ?? 1) >= Number(b.actor.system.predatorDice ?? 1) ? a : b);
      const bestEnemyCombatant = enemyCombatants.reduce((a,b) => Number(a.actor.system.predatorDice ?? 1) >= Number(b.actor.system.predatorDice ?? 1) ? a : b);
      const bestPC = bestPCCombatant.actor;
      const bestEnemy = bestEnemyCombatant.actor;
      let pcDice = Math.max(1, Number(bestPC.system.predatorDice ?? 1));
      const scarredPredatorBoon = this._scarredBoonCount("predator", bestPC);
      if (scarredPredatorBoon) pcDice += scarredPredatorBoon;
      if (bestPC.system.path === "frogTosser" && bestPC.system.frogWayChoice === "boon" && bestPC.system.frogWayBoon === "predator") pcDice += 1;
      const hollowTongueEncounter = enemyCombatants.some(c => Boolean(c.actor?.system?.isHollowTongue));
      const fearNoEvil = hollowTongueEncounter && bestPC.system.path === "priest" ? 2 : 0;
      if (fearNoEvil) pcDice += fearNoEvil;
      const mountedRiders = adventurerCombatants.filter(c => c.actor?.system?.path === "reptileRider" && Boolean(c.actor.system.reptileMounted)).length;
      if (mountedRiders) pcDice += mountedRiders;
      const hollowEncounter = enemyCombatants.some(c => mossIsHollow(c.actor));
      const legendaryHunters = hollowEncounter ? adventurerCombatants.filter(c => c.actor?.system?.path === "hollowTongueHunter").length : 0;
      if (legendaryHunters) pcDice += legendaryHunters * 2;
      const questionableEthics = bestPC.system.path === "harvester" && bestEnemy.system.isCritter === true ? 2 : 0;
      if (questionableEthics) pcDice += questionableEthics;
      const enemyDice = Math.max(1, Number(bestEnemy.system.predatorDice ?? 1));
      const pcRoll = await (new Roll(`${pcDice}d6`)).evaluate();
      const enemyRoll = await (new Roll(`${enemyDice}d6`)).evaluate();
      let pcResult = Math.max(...(pcRoll.dice[0]?.results?.map(r=>r.result) ?? [pcRoll.total]));
      const enemyResult = Math.max(...(enemyRoll.dice[0]?.results?.map(r=>r.result) ?? [enemyRoll.total]));
      let tacticianSpent = 0;
      if (primedScholar && !hollowTongueEncounter && !mossActorHasInclination(bestPC,"scarred") && pcResult !== 1 && pcResult < 6) {
        const available = Number(bestPC.system.karma ?? 0);
        if (available > 0) {
          tacticianSpent = await foundry.applications.api.DialogV2.prompt({window:{title:"Tactician — Spend Karma"},content:`<p>Scholar Predator roll: <strong>${pcResult}</strong>. Spend Karma to raise it? (max ${Math.min(available,6-pcResult)})</p><input type="number" name="spend" value="0" min="0" max="${Math.min(available,6-pcResult)}">`,ok:{label:"Apply",callback:(event,button,dialog)=>Number(dialog.element.querySelector('[name="spend"]').value)||0}}) ?? 0;
          tacticianSpent=Math.max(0,Math.min(Number(tacticianSpent)||0,available,6-pcResult));
          if (tacticianSpent) { pcResult += tacticianSpent; await bestPC.update({"system.karma":available-tacticianSpent}); }
        }
      }

      let state, summary, award = 0;
      const guaranteed = Boolean(this.actor.system.predatorGuaranteed);
      const guaranteedBy = this.actor.system.predatorGuaranteedBy || "an Adventurer";
      if (guaranteed) { state = "win"; summary = `PREDATOR: guaranteed by ${guaranteedBy} spending a Hero Die. Karma and Predator Abilities are available this round.`; }
      else if (pcResult > enemyResult) { state = "win"; summary = "PREDATOR: Karma and Predator Abilities are available this round."; }
      else if (pcResult === enemyResult) { state = "tie"; summary = "TIE: Karma is available, but Predator Abilities are not."; }
      else { state = "loss"; award = enemyResult - pcResult; summary = `PREY: Karma and Predator Abilities are unavailable this round. Each Adventurer gains ${award} Karma.`; }

      const hollows = this._activeHollowThreats();
      for (const combatant of adventurerCombatants) {
        const sourceActor = combatant.actor;
        const incs = this._activeInclinations(sourceActor);
        const access = mossPredatorPathAccess(sourceActor.system.path,state,hollows.hollowEyes,hollows.hollowTongue,incs.includes("scarred"));

        const baseUpdate = {
          "system.predatorState": state,
          "system.karmaAvailable": access.karma,
          "system.predatorAbilityActive": access.predator,
          "system.scholarTacticianPrimed": false
        };
        let effective = mossEffectivePredatorAbility(sourceActor);
        if (sourceActor.system.predatorAbility === "unpredictableCritter" && sourceActor.system.randomPredatorCombat !== combat.id) {
          const keys = Object.keys(PREDATOR_ABILITIES).filter(k => k && k !== "unpredictableCritter");
          const randomRoll = await (new Roll("1d18")).evaluate();
          effective = keys[Number(randomRoll.total)-1];
          baseUpdate["system.randomPredatorAbility"] = effective;
          baseUpdate["system.randomPredatorCombat"] = combat.id;
          await randomRoll.toMessage({speaker:ChatMessage.getSpeaker({actor:sourceActor}),flavor:mossCard("Unpredictable Critter",`<p>${foundry.utils.escapeHTML(sourceActor.name)} gains <strong>${PREDATOR_ABILITIES[effective].label}</strong> for this encounter.</p>`)});
        }
        baseUpdate["system.crouchingCritterPrimed"] = effective === "crouchingCritter" && (state === "loss" || (sourceActor.system.crouchingCritterPrimed && sourceActor.system.crouchingCritterCombat === combat.id));
        baseUpdate["system.crouchingCritterCombat"] = combat.id;

        // Keep both the combat token's synthetic Actor and its world/base Actor in
        // sync. Only award Karma once per Adventurer: each target receives the
        // source actor's new absolute Karma value rather than incrementing itself.
        const newKarma = Number(sourceActor.system.karma ?? 0) + award;
        const targets = this._predatorUpdateTargetsForCombatant(combatant);
        for (const target of targets) {
          const update = {...baseUpdate};
          if (award) update["system.karma"] = newKarma;
          await target.update(update);
        }
      }

      await this.actor.update({"system.predatorRoundStatus": `${summary} (${bestPC.name} ${pcResult} vs ${bestEnemy.name} ${enemyResult})`,"system.predatorGuaranteed":false,"system.predatorGuaranteedBy":""});
      const hollowNote = hollows.hollowTongue ? `<p><strong>Hollow Tongue:</strong> Hero Dice are unavailable, and Karma is locked except for Priests using Righteous Fury.</p>` : hollows.hollowEyes ? `<p><strong>Hollow Eyes:</strong> Hero Dice are unavailable for this encounter.</p>` : "";
      const tacticianNote = primedScholar ? `<p><strong>Tactician:</strong> ${bestPC.name} uses their own Predator Rating${tacticianSpent ? ` and spends ${tacticianSpent} Karma` : ""}.</p>` : "";
      const scaryScalesNote = mountedRiders ? `<p><strong>Scary Scales:</strong> ${mountedRiders} mounted Reptile Rider${mountedRiders===1?" adds":"s add"} ${mountedRiders} Boon${mountedRiders===1?"":"s"} to the party Predator roll.</p>` : "";
      const fearNoEvilNote = fearNoEvil ? `<p><strong>Fear No Evil:</strong> ${bestPC.name} is the Predator roller against a Hollow Tongue and gains +2 Boons.</p>` : "";
      const legendaryNote = legendaryHunters ? `<p><strong>Legendary:</strong> ${legendaryHunters} Hollow Hunter${legendaryHunters===1?" adds":"s add"} <strong>${legendaryHunters*2} Boon${legendaryHunters*2===1?"":"s"}</strong> to the party Predator roll against The Hollow.</p>` : "";
      const scarredPredatorNote = scarredPredatorBoon ? `<p><strong>Scarred:</strong> ${bestPC.name} adds ${scarredPredatorBoon} chosen Predator Boon${scarredPredatorBoon===1?"":"s"}.</p>` : "";
      const content = `<div class="moss-chat"><h3>Predator Round</h3><p><strong>${bestPC.name}</strong>: ${pcDice}d6 keep highest = <strong>${pcResult}</strong></p><p><strong>${bestEnemy.name}</strong>: ${enemyDice}d6 keep highest = <strong>${enemyResult}</strong></p>${tacticianNote}${scaryScalesNote}${fearNoEvilNote}${legendaryNote}${scarredPredatorNote}${questionableEthics ? "<p><strong>Questionable Ethics:</strong> +2 Boons against the opposing Critter roller.</p>" : ""}<p>${summary}</p>${hollowEncounter ? "<p>Path exceptions: Hollow Hunters retain access to Predator Abilities; Priests retain Karma access unless Scarred.</p>" : ""}${hollowNote}<p><small>Adventurers always act first. The Predator Roll determines Karma and Predator Ability access, not initiative order. Anyone on the active side may act in any order; mark each combatant Done in the Combat Tracker.</small></p></div>`;
      await ChatMessage.create({speaker: ChatMessage.getSpeaker({actor: this.actor}), content});
      await mossApplyCombatSideOrder(combat, state, pcResult, enemyResult);
      this.render(false);
      return {state, pcResult, enemyResult};
    }

    async _recoverCorrupted(actor) {
      if (actor.system.corruptedTransformed) {
        ui.notifications.warn(`${actor.name} has become a Hollow Tongue and cannot use Corrupted daily recovery.`);
        return;
      }
      const roll = await (new Roll("2d6")).evaluate();
      const results = roll.dice[0]?.results?.map(r=>r.result) ?? [];
      const heal = Math.min(...results);
      const current = Number(actor.system.strikes?.value ?? 0);
      const max = Number(actor.system.strikes?.max ?? current);
      await actor.update({"system.strikes.value": Math.min(max, current + heal)});
      await roll.toMessage({speaker: ChatMessage.getSpeaker({actor}), flavor: `<strong>${actor.name} — Corrupted Daily Recovery</strong><br>2d6 keep lowest = <strong>${heal}</strong> Strikes healed.`});
    }

    async _curePoisonAtSafeZone(adventurers, tier) {
      if (Number(tier) < 2) return 0;
      let cured = 0;
      for (const a of adventurers) {
        if (!a || a.type !== "adventurer") continue;
        if (a.system.poisonDead || a.system.corruptedStoneHollowed) continue;
        if (!(a.system.poisonActive || Number(a.system.poisonMarks ?? 0) > 0)) continue;
        await a.update({
          "system.poisonMarks":0,
          "system.poisonActive":false,
          "system.poisonDays":0,
          "system.poisonDailySaveUsed":false,
          "system.poisonDead":false,
          "system.poisonTerminal":false,
          "system.poisonCurePending":false
        });
        cured++;
      }
      return cured;
    }

    async _resolvePoisonSleep(adventurers) {
      const deaths = [];
      for (const a of adventurers) {
        if (!a || a.type !== "adventurer") continue;
        const poisoned = Boolean(a.system.poisonActive) || Number(a.system.poisonMarks ?? 0) > 0;
        if (!poisoned || a.system.poisonDead || a.system.poisonCurePending) continue;
        const days = Math.max(1, Number(a.system.poisonDays ?? 1));
        if (days < 3) continue;
        await a.update({"system.strikes.value":0,"system.poisonDead":true});
        deaths.push(a.name);
      }
      if (deaths.length) {
        await ChatMessage.create({
          speaker: ChatMessage.getSpeaker({actor:this.actor}),
          content: mossCard("Poison — End of Day 3", `<p><strong>${deaths.join(", ")}</strong> ${deaths.length===1?"has":"have"} remained Poisoned through the end of the third day and perished in their sleep.</p>`, "danger")
        });
      }
      return deaths;
    }

    async _expireDayItems(adventurers) {
      for (const a of adventurers) {
        if (a.system.activeSammichName || a.system.activeSammichPreset || a.system.activeSammichSecondaryPreset || a.system.sammichTempStrikeBonus || a.system.sammichExtraHeroDice || a.system.sammichHeroDiceOwed) await a.sheet._clearCurrentSammichEffects(true,true);
      }
    }

    async _advanceMossMedicDay(adventurers) {
      for (const a of adventurers) {
        const updates = {};
        if (a.system.mossEdibleHealingPending) updates["system.mossEdibleHealingPending"] = false;
        if (a.system.poisonCurePending) {
          updates["system.poisonMarks"] = 0;
          updates["system.poisonActive"] = false;
          updates["system.poisonDays"] = 0;
          updates["system.poisonDailySaveUsed"] = false;
          updates["system.poisonDead"] = false;
          updates["system.poisonTerminal"] = false;
          updates["system.poisonCurePending"] = false;
        } else if ((a.system.poisonActive || Number(a.system.poisonMarks ?? 0) > 0) && !a.system.poisonDead) {
          updates["system.poisonDays"] = Math.max(1, Number(a.system.poisonDays ?? 1)) + 1;
          updates["system.poisonDailySaveUsed"] = false;
        } else {
          updates["system.poisonDailySaveUsed"] = false;
        }
        if (a.system.path === "mossMedic") {
          updates["system.mossRegrowthUsed"] = false;
          updates["system.mossPrayerUsed"] = false;
        }
        if (a.system.path === "priest") {
          updates["system.priestStone1Charged"] = true;
          updates["system.priestStone2Charged"] = true;
          updates["system.priestMiracleBlessingUsed"] = false;
        }
        if (Object.keys(updates).length) await a.update(updates);
      }
    }

    async _refillMossMedicBags(adventurers) {
      for (const a of adventurers) {
        if (a.system.path === "mossMedic" && Number(a.system.mossBagUses ?? 6) !== 6) {
          await a.update({"system.mossBagUses":6});
        }
      }
    }

    async _refillCombatMedicKits(adventurers, tier) {
      if (Number(tier) < 2) return;
      for (const a of adventurers) {
        if (a.system.path === "combatMedic" && Number(a.system.medKitUses ?? 6) !== 6) {
          await a.update({"system.medKitUses":6});
        }
      }
    }

    async _refillHarvesterKits(adventurers, tier) {
      if (Number(tier) < 2) return;
      for (const a of adventurers) {
        if (a.system.path === "harvester" && Number(a.system.poisonKitUses ?? 6) !== 6) {
          await a.update({"system.poisonKitUses":6});
        }
      }
    }

    async _restWithSupply() {
      const supplies = Number(this.actor.system.supplies?.value ?? 0);
      if (supplies <= 0) return ui.notifications.warn("The party has no Supplies. Use Night Without Supplies instead.");
      const adventurers = this._playerAdventurers();

      await this._resolvePoisonSleep(adventurers);
      await this._advanceMossMedicDay(adventurers);
      await this.actor.update({"system.supplies.value": supplies - 1});

      for (const a of adventurers) {
        if (a.system.poisonDead || a.system.corruptedStoneHollowed) continue;
        if (a.system.path === "corrupted") await this._recoverCorrupted(a);
        else if ([a.system.activeSammichPreset,a.system.activeSammichSecondaryPreset].includes("ghostPepper")) {
          // Ghost Pepper Stack blocks healing until the following day.
        } else {
          const current = Number(a.system.strikes?.value ?? 0), max = Number(a.system.strikes?.max ?? current);
          await a.update({"system.strikes.value": Math.min(max, current + 1)});
        }
      }

      await this._expireDayItems(adventurers);
      await ChatMessage.create({
        speaker: ChatMessage.getSpeaker({actor:this.actor}),
        content: `<div class="moss-chat"><h3>Full Night's Rest</h3><p>Spent <strong>1 Supply</strong>. Each normal Adventurer restores <strong>1 Strike</strong>. Corrupted Adventurers use their special daily recovery instead.</p><p>Poison advances to the next day; surviving Poisoned Adventurers may attempt their new daily Poison Save.</p></div>`
      });
      this.render(false);
    }

    async _clearTravelPenaltyEffects(adventurers) {
      const damaged = Boolean(this.actor.system.damagedEquipmentApplied);
      const starvingStacks = Number(this.actor.system.starvingStacks ?? this.actor.system.hungerStacks ?? 0);
      const hadPenalties = Boolean(String(this.actor.system.supplyPenalties ?? "").trim()) || damaged || starvingStacks > 0;

      await this.actor.update({
        "system.supplyPenalties":"",
        "system.damagedEquipmentApplied":false,
        "system.starvingStacks":0,
        "system.hungerStacks":0
      });

      for (const a of adventurers) {
        const effects = a.system.supplyEffects ?? {};
        const updates = {"system.supplyEffects":{starving:0,fatigued:false,noAmmo:false,damagedEquipment:false,hollow:false,brokenSpirits:false}};

        if (damaged && effects.damagedEquipment && !a.system.damagedEquipmentCritVulnerable) {
          updates["system.armorSave"] = Math.max(2, Number(a.system.armorSave ?? 6) - 1);
        }
        updates["system.damagedEquipmentCritVulnerable"] = false;

        const suppressed = String(a.system.suppressedInclination ?? "");
        updates["system.suppressedInclination"] = "";
        if (suppressed === "toughHide") {
          const restoredMax = Number(a.system.strikes?.max ?? 0) + 1;
          updates["system.strikes.max"] = restoredMax;
          updates["system.strikes.value"] = Math.min(Number(a.system.strikes?.value ?? 0), restoredMax);
        }
        if (suppressed === "predator") updates["system.predatorDice"] = Number(a.system.predatorDice ?? 1) + 1;

        if (starvingStacks) {
          const baseMax = Number(updates["system.strikes.max"] ?? a.system.strikes?.max ?? 0);
          const restoredMax = baseMax + starvingStacks;
          updates["system.strikes.max"] = restoredMax;
          updates["system.strikes.value"] = Math.min(Number(a.system.strikes?.value ?? 0), restoredMax);
        }
        await a.update(updates);
      }
      return hadPenalties;
    }

    async _safeZoneRest() {
      const tier = Number(this.actor.system.safeZoneTier ?? 0);
      if (tier < 1) return ui.notifications.warn("Set the Safe Zone Tier to 1, 2, or 3 first.");
      const adventurers = this._playerAdventurers();

      const poisonCured = await this._curePoisonAtSafeZone(adventurers, tier);
      await this._resolvePoisonSleep(adventurers);
      await this._advanceMossMedicDay(adventurers);
      await this._refillMossMedicBags(adventurers);
      await this._refillCombatMedicKits(adventurers, tier);
      await this._refillHarvesterKits(adventurers, tier);
      const clearedPenalties = await this._clearTravelPenaltyEffects(adventurers);

      for (const a of adventurers) {
        if (a.system.poisonDead || a.system.corruptedStoneHollowed) continue;
        if (a.system.path === "corrupted") await this._recoverCorrupted(a);
        else if ([a.system.activeSammichPreset,a.system.activeSammichSecondaryPreset].includes("ghostPepper")) {
          // Ghost Pepper Stack blocks healing until the following day.
        } else {
          const maxStrikes = Math.max(0, Number(a.system.strikes?.max ?? 0));
          await a.update({"system.strikes.value": maxStrikes});
        }
      }

      await this._expireDayItems(adventurers);
      await ChatMessage.create({
        speaker:ChatMessage.getSpeaker({actor:this.actor}),
        content:`<div class="moss-chat"><h3>Safe Zone Rest</h3><p>${clearedPenalties ? "Travel penalties are cleared." : "There were no active travel penalties."} Normal Adventurers completely restore Strikes. Corrupted Adventurers use their daily recovery instead.</p>${tier>=2 ? `<p>Tier ${tier} Safe Zone treatment cures Poison${poisonCured ? ` for <strong>${poisonCured}</strong> Adventurer${poisonCured===1?"":"s"}` : ""}.</p>` : ""}</div>`
      });
      if (clearedPenalties) ui.notifications.info("Moss & Stone: Active Supply Penalties cleared at the Safe Zone.");
      this.render(false);
    }

    async _resupplyAtSafeZone() {
      const tier = Number(this.actor.system.safeZoneTier ?? 0);
      const caps = {1:2,2:4,3:8};
      const cap = caps[tier];
      if (!cap) return ui.notifications.warn("Set the Safe Zone Tier to 1, 2, or 3 first.");
      const adventurers = this._playerAdventurers();
      const poisonCured = await this._curePoisonAtSafeZone(adventurers, tier);
      await this._refillMossMedicBags(adventurers);
      await this._refillCombatMedicKits(adventurers, tier);
      await this._refillHarvesterKits(adventurers, tier);
      const riders = adventurers.filter(a => a.system.path === "reptileRider").length;
      const saddleBonus = riders * 2;
      const target = cap + saddleBonus;
      const oldMax = Number(this.actor.system.supplies?.max ?? 10);
      const newMax = Math.max(oldMax, target);
      await this.actor.update({"system.supplies.value": target, "system.supplies.max": newMax});
      ui.notifications.info(`Tier ${tier} Safe Zone resupplied the party to ${target} Supplies${saddleBonus ? ` (${saddleBonus} extra from Saddle Bags)` : ""}.${poisonCured ? ` Poison cured for ${poisonCured} Adventurer${poisonCured===1?"":"s"}.` : ""}`);
      this.render(false);
    }

    async _nightWithoutSupplies() {
      if (Number(this.actor.system.supplies?.value ?? 0) > 0) return ui.notifications.warn("The party still has Supplies. Spend them on Rest with Supply first.");
      const adventurers = this._playerAdventurers();

      await this._resolvePoisonSleep(adventurers);
      const mossMeal = adventurers.some(a => a.system.mossEdibleHealingPending);
      await this._advanceMossMedicDay(adventurers);
      if (mossMeal) {
        await this._expireDayItems(adventurers);
        for (const a of adventurers) if (!a.system.poisonDead && a.system.path === "corrupted") await this._recoverCorrupted(a);
        await ChatMessage.create({speaker:ChatMessage.getSpeaker({actor:this.actor}),content:mossCard("Edible Healing — Night Rest","<p>The prepared Moss meal feeds the party; no new Supply shortage penalty. Existing shortages remain until a Safe Zone. Ordinary Strike recovery from a Moss meal is left to the RR.</p>","success")});
        return this.render(false);
      }

      let existing = String(this.actor.system.supplyPenalties ?? "").split("\n").filter(Boolean);
      const labels = ["Starving","Fatigued","No Ammo","Damaged Equipment","Hollow","Broken Spirits"];
      let roll, result, label;
      do {
        roll = await (new Roll("1d6")).evaluate();
        result = Number(roll.total);
        label = labels[result - 1];
      } while (result !== 1 && existing.some(x => x.startsWith(label)));

      const partyUpdates = {};
      if (result === 1) {
        const stacks = Number(this.actor.system.starvingStacks ?? 0) + 1;
        partyUpdates["system.starvingStacks"] = stacks;
        existing = existing.filter(x => !x.startsWith("Starving"));
        existing.push(`Starving x${stacks}`);
      } else {
        existing.push(label);
      }
      partyUpdates["system.supplyPenalties"] = existing.join("\n");
      if (result === 4) partyUpdates["system.damagedEquipmentApplied"] = true;
      await this.actor.update(partyUpdates);

      for (const a of adventurers) {
        if (a.system.poisonDead || a.system.corruptedStoneHollowed) continue;
        const e = foundry.utils.deepClone(a.system.supplyEffects ?? {starving:0,fatigued:false,noAmmo:false,damagedEquipment:false,hollow:false,brokenSpirits:false});
        const updates = {};

        if (result === 1) {
          e.starving = Number(e.starving ?? 0) + 1;
          const newMax = Math.max(0, Number(a.system.strikes?.max ?? 0) - 1);
          updates["system.strikes.max"] = newMax;
          updates["system.strikes.value"] = Math.min(Number(a.system.strikes?.value ?? 0), newMax);
        }
        if (result === 2) e.fatigued = true;
        if (result === 3) e.noAmmo = true;
        if (result === 4 && !e.damagedEquipment) {
          e.damagedEquipment = true;
          const currentArmor = Number(a.system.armorSave ?? 6);
          if (currentArmor >= 6) updates["system.damagedEquipmentCritVulnerable"] = true;
          else updates["system.armorSave"] = currentArmor + 1;
        }
        if (result === 5) {
          e.hollow = true;
          updates["system.suppressedInclination"] = "";
        }
        if (result === 6) e.brokenSpirits = true;

        updates["system.supplyEffects"] = e;
        await a.update(updates);
        if (a.system.path === "corrupted") await this._recoverCorrupted(a);
      }

      await this._expireDayItems(adventurers);
      const detail = {
        1:"Maximum Strikes are reduced by 1. Starving can stack.",
        2:"Strength-related tasks and Melee Attacks gain 1 Bane.",
        3:"Ranged Attacks are impossible.",
        4:"Armor Save target worsens by +1. If Armor was already 6+, enemy crits and crit confirmations succeed on 5+.",
        5:"Lose 1 Inclination of your choice until a Safe Zone. Choose it on each affected Adventurer sheet.",
        6:"Hero Dice cannot be used until a Safe Zone."
      }[result];

      await roll.toMessage({
        speaker:ChatMessage.getSpeaker({actor:this.actor}),
        flavor:`<strong>Night Without Supplies</strong><br>Penalty: <strong>${label}</strong><br>${detail}<br><small>Duplicate penalties are rerolled automatically except Starving, which can stack.</small>`
      });
      this.render(false);
    }

    async _awardFailureKarma(actor = this.actor, label = "Failed action") {
      return mossAwardFailureKarma(actor, label);
    }

    async _rollCheck(label, dice, keep) {
      dice = Math.max(1, Number(dice) || 1);
      const formula = dice > 1 ? `${dice}d6${keep === "low" ? "kl1" : "kh1"}` : "1d6";
      const roll = await (new Roll(formula)).evaluate();
      const results = roll.dice[0]?.results?.map(r => r.result) ?? [roll.total];
      const kept = keep === "low" ? Math.min(...results) : Math.max(...results);
      const mode = dice > 1 ? (keep === "low" ? "keep lowest" : "keep highest") : "single die";
      await roll.toMessage({speaker: ChatMessage.getSpeaker({actor: this.actor}), flavor: mossCard(label, `<p>${mode}: <strong>${kept}</strong></p>`)});
    }

    async _rollUntargetedPool(label, boons = 0, banes = 0, notes = []) {
      let target = 4;
      if (this.actor.type === "adventurer") {
        const chosen = await foundry.applications.api.DialogV2.prompt({
          window:{title:`${label} — Target Number`},
          content:`<p>Choose the target number for this check. Leave it blank or enter <strong>0</strong> for an open roll with no success/failure result.</p><input type="number" name="target" value="4" min="0" max="6" placeholder="Open">`,
          ok:{label:"Roll",callback:(event,button,dialog)=>{ const raw=dialog.element.querySelector('[name="target"]').value.trim(); return raw === "" ? 0 : Number(raw); }}
        });
        if (chosen == null) return null;
        target = Number(chosen) <= 0 ? 0 : Math.min(6, Math.max(2, Number(chosen) || 4));
      }
      const trade = await this._evenTradeModifier(notes);
      const net = Number(boons) - Number(banes) + trade;
      const diceCount = 1 + Math.abs(net);
      const keep = net < 0 ? "low" : "high";
      const formula = diceCount > 1 ? `${diceCount}d6${keep === "low" ? "kl1" : "kh1"}` : "1d6";
      const roll = await (new Roll(formula)).evaluate();
      const results = roll.dice[0]?.results?.map(r => r.result) ?? [roll.total];
      const result = keep === "low" ? Math.min(...results) : Math.max(...results);
      const isOpen = target <= 0;
      const success = isOpen ? null : (result !== 1 && result >= target);
      const poolText = net === 0 ? "1d6" : net > 0 ? `${diceCount}d6 keep highest (${net} Boon${net === 1 ? "" : "s"})` : `${diceCount}d6 keep lowest (${Math.abs(net)} Bane${Math.abs(net) === 1 ? "" : "s"})`;
      const noteText = notes?.length ? `<br><small>${notes.join(" • ")}</small>` : "";
      const decisions = !isOpen && !success ? mossDecisionHtml(this.actor, label, result, target) : "";
      const resultHtml = isOpen
        ? `<p><strong>Open Roll</strong> — no target number.</p><p>${poolText}; kept <strong><span class="moss-kept-value">${result}</span></strong></p>`
        : `<p>Target <strong>${target}+</strong></p><p>${poolText}; kept <strong><span class="moss-kept-value">${result}</span></strong></p><p class="moss-result ${success ? "success" : "failure"}">${success ? "SUCCESS" : "FAILURE"}</p>`;
      await roll.toMessage({speaker:ChatMessage.getSpeaker({actor:this.actor}),flavor:mossCard(label, `${resultHtml}${noteText}${decisions}`, isOpen ? "quiet" : (success ? "success" : "danger"))});
      return {roll,result,success,net,target,open:isOpen};
    }

    async _rollTargetPool(label, target, boons = 0, banes = 0, notes = [], awardFailureKarma = true) {
      const trade = await this._evenTradeModifier(notes);
      const net = Number(boons) - Number(banes) + trade;
      const diceCount = 1 + Math.abs(net);
      const keep = net < 0 ? "low" : "high";
      const formula = diceCount > 1 ? `${diceCount}d6${keep === "low" ? "kl1" : "kh1"}` : "1d6";
      const roll = await (new Roll(formula)).evaluate();
      const results = roll.dice[0]?.results?.map(r => r.result) ?? [roll.total];
      const result = keep === "low" ? Math.min(...results) : Math.max(...results);
      const success = result !== 1 && result >= target;
      const poolText = net === 0 ? "1d6" : net > 0 ? `${diceCount}d6 keep highest (${net} Boon${net === 1 ? "" : "s"})` : `${diceCount}d6 keep lowest (${Math.abs(net)} Bane${Math.abs(net) === 1 ? "" : "s"})`;
      const noteText = notes?.length ? `<br><small>${notes.join(" • ")}</small>` : "";
      const decisions = !success && awardFailureKarma ? mossDecisionHtml(this.actor, label, result, target) : "";
      await roll.toMessage({speaker:ChatMessage.getSpeaker({actor:this.actor}), flavor:mossCard(label, `<p>Target <strong>${target}+</strong></p><p>${poolText}; kept <strong><span class="moss-kept-value">${result}</span></strong></p><p class="moss-result ${success ? "success" : "failure"}">${success ? "SUCCESS" : "FAILURE"}</p>${noteText}${decisions}`, success ? "success" : "danger")});
      return {roll,result,success,net,target};
    }

    async _rollTarget(label, target, note = "") {
      const roll = await (new Roll("1d6")).evaluate();
      const result = Number(roll.total);
      const success = result !== 1 && result >= target;
      const decisions = !success ? mossDecisionHtml(this.actor, label, result, target) : "";
      await roll.toMessage({speaker:ChatMessage.getSpeaker({actor:this.actor}), flavor:mossCard(label, `<p>Target <strong>${target}+</strong></p><p>Result: <strong><span class="moss-kept-value">${result}</span></strong></p><p class="moss-result ${success ? "success" : "failure"}">${success ? "SUCCESS" : "FAILURE"}</p>${note ? `<small>${note}</small>` : ""}${decisions}`, success ? "success" : "danger")});
      return {roll,result,success,target};
    }



    _whisperStoneRecipient(preset) {
      if (!TARGETABLE_BENEFICIAL_WHISPER_STONES.has(preset)) {
        return {actor:this.actor, actorRef:this.actor.uuid, name:this.actor.name, isSelf:true, targeted:false};
      }
      const targets = Array.from(game.user?.targets ?? []);
      if (!targets.length) {
        return {actor:this.actor, actorRef:this.actor.uuid, name:this.actor.name, isSelf:true, targeted:false};
      }
      if (targets.length !== 1) {
        ui.notifications.warn("Target exactly one allied Adventurer, or clear your targets to use this Whisper Stone on yourself.");
        return null;
      }
      const token = targets[0];
      const actor = token?.actor;
      if (!actor || actor.type !== "adventurer") {
        ui.notifications.warn("Beneficial Whisper Stones can target an allied Adventurer. Clear the target to use the stone on yourself.");
        return null;
      }
      return {
        actor,
        actorRef: token?.document?.uuid ?? actor.uuid,
        name: token?.name ?? actor.name,
        isSelf: actor.uuid === this.actor.uuid,
        targeted:true
      };
    }

    async _onItemUse(event, {preserveCharge=false, partyRelay=false} = {}) {
      event.preventDefault(); event.stopPropagation();
      if (!game.user.isGM && !this.actor.isOwner) return ui.notifications.warn("You do not control this Adventurer.");
      if (this.actor.system.corruptedStoneHollowed || this.actor.system.corruptedTransformed || this.actor.system.poisonDead) return ui.notifications.warn("This Adventurer is no longer able to use items.");
      const id=event.currentTarget.dataset.itemUse;
      const item=this.actor.items.get(id);
      if (!item) return;
      if (item.type === "whisperStone") {
        if (item.system.drained || item.system.manualPending) return ui.notifications.warn("This stone is drained or awaiting I Read the Manual.");
        await mossEnsureWhisperPreset(item);
        if (!preserveCharge && !partyRelay && this.actor.system.path === "priest" && !item.system.identified) {
          const chosen = await this._priestChooseRandomWhisperEffect(item.system.preset);
          if (chosen && chosen !== item.system.preset) {
            const data = WHISPER_STONES[chosen] ?? WHISPER_STONES[""];
            await item.update({"system.preset":chosen,"system.description":data.description ?? "","system.table":Number(data.table ?? 0),"system.row":Number(data.row ?? 0),"name":data.label});
          }
        }
        const isScholar = this.actor.system.path === "scholar" && !preserveCharge;
        if (isScholar && item.system.manualPending) return ui.notifications.warn(`${item.name} is waiting for the I Read the Manual roll in chat.`);
        const recipient = this._whisperStoneRecipient(item.system.preset);
        if (!recipient) return;
        if (!preserveCharge && !game.user.isGM && ["healing","protection"].includes(item.system.preset) && this._playerAdventurers().some(a=>!a.isOwner)) {
          const gm=Array.from(game.users??[]).find(u=>u.active&&u.isGM);
          if (!gm) return ui.notifications.warn("An active GM is required to apply this party-wide stone.");
          game.socket.emit(`system.${SYSTEM_ID}`,{type:"whisperPartyUse",gmId:gm.id,requesterId:game.user.id,actorRef:this.actor.uuid,itemId:item.id});
          return;
        }
        if (!game.user.isGM && item.system.preset==="lucky" && !recipient.actor.isOwner && !Array.from(game.users??[]).some(u=>u.active&&u.isGM)) return ui.notifications.warn("An active GM is required to apply Lucky to this ally.");
        let automationText;
        if (preserveCharge && ["healing","protection"].includes(item.system.preset) && !game.user.isGM && this._playerAdventurers().some(a=>!a.isOwner)) {
          const gm = Array.from(game.users ?? []).find(u=>u.active && u.isGM);
          if (!gm) return ui.notifications.warn("An active GM is required for this party effect.");
          game.socket.emit(`system.${SYSTEM_ID}`,{type:"stoneTouchedParty",gmId:gm.id,requesterId:game.user.id,actorRef:this.actor.uuid,itemId:item.id,combatId:game.combat.id});
          automationText = "Party effect requested from the active GM.";
        } else automationText = await this._applyWhisperStoneEffect(item.system.preset, recipient.actor, recipient.actorRef);
        const manualHtml = isScholar
          ? `<div class="moss-scholar-manual" data-actor-uuid="${this.actor.uuid}" data-item-id="${item.id}"><p><strong>I Read the Manual:</strong> roll 1d6. On a 6, the Whisper Stone is not consumed.</p><button type="button" class="moss-scholar-manual-button">Roll I Read the Manual</button></div>`
          : "";
        const recipientText = TARGETABLE_BENEFICIAL_WHISPER_STONES.has(item.system.preset)
          ? `<p><strong>Recipient:</strong> ${foundry.utils.escapeHTML(recipient.name)}</p>`
          : "";
        await ChatMessage.create({speaker:ChatMessage.getSpeaker({actor:this.actor}),content:`<div class="moss-chat"><h3>${this.actor.name} uses ${item.name}</h3>${recipientText}<p>${item.system.description || "The stone's power is revealed."}</p>${automationText ? `<p><strong>Automated:</strong> ${automationText}</p>` : ""}${preserveCharge?"<p><strong>Stone Touched:</strong> charge preserved.</p>":""}${manualHtml}</div>`});
        if (!preserveCharge) await item.update(isScholar ? {"system.manualPending":true} : {"system.drained":true});
        await mossRevealWhisperStone(item);
        this.render(false);
        return;
      }
      if (item.type === "corruptedWhisperStone") {
        if (this.actor.type !== "adventurer" || this.actor.system.path==="corrupted") return ui.notifications.warn("Use the innate Corrupted Path casting controls for a Corrupted Adventurer.");
        const data = CORRUPTED_WHISPER_STONES[item.system.preset];
        if (!data || !item.system.preset) return ui.notifications.warn("Select an official Corrupted Stone type.");
        const prompt=await foundry.applications.api.DialogV2.prompt({window:{title:"Corrupted Whisper Stone — Cast"},content:`<p>${data.description}</p><p>Agree on the intent, anchoring and number of dice with the RR first. The spell always works; each rolled 1 costs a permanent Strike and adds a Flaw.</p><label>Intent<textarea name="intent" required></textarea></label><label>RR-approved dice<input name="dice" type="number" min="1" max="30" value="1" required></label>`,ok:{label:"Cast",callback:(_event,button)=>({intent:String(button.form.elements.intent.value).trim(),dice:Number(button.form.elements.dice.value)})},rejectClose:false});
        if (!prompt) return;
        if (!prompt.intent || !Number.isInteger(prompt.dice) || prompt.dice<1 || prompt.dice>30) return ui.notifications.warn("Enter the intended effect and 1–30 RR-approved dice.");
        const roll=await (new Roll(prompt.dice+"d6")).evaluate();
        const ones=(roll.dice[0]?.results??[]).filter(r=>Number(r.result)===1).length;
        const sys=this.actor.system;
        const outcome=mossOrdinaryCorruption(sys,ones);
        if (ones) await this.actor.update(outcome);
        await roll.toMessage({speaker:ChatMessage.getSpeaker({actor:this.actor}),flavor:mossCard(data.label,`<p><strong>Intent:</strong> ${foundry.utils.escapeHTML(prompt.intent)}</p><p>The spell works. ${ones} rolled 1(s): ${ones} permanent Strike loss, ${ones} additional Flaw(s), and RR complications.</p><p>No Karma or Hero Dice may be used to prevent this cost. The stone is not consumed.</p>${outcome["system.corruptedStoneHollowed"]?"<p><strong>HOLLOW EYES:</strong> the character is no longer a playable Adventurer. RR takes control.</p>":""}`,ones?"danger":"success")});
        return this.render(false);
      }
      if (item.type === "sammich") {
        if (this.actor.system.path === "corrupted") return ui.notifications.warn(`${this.actor.name} is Corrupted. Not the Same Critter prevents consumable items such as Sammiches from affecting them.`);
        let name=item.name;
        let effect=item.system.description || "";
        if (item.system.preset === "mysteryMeat") {
          const keys=Object.keys(SAMMICHES).filter(k => k && k !== "mysteryMeat");
          const first=keys[Math.floor(Math.random()*keys.length)];
          let second=keys[Math.floor(Math.random()*keys.length)];
          if (keys.length>1) while(second===first) second=keys[Math.floor(Math.random()*keys.length)];
          const a=SAMMICHES[first], b=SAMMICHES[second];
          effect=`Mystery Meat effects:\n• ${a.label}: ${a.description}\n• ${b.label}: ${b.description}`;
          name=`Mystery Meat (${a.label} + ${b.label})`;
        }
        let primaryPreset=item.system.preset || "";
        let secondaryPreset="";
        if (item.system.preset === "mysteryMeat") {
          const match=name.match(/^Mystery Meat \((.+) \+ (.+)\)$/);
          if (match) {
            primaryPreset=Object.entries(SAMMICHES).find(([,d])=>d.label===match[1])?.[0] || "";
            secondaryPreset=Object.entries(SAMMICHES).find(([,d])=>d.label===match[2])?.[0] || "";
          }
        }
        await this._clearCurrentSammichEffects(false);
        await this.actor.update({"system.activeSammichName":name,"system.activeSammichEffect":effect,"system.activeSammichPreset":primaryPreset,"system.activeSammichSecondaryPreset":secondaryPreset,"system.sammich":`${name}\n${effect}`});
        const automated=await this._applySammichEffects([primaryPreset,secondaryPreset].filter(Boolean));
        await ChatMessage.create({speaker:ChatMessage.getSpeaker({actor:this.actor}),content:`<div class="moss-chat"><h3>${this.actor.name} eats ${item.name}</h3><p>${effect.replace(/\n/g,"<br>")}</p>${automated ? `<p><strong>Automated:</strong> ${automated}</p>` : ""}<small>This replaces any previous Sammich effect for the day.</small></div>`});
        await item.delete();
        this.render(false);
        return;
      }
      if (item.type === "tinkerTool") {
        await ChatMessage.create({speaker:ChatMessage.getSpeaker({actor:this.actor}),content:`<div class="moss-chat"><h3>${this.actor.name} uses ${item.name}</h3><p>${item.system.description || "No description."}</p></div>`});
      }
    }

    _activeSammichPresets() {
      return [this.actor.system.activeSammichPreset, this.actor.system.activeSammichSecondaryPreset].filter(Boolean);
    }

    _healingBlocked(actor=this.actor) {
      return [actor.system.activeSammichPreset, actor.system.activeSammichSecondaryPreset].includes("ghostPepper");
    }

    async _applyWhisperStoneEffect(preset, recipientActor=this.actor, recipientRef=this.actor.uuid) {
      if (!preset) return "";
      if (preset === "healing") {
        const adventurers=this._playerAdventurers();
        let healed=0, poisonCleared=0, blocked=0;
        for (const a of adventurers) {
          const updates={};
          if (a.system.path !== "corrupted" && !a.system.poisonDead && !a.system.corruptedStoneHollowed && (a.system.poisonActive || Number(a.system.poisonMarks??0)>0)) {
            updates["system.poisonMarks"]=0; updates["system.poisonActive"]=false; updates["system.poisonDays"]=0; updates["system.poisonDailySaveUsed"]=false; updates["system.poisonDead"]=false; updates["system.poisonTerminal"]=false; updates["system.poisonCurePending"]=false; poisonCleared++;
          }
          if (a.system.path !== "corrupted" && !a.system.poisonDead && !a.system.corruptedStoneHollowed && !this._healingBlocked(a)) {
            const cur=Number(a.system.strikes?.value??0), max=Number(a.system.strikes?.max??cur);
            if (cur<max) { updates["system.strikes.value"]=Math.min(max,cur+1); healed++; }
          } else if (this._healingBlocked(a)) blocked++;
          if (Object.keys(updates).length) await a.update(updates);
        }
        return `Party healing applied: ${healed} Adventurer${healed===1?"":"s"} restored 1 Strike; Poison cleared from ${poisonCleared}. ${blocked ? `${blocked} healing effect${blocked===1?" was":"s were"} blocked by Ghost Pepper Stack.` : ""}`;
      }
      if (preset === "lucky") {
        const applied = await mossRequestWhisperActorEffect(recipientRef ?? recipientActor?.uuid, "lucky", true);
        return applied ? `Whisper Stone of the Lucky applied to ${recipientActor?.name ?? "the recipient"}: +1 Boon on their checks for the scene.` : "Lucky effect could not be applied automatically.";
      }
      if (TARGETABLE_BENEFICIAL_WHISPER_STONES.has(preset) && recipientActor && recipientActor.uuid !== this.actor.uuid) {
        return `Effect directed at ${recipientActor.name}. Resolve the stone's described effect for that Adventurer.`;
      }
      if (preset === "protection") {
        const adventurers=this._playerAdventurers();
        for (const a of adventurers) await a.update({"system.whisperEffects.protection":true});
        return "Protection applied to the party. Each Adventurer's next failed Armor Save is absorbed, then their protection ends.";
      }
      return "";
    }

    async _clearCurrentSammichEffects(clearDisplay=true, newDay=false) {
      const bonus=Number(this.actor.system.sammichTempStrikeBonus??0);
      const sys=this.actor.system;
      const extra=Math.max(0,Math.min(Number(sys.heroDice??0),Number(sys.sammichExtraHeroDice??0)));
      const returned=newDay ? Math.max(0,Number(sys.sammichHeroDiceOwed??0)) : 0;
      const updates={"system.sammichTempStrikeBonus":0,"system.sammichExtraHeroDice":0,"system.heroDice":Math.max(0,Number(sys.heroDice??0)-extra)+returned,"system.sammichHabeneroTurn":""};
      if (newDay) updates["system.sammichHeroDiceOwed"]=0;
      if (bonus>0) {
        const oldMax=Number(this.actor.system.strikes?.max??0);
        const newMax=Math.max(0,oldMax-bonus);
        updates["system.strikes.max"]=newMax;
        updates["system.strikes.value"]=Math.min(Number(this.actor.system.strikes?.value??0),newMax);
      }
      if (clearDisplay) {
        updates["system.activeSammichName"]="";
        updates["system.activeSammichEffect"]="";
        updates["system.activeSammichPreset"]="";
        updates["system.activeSammichSecondaryPreset"]="";
        updates["system.sammich"]="";
      }
      await this.actor.update(updates,{mossSkipSammichAccounting:true});
    }

    async _applySammichEffects(presets) {
      const applied=[];
      if (presets.includes("iceCream")) {
        await this.actor.update({"system.heroDice":Number(this.actor.system.heroDice??0)+3,"system.sammichExtraHeroDice":3});
        applied.push("Ice Cream Sammich granted 3 extra Hero Dice for today");
      }
      if (presets.includes("pbj")) applied.push("Peanut Butter and Jelly tracks Hero Dice spent today for return tomorrow");
      if (presets.includes("egg")) {
        const bonus=2;
        const max=Number(this.actor.system.strikes?.max??0), cur=Number(this.actor.system.strikes?.value??0);
        await this.actor.update({"system.strikes.max":max+bonus,"system.strikes.value":cur+bonus,"system.sammichTempStrikeBonus":bonus});
        applied.push("Egg Sammich added +2 temporary Strikes");
      }
      if (presets.includes("froggyFlatbread") && !this.actor.system.poisonDead && (this.actor.system.poisonActive || Number(this.actor.system.poisonMarks??0)>0)) {
        await this.actor.update({"system.poisonMarks":0,"system.poisonActive":false,"system.poisonDays":0,"system.poisonDailySaveUsed":false,"system.poisonDead":false,"system.poisonTerminal":false,"system.poisonCurePending":false});
        applied.push("Froggy Flatbread removed existing Poison and grants immunity for the day");
      }
      if (presets.includes("champion")) applied.push("Champion Sammich will add 1 Boon to Miraculous Saves");
      if (presets.includes("cloverClub")) applied.push("Clover Club will confirm crits on 5+");
      if (presets.includes("ghostPepper")) applied.push("Ghost Pepper Stack makes attacks auto-hit and blocks healing");
      return applied.join("; ");
    }

    async _onSammichAction(event) {
      event.preventDefault();
      const action=event.currentTarget.dataset.sammichAction;
      const presets=this._activeSammichPresets();
      if (action === "pepper-panini") {
        if (!presets.includes("pepperPanini")) return;
        const target=mossSingleAttackTarget(this.actor);
        if (!target) return ui.notifications.warn("Target exactly one enemy in melee range.");
        const ok=await foundry.applications.api.DialogV2.confirm({window:{title:"Pepper Panini"},content:"<p>Confirm the enemy is in melee range. This uses your attack action.</p>",yes:{label:"Bite"},no:{label:"Cancel"},rejectClose:false});
        if (!ok) return;
        const roll=await (new Roll("1d6")).evaluate();
        const burned=Number(roll.total)!==6;
        if (burned) await mossRequestStrikeDamage(mossTokenUuidFromTarget(target),1);
        await roll.toMessage({speaker:ChatMessage.getSpeaker({actor:this.actor}),flavor:mossCard("Pepper Panini",`<p>${foundry.utils.escapeHTML(target.name)} rolls to avoid the burn (6+): <strong>${roll.total}</strong>.</p><p>${burned?"Burned — 1 Strike.":"Avoids the burn — no damage."}</p><p>Uses the Adventurer's action; no attack roll.</p>`,burned?"success":"quiet")});
        return;
      }
      if (action === "gyro") {
        if (!presets.includes("gyro")) return;
        if (mossKarmaBlocked(this.actor)) return ui.notifications.warn("Karma cannot be spent right now.");
        const karma=Number(this.actor.system.karma??0);
        if (karma<3) return ui.notifications.warn("You need 3 Karma to convert it into 1 Hero Die.");
        await this.actor.update({"system.karma":karma-3,"system.heroDice":Number(this.actor.system.heroDice??0)+1});
        await ChatMessage.create({speaker:ChatMessage.getSpeaker({actor:this.actor}),content:`<div class="moss-chat"><h3>Gyro</h3><p>${this.actor.name} spends 3 Karma and gains 1 Hero Die.</p></div>`});
      }
      if (action === "habenero") {
        if (!presets.includes("habenero")) return;
        const combat=game.combat;
        if (!combat?.started) return ui.notifications.warn("Start combat first.");
        const turnKey=combat.id+":"+combat.round;
        if (this.actor.system.sammichHabeneroTurn===turnKey) return ui.notifications.warn("Extra attack already used this round.");
        await this.actor.update({"system.sammichHabeneroTurn":turnKey});
        const roll=await (new Roll("1d6")).evaluate();
        const hurt=Number(roll.total)===1;
        if (hurt) await this.actor.update({"system.strikes.value":Math.max(0,Number(this.actor.system.strikes?.value??0)-1)});
        await roll.toMessage({speaker:ChatMessage.getSpeaker({actor:this.actor}),flavor:`<strong>Hollerin' Habenero Hoagie — Extra Attack</strong><br>${hurt ? "Rolled 1: take <strong>1 Strike</strong>." : "No self-damage."}<br><small>You may now make the extra attack using the normal Attack controls.</small>`});
      }
      this.render(false);
    }

    async _clearItemSceneEffects(event) {
      event?.preventDefault?.();
      await this.actor.update({"system.whisperEffects.lucky":false,"system.whisperEffects.protection":false});
      this.render(false);
    }

    async _onItemDelete(event) {
      event.preventDefault(); event.stopPropagation();
      const item=this.actor.items.get(event.currentTarget.dataset.itemDelete);
      if (!item) return;
      const ok=await Dialog.confirm({title:`Delete ${item.name}?`,content:`<p>Remove <strong>${item.name}</strong> from ${this.actor.name}?</p>`});
      if (ok) await item.delete();
    }

    async _clearSammich(event) {
      event.preventDefault();
      await this._clearCurrentSammichEffects(true,true);
      this.render(false);
    }

    async _onAdjust(event) {
      event.preventDefault();
      event.stopPropagation();
      const path = event.currentTarget.dataset.adjust;
      const delta = Number(event.currentTarget.dataset.delta || 0);
      if (!path || !delta) return;
      const current = foundry.utils.getProperty(this.actor.system, path);
      let value = Number(current ?? 0) + delta;
      if (path === "strikes.value") {
        const max = Number(this.actor.system.strikes?.max ?? value);
        value = Math.max(0, Math.min(value, max));
      }
      if (path === "poisonMarks") value = Math.max(0, value);
      if (["karma", "heroDice", "supplies.value"].includes(path)) value = Math.max(0, value);
      const adjustUpdates = {[`system.${path}`]: value};
      if (path === "poisonMarks") {
        adjustUpdates["system.poisonActive"] = value > 0;
        if (value === 0) {
          adjustUpdates["system.poisonDays"] = 0;
          adjustUpdates["system.poisonDailySaveUsed"] = false;
          adjustUpdates["system.poisonDead"] = false;
          adjustUpdates["system.poisonCurePending"] = false;
        } else if (Number(this.actor.system.poisonDays ?? 0) < 1) {
          adjustUpdates["system.poisonDays"] = 1;
        }
      }
      await this.actor.update(adjustUpdates);
      if (path === "strikes.value" && value <= 0 && this.actor.type === "adventurer" && this.actor.system.path === "corrupted" && !this.actor.system.corruptedTransformed) {
        await this.actor.update({"system.corruptedTransformed":true});
        await ChatMessage.create({speaker:ChatMessage.getSpeaker({actor:this.actor}), content:mossCard("A Deal Kept", `<p><strong>${this.actor.name}</strong> has reached 0 Strikes and becomes a Hollow Tongue. The character is no longer under player control.</p>`, "danger")});
      }
    }
  }

  Items.unregisterSheet("core", ItemSheet, {types:["whisperStone","corruptedWhisperStone","sammich","tinkerTool"]});
  Items.registerSheet(SYSTEM_ID, MossAndStoneItemSheet, {types:["whisperStone","corruptedWhisperStone","sammich","tinkerTool"], makeDefault:true, label:"Moss and Stone Item Sheet"});

  Actors.unregisterSheet("core", ActorSheet, {types: ["adventurer", "enemy", "party"]});
  Actors.registerSheet(SYSTEM_ID, MossAndStoneActorSheet, {types: ["adventurer", "enemy", "party"], makeDefault: true, label: "Moss and Stone Sheet"});
});

// v0.11.1 — Adventurers should use linked tokens so double-clicking a token
// opens/edits the same world Actor sheet. Enemies remain unlinked so multiple
// copies can track their own Strikes and conditions independently.
Hooks.on("preCreateActor", (actor) => {
  if (actor.type === "adventurer") actor.updateSource({prototypeToken: {actorLink: true}, system: {toHit: 3}, flags: {[SYSTEM_ID]:{v026HunterStats:true}}});
  if (actor.type === "enemy") actor.updateSource({prototypeToken: {actorLink: false}, system: {toHit: 3}});
});

async function ensurePrototypeTokenDefaults() {
  if (!game.user?.isGM) return;
  const updates = [];
  for (const actor of game.actors ?? []) {
    if (actor.type === "adventurer" && !actor.prototypeToken?.actorLink) {
      updates.push(actor.update({"prototypeToken.actorLink": true}));
    }
    if (actor.type === "enemy" && actor.prototypeToken?.actorLink) {
      updates.push(actor.update({"prototypeToken.actorLink": false}));
    }
  }
  if (updates.length) await Promise.all(updates);
}

async function ensureToHitDefaults() {
  if (!game.user?.isGM) return;
  const updates = [];
  for (const actor of game.actors ?? []) {
    if (!["adventurer", "enemy"].includes(actor.type)) continue;
    const raw = actor.system?.toHit;
    if (raw === undefined || raw === null || raw === "" || !Number.isFinite(Number(raw))) updates.push(actor.update({"system.toHit":3}));
  }
  // Unlinked NPC token actors may carry scene-specific system data. Seed those too.
  for (const scene of game.scenes ?? []) {
    for (const token of scene.tokens ?? []) {
      const actor = token.actor;
      if (!actor || !["adventurer", "enemy"].includes(actor.type)) continue;
      const raw = actor.system?.toHit;
      if (raw === undefined || raw === null || raw === "" || !Number.isFinite(Number(raw))) updates.push(actor.update({"system.toHit":3}));
    }
  }
  if (updates.length) await Promise.allSettled(updates);
}

async function ensureV028Items() {
  if (!game.user?.isGM) return;
  const catalogs={whisperStone:WHISPER_STONES,corruptedWhisperStone:CORRUPTED_WHISPER_STONES,sammich:SAMMICHES,tinkerTool:TINKER_TOOLS};
  const oldNames={arcing:"Whisper Arcing",spokenPersuasion:"Whisper Stone of Spoken Persuasion",open:"Whisper Stone of the Open",firestarter:"Firestarter/Lighter",habenero:"Hollerin' Habenero Hoagie"};
  const actors=[...(game.actors??[])];
  for (const scene of game.scenes??[]) for (const token of scene.tokens??[]) if (token.actor && !actors.some(a=>a.uuid===token.actor.uuid)) actors.push(token.actor);
  for (const actor of actors) {
    if (actor.type!=="adventurer" || actor.getFlag(SYSTEM_ID,"v028ActiveSammich")) continue;
    const sys=actor.system;
    const presets=[sys.activeSammichPreset,sys.activeSammichSecondaryPreset].filter(k=>k&&SAMMICHES[k]);
    const updates={[`flags.${SYSTEM_ID}.v028ActiveSammich`]:true};
    if (presets.length && sys.activeSammichName) {
      const description=presets.length===1?SAMMICHES[presets[0]].description:"Mystery Meat effects:\n"+presets.map(k=>"• "+SAMMICHES[k].label+": "+SAMMICHES[k].description).join("\n");
      updates[`flags.${SYSTEM_ID}.v028PreviousSammichEffect`]=sys.activeSammichEffect;
      updates["system.activeSammichEffect"]=description;
      updates["system.sammich"]=sys.activeSammichName+"\n"+description;
    }
    await actor.update(updates);
  }
  for (const item of [...(game.items??[]),...actors.flatMap(a=>Array.from(a.items??[]))]) {
    const data=catalogs[item.type]?.[item.system?.preset];
    if (!data || !item.system.preset || item.getFlag(SYSTEM_ID,"v028Catalog")) continue;
    const updates={"system.description":data.description,[`flags.${SYSTEM_ID}.v028Catalog`]:true};
    if (item.system.description && item.system.description!==data.description) updates[`flags.${SYSTEM_ID}.v028PreviousDescription`]=item.system.description;
    if (item.name===oldNames[item.system.preset] && !(item.type==="whisperStone"&&!item.system.identified&&item.getFlag(SYSTEM_ID,"hiddenWhisperName"))) updates.name=data.label;
    await item.update(updates);
  }
}

async function ensureV027Catalog() {
  if (!game.user?.isGM) return;
  const actors = [...(game.actors ?? [])];
  for (const scene of game.scenes ?? []) for (const token of scene.tokens ?? []) {
    const actor = token.actor;
    if (actor && !actors.some(a => a.uuid === actor.uuid)) actors.push(actor);
  }
  for (const actor of actors) {
    if (actor.type !== "adventurer" || actor.getFlag(SYSTEM_ID,"v027Catalog")) continue;
    const s = actor.system;
    const archived = {...(actor.getFlag(SYSTEM_ID,"v027RetiredChoices") ?? {})};
    const updates = {};
    for (const field of ["inclination1","inclination2","inclination3","suppressedInclination"]) {
      if (["sharpInstincts","feisty"].includes(s[field])) { archived[field] = s[field]; updates["system."+field] = ""; }
    }
    if (s.predatorAbility === "heightenedSenses") {
      archived.predatorAbility = s.predatorAbility;
      updates["system.predatorAbility"] = "stoneTouched";
    }
    updates[`flags.${SYSTEM_ID}.v027RetiredChoices`] = archived;
    updates[`flags.${SYSTEM_ID}.v027Catalog`] = true;
    await actor.update(updates);
  }
}

async function ensureV026HunterStats() {
  if (!game.user?.isGM) return;
  const actors = [...(game.actors ?? [])];
  for (const scene of game.scenes ?? []) for (const token of scene.tokens ?? []) {
    const actor = token.actor;
    if (actor && !actors.some(a => a.uuid === actor.uuid)) actors.push(actor);
  }
  for (const actor of actors) {
    if (actor.type !== "adventurer" || actor.system.path !== "hollowTongueHunter" || actor.getFlag(SYSTEM_ID,"v026HunterStats")) continue;
    const updates = {[`flags.${SYSTEM_ID}.v026HunterStats`]:true};
    if (Number(actor.system.miraculousSave) === 6) updates["system.miraculousSave"] = 5;
    await actor.update(updates);
  }
}

async function ensureV024CoreMigration() {
  if (!game.user?.isGM) return;
  const targetVersion = "0.2.5";
  if (game.settings.get(SYSTEM_ID, "v024CoreMigration") === targetVersion) return;

  for (const actor of game.actors ?? []) {
    if (actor.type === "adventurer") {
      const s = actor.system ?? {};
      const old = s.supplyEffects ?? {};
      const migratedEffects = {
        starving: Math.max(0, Number(old.starving ?? old.hunger ?? 0)),
        fatigued: Boolean(old.fatigued),
        noAmmo: Boolean(old.noAmmo),
        damagedEquipment: Boolean(old.damagedEquipment),
        hollow: Boolean(old.hollow ?? old.brokenSpirits),
        brokenSpirits: Boolean(old.faithless)
      };
      const marks = Math.max(0, Number(s.poisonMarks ?? 0));
      const legacyTerminal = Boolean(s.poisonTerminal);
      const active = Boolean(s.poisonActive) || marks > 0 || legacyTerminal;
      await actor.update({
        "system.supplyEffects": migratedEffects,
        "system.poisonMarks": marks,
        "system.poisonActive": active,
        "system.poisonDays": Number.isFinite(Number(s.poisonDays)) && Number(s.poisonDays) > 0 ? Number(s.poisonDays) : (legacyTerminal ? 3 : (active ? 1 : 0)),
        "system.poisonDailySaveUsed": s.poisonDailySaveUsed ?? active,
        "system.poisonDead": Boolean(s.poisonDead),
        "system.poisonTerminal": false
      });
    }

    if (actor.type === "party") {
      const oldText = String(actor.system?.supplyPenalties ?? "");
      const migratedText = oldText.split("\n").filter(Boolean).map(line => {
        if (line.startsWith("Hunger")) return line.replace(/^Hunger/, "Starving");
        if (line.startsWith("Faithless")) return line.replace(/^Faithless/, "Broken Spirits");
        if (line.startsWith("Broken Spirits")) return line.replace(/^Broken Spirits/, "Hollow");
        return line;
      }).join("\n");
      await actor.update({
        "system.supplyPenalties": migratedText,
        "system.starvingStacks": Math.max(0, Number(actor.system?.starvingStacks ?? actor.system?.hungerStacks ?? 0)),
        "system.hungerStacks": 0
      });
    }
  }

  await game.settings.set(SYSTEM_ID, "v024CoreMigration", targetVersion);
  ui.notifications.info("Moss & Stone v0.2.5: v0.24 Core Mechanics migration complete.");
}

async function ensureStarterItemFolder(name) {
  let folder = game.folders?.find(f => f.type === "Item" && f.name === name && !f.folder);
  if (!folder) folder = await Folder.create({name, type: "Item"});
  return folder;
}

function starterItemExists(type, preset) {
  return game.items?.some(i => i.type === type && i.system?.preset === preset) ?? false;
}

async function installStarterItems() {
  if (!game.user?.isGM) return;

  const installedVersion = game.settings.get(SYSTEM_ID, "starterItemLibraryVersion");
  if (installedVersion === STARTER_ITEM_LIBRARY_VERSION) return;

  const folders = {
    whisperStone: await ensureStarterItemFolder("Moss & Stone — Whisper Stones"),
    corruptedWhisperStone: await ensureStarterItemFolder("Moss & Stone — Corrupted Whisper Stones"),
    sammich: await ensureStarterItemFolder("Moss & Stone — Sammiches"),
    tinkerTool: await ensureStarterItemFolder("Moss & Stone — Tinker Tools")
  };

  const catalogs = [
    ["whisperStone", WHISPER_STONES],
    ["corruptedWhisperStone", CORRUPTED_WHISPER_STONES],
    ["sammich", SAMMICHES],
    ["tinkerTool", TINKER_TOOLS]
  ];

  let created = 0;
  for (const [type, catalog] of catalogs) {
    for (const [preset, data] of Object.entries(catalog)) {
      if (!preset || starterItemExists(type, preset)) continue;

      const system = {
        preset,
        description: data.description ?? ""
      };

      if (type === "whisperStone") {
        Object.assign(system, {
          identified: false,
          drained: false,
          table: Number(data.table ?? 0),
          row: Number(data.row ?? 0)
        });
      } else if (type === "sammich") {
        Object.assign(system, {
          table: Number(data.table ?? 0),
          row: Number(data.row ?? 0)
        });
      } else if (type === "tinkerTool") {
        Object.assign(system, {
          tier: Number(data.tier ?? 1),
          row: Number(data.row ?? 0)
        });
      }

      await Item.create({
        name: data.label,
        type,
        folder: folders[type]?.id ?? null,
        system,
        flags: {
          [SYSTEM_ID]: {
            starterItem: true,
            preset
          }
        }
      });
      created += 1;
    }
  }

  await game.settings.set(SYSTEM_ID, "starterItemLibraryVersion", STARTER_ITEM_LIBRARY_VERSION);
  if (created > 0) {
    ui.notifications?.info(`Moss & Stone: added ${created} starter items to the Items directory.`);
  }
}



// v1.2.0 — keep Foundry's native Combat Encounter, but drive it with Predator side phases.
Hooks.on("renderCombatTracker", mossRenderSideCombatTracker);

// Refresh already-open Adventurer sheets when combat availability changes.
function mossRefreshPredatorSheets() {
  const actors = new Set([...(game.actors ?? []), ...Array.from(canvas?.scene?.tokens ?? []).map(t=>t.actor)]);
  for (const actor of actors) {
    if (actor?.type !== "adventurer" || !actor.sheet?.rendered) continue;
    actor.sheet._preserveScrollForNextRender?.();
    actor.sheet.render(false);
  }
}
Hooks.on("combatStart", mossRefreshPredatorSheets);
Hooks.on("combatEnd", mossRefreshPredatorSheets);
Hooks.on("deleteCombat", mossRefreshPredatorSheets);
Hooks.on("updateCombat", (combat,changed) => {
  if (Object.prototype.hasOwnProperty.call(changed ?? {},"round")) mossRefreshPredatorSheets();
});

Hooks.on("combatStart", async combat => {
  if (!game.user?.isGM) return;
  await mossEnsurePredatorRound(combat);
});

Hooks.on("updateCombat", async (combat, changed) => {
  if (!combat?.started) return;
  const roundChanged = Object.prototype.hasOwnProperty.call(changed ?? {}, "round");
  if (roundChanged) {
    // New round: remove the previous actor's orange/native marker and custom ring immediately.
    await combat.unsetFlag(SYSTEM_ID, "spotlightCombatantId");
    mossClearAllTurnRings(combat);
    if (game.user?.isGM) await mossEnsurePredatorRound(combat);
  }
  mossRefreshSpotlightTurnMarker(combat);
});

Hooks.on("createCombatant", async combatant => {
  if (!game.user?.isGM) return;
  const combat = combatant?.parent;
  if (!combat?.started) return;
  const firstSide = combat.getFlag(SYSTEM_ID, "firstSide") || "adventurer";
  const side = mossCombatSide(combatant);
  const initiative = side === firstSide ? 20 : side === "other" ? 0 : 10;
  await combatant.update({initiative, [`flags.${SYSTEM_ID}.actedRound`]:0});
});

Hooks.on("deleteCombat", combat => {
  mossClearAllTurnRings(combat, {restoreNative:true});
});

Hooks.on("combatEnd", combat => {
  mossClearAllTurnRings(combat, {restoreNative:true});
});

Hooks.on("canvasReady", () => {
  if (game.combat?.started) mossRefreshSpotlightTurnMarker(game.combat);
});

Hooks.once("ready", async () => {
  game.socket?.on(`system.${SYSTEM_ID}`, async data => {
    if (!data || typeof data !== "object") return;
    if (data.type === "applyWhisperActorEffect") {
      if (!game.user?.isGM || game.user.id !== data.gmId) return;
      const requester = game.users?.get?.(data.requesterId);
      if (!requester) return;
      const allowedEffects = new Set(["lucky", "protection"]);
      if (!allowedEffects.has(String(data.effectKey ?? ""))) return;
      await mossApplyWhisperActorEffectAsGM(data.actorRef, String(data.effectKey), Boolean(data.value));
      return;
    }
    if (data.type === "applyStrikeDamage") {
      if (!game.user?.isGM || game.user.id !== data.gmId) return;
      await mossApplyStrikeDamageAsGM(data.tokenUuid, data.amount);
      return;
    }
    if (data.type === "whisperPartyUse") {
      if (!game.user?.isGM || game.user.id!==data.gmId) return;
      const requester=game.users?.get(data.requesterId);
      const actor=await mossResolveActorReference(data.actorRef);
      const item=actor?.items?.get(data.itemId);
      if (!requester || !actor?.testUserPermission(requester,"OWNER") || actor.type!=="adventurer" || item?.type!=="whisperStone" || item.system.drained || item.system.manualPending || !["healing","protection"].includes(item.system.preset)) return;
      await actor.sheet._onItemUse({preventDefault(){},stopPropagation(){},currentTarget:{dataset:{itemUse:item.id}}},{partyRelay:true});
      return;
    }
    if (data.type === "stoneTouchedParty") {
      if (!game.user?.isGM || game.user.id !== data.gmId || !game.combat?.started || game.combat.id !== data.combatId) return;
      const requester = game.users?.get(data.requesterId);
      const actor = await mossResolveActorReference(data.actorRef);
      const item = actor?.items?.get(data.itemId);
      if (!requester || !actor?.testUserPermission(requester,"OWNER") || actor.type !== "adventurer" || actor.system.stoneTouchedCombat !== data.combatId || actor.system.stoneTouchedItem !== data.itemId || actor.system.stoneTouchedApplied === data.combatId || mossEffectivePredatorAbility(actor) !== "stoneTouched" || item?.type !== "whisperStone" || item.system.drained || !["healing","protection"].includes(item.system.preset)) return;
      await actor.update({"system.stoneTouchedApplied":data.combatId});
      const result = await actor.sheet._applyWhisperStoneEffect(item.system.preset);
      await ChatMessage.create({speaker:ChatMessage.getSpeaker({actor}),content:mossCard("Stone Touched — Party Effect",`<p>${result}</p>`)});
      return;
    }
    if (data.type === "pathTreatment") {
      if (!game.user?.isGM || game.user.id !== data.gmId) return;
      const requester = game.users?.get?.(data.requesterId);
      const actor = await mossResolveActorReference(data.actorRef);
      const target = await mossResolveActorReference(data.targetRef);
      if (!requester || !actor || !target || actor.type !== "adventurer" || target.type !== "adventurer" || !actor.testUserPermission?.(requester,"OWNER")) return;
      if (actor.uuid !== target.uuid && !Array.from(canvas?.scene?.tokens ?? []).some(t => t.actor?.uuid === target.uuid)) return;
      if (data.action === "absorption" && actor.system.path === "mossMedic") {
        await actor.sheet._onMossMedicAction({preventDefault(){},currentTarget:{dataset:{mossMedicAction:"absorption"}}},target);
      } else if (data.action === "poison-removal" && actor.system.path === "harvester") {
        await actor.sheet._onHarvesterAction({preventDefault(){},currentTarget:{dataset:{harvesterAction:"poison-removal"}}},target);
      }
      return;
    }
    if (data.type === "partyAction") {
      if (!game.user?.isGM || game.user.id !== data.gmId) return;
      const requester = game.users?.get?.(data.requesterId);
      const partyActor = await mossResolvePartyActor(data.actorRef);
      const allowed = new Set(["rest-supply","safe-rest","resupply","no-supply","enter-safe-zone","predator-round","guarantee-predator","end-scene","identify-stones","combat-summary"]);
      const action = String(data.action ?? "");
      if (!requester || !partyActor || !allowed.has(action)) return;
      if (!requester.isGM && !new Set(["rest-supply","safe-rest","resupply","no-supply","enter-safe-zone"]).has(action)) return;
      if (!partyActor.testUserPermission?.(requester, "OWNER")) return;
      await partyActor.sheet?._runPartyAction?.(action);
      return;
    }
    if (data.type === "combatTakeTurn") {
      if (!game.user?.isGM || game.user.id !== data.gmId) return;
      const combat = game.combats?.get?.(data.combatId) ?? (game.combat?.id === data.combatId ? game.combat : null);
      const combatant = combat?.combatants?.get?.(data.combatantId);
      if (!combat || !combatant) return;
      const requester = game.users?.get?.(data.requesterId);
      if (!requester || !combatant.actor?.testUserPermission?.(requester, "OWNER")) return;
      await mossSpotlightCombatant(combat, data.combatantId);
      return;
    }
    if (data.type === "combatDone") {
      if (!game.user?.isGM || game.user.id !== data.gmId) return;
      const combat = game.combats?.get?.(data.combatId) ?? (game.combat?.id === data.combatId ? game.combat : null);
      const combatant = combat?.combatants?.get?.(data.combatantId);
      if (!combat || !combatant) return;
      const requester = game.users?.get?.(data.requesterId);
      if (!requester || !combatant.actor?.testUserPermission?.(requester, "OWNER")) return;
      await mossMarkCombatantActed(combat, data.combatantId);
      return;
    }
    if (data.type === "updateNpcDefenseMessage") {
      if (!game.user?.isGM || game.user.id !== data.gmId) return;
      const requester = game.users?.get?.(data.requesterId);
      const targetDoc = data.targetTokenUuid ? await fromUuid(data.targetTokenUuid) : null;
      const targetActor = targetDoc?.actor ?? null;
      if (!requester || !targetActor?.testUserPermission?.(requester, "OWNER")) return;
      const message = game.messages?.get?.(data.messageId);
      if (!message) return;
      let flavor = String(message.flavor ?? "");
      flavor = flavor.replace(/<div class="moss-npc-defense"[\s\S]*?<\/div>/, String(data.resolvedHtml ?? ""));
      await message.update({flavor});
      return;
    }
    if (data.type === "floatingStrikeDamage") {
      if (data.sourceUserId === game.user?.id) return;
      await mossShowFloatingDamage(data.tokenUuid, data.amount);
    }
  });
  try {
    await ensurePrototypeTokenDefaults();
    await ensureToHitDefaults();
    await ensureV024CoreMigration();
    await ensureV026HunterStats();
    await ensureV027Catalog();
    await ensureV028Items();
    await installStarterItems();
  } catch (error) {
    console.error("Moss and Stone | Failed to install starter items", error);
    if (game.user?.isGM) ui.notifications?.error("Moss & Stone could not finish creating the starter item library. Check the console for details.");
  }
});

