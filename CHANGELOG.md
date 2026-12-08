# Changelog

## v0.2.8 — Official Moss & Stone v0.24: Items & Equipment (test candidate)

- Reviewed 36 Whisper Stones, 6 Corrupted Whisper Stones, 18 Sammiches and 18 Tinker Tools. Private catalog text follows the supplied PDF, including duration and reference notes. Renamed Arcing, Persuasion, Removal and Firestarter while retaining preset IDs.
- Migrates existing preset item descriptions, archiving old text; preserves item quantities, charges, identification flags and Scholar pending-use state. Active Sammich description migrates without rerolling Mystery Meat.
- A blank Whisper Stone determines its table and row using two dice on first identification/use. Existing hidden, preassigned stones retain their fixed effect. Ordinary party Healing/Protection uses active GM relay when necessary; preserves Stone Touched and Scholar charge handling.
- Pepper Panini: automatic bite action after confirming melee range, enemy rolls 1d6 and loses one Strike unless it rolls 6. No player attack roll.
- Sammich overnight expiry applies to all party rest paths; first-night Ghost Pepper healing restriction applies before expiration. Ice Cream grants temporary Hero Dice, spent before ordinary dice; PBJ records dice spent during its effect for next day. A replacement removes unused Ice Cream dice and Egg bonus, but already earned PBJ returns persist until next day. Habenero risk action limited once per combat round (turn model).
- Ordinary Corrupted Whisper Stone casting: RR-approved intent/dice, per-1 permanent maximum/current Strike loss, additional Flaw count, Hollow Eyes state, no Karma/Hero Dice mitigation. Corrupted Path retains normal damage and Hero Die rerolls; zero Strikes marks Hollow Tongue. RR describes flaws, complications, anchoring, NPC conversion and ownership transfer manually.
- Green's Favored, Lucky and Champion Poison Save Boons follow the prior Miraculous Save interpretation, pending clarification.
- Narrative item effects (e.g. positioning, portals, summoning, Haze, Reflection, Deep Fried Delight, Mushroom Melt) remain description/RR adjudicated; no new automatic turn denial or movement. Public redistribution of exact text requires creator authorization.

## v0.2.7 — Official Moss & Stone v0.24: Inclinations & Predator Abilities (test candidate)

- Pass 3 retest: all Predator Ability descriptions use the supplied v0.24 wording (pages 42–43, whitespace normalized). Kept separate automation status hints. Ride 'em, Cowboy thrown-off Armor Save now uses damage-aware defense, Protection and Hero Dice; an unresolved failed save costs one Strike, using ordinary hit damage as a default because the ability does not specify a separate amount.

- Pass 3 retest fix: Close the Gap and Ride 'em, Cowboy controls remain visible when selected, with explicit availability messages and disabled states. Range and target validation remain on activation.

- Pass 3 retest fix: Stone Touched remains visible with its availability reason and usable stone count. Refresh open sheets on combat start/end and round changes. Resolve Predator Round requires a started encounter, preventing misleading pre-start access flags.

- Aligned all 36 Inclinations and 18 fixed Predator Ability references, plus Unpredictable Critter.
- Replaced Sharp Instincts and Feisty with Salescritter and Call of the Wild. Archive removed choices and leave the player a replacement slot. Removed the automatic Feisty attack; retained Swarm Master Bug-Fu.
- Updated Familiar Scents, Sneak Attack, Hollow Killer, Biter and Even Trade. Added contextual action buttons, group selection, and scene-limited Even Trade bookkeeping for core rolls. Manual actions use explicit trade recording; an ignored Shield Bearer melee Bane does not discharge the debt.
- Green's Favored adds a Boon to the Poison Save, which the v0.24 text describes as a Miraculous Save; Poison still prohibits Hero Dice. Poison Resistance remains subject to Karma restrictions.
- Heightened Senses becomes Stone Touched; once per combat a random charged carried Whisper Stone uses the existing activation/targeting flow without draining it or requiring the Scholar preservation roll. Shared Healing/Protection effects can be relayed to the GM.
- Close the Gap requires Far range; tracks the selected enemy and first attack bonus. Ride 'em, Cowboy tracks a mounted enemy, attack Boon and thrown-off Armor Save; RR adjudicates range, size, movement and grappled effects.
- Unpredictable Critter rolls a fixed ability per encounter. Fixed Crouching Critter's manual crit-confirmation Boon and initial/recovered hits. Resolved named/basic NPC Damaged Equipment 5+ crit and confirmation threshold mismatch.
- Preserved existing Path exceptions and side-based combat. Tactician does not override Scarred or Hollow Tongue prohibitions. Other situational abilities remain reference-driven rather than requiring automated movement/positioning.
- Questions for RR/Skrat: whether Green's Favored applies to Poison as read here; whether a discharged stone qualifies for Stone Touched (currently only usable charged stones); whether Even Trade's debt is discharged by an ignored Bane; interactions of guaranteed crits with Unmovable/no-crit effects; mixed encounters and pending Pass 2 questions. No final rules-compliance signoff yet.

## v0.2.6 — Official Moss & Stone v0.24: Species & Adventurer Paths (test candidate)

- Reviewed all eight Species and twelve Paths. Mouse gains Silver Tongue; Mole gains Art of the Sniff and loses the obsolete claw attack Boon.
- Shield Bearer: melee-range confirmation for Extra Defense retaliation; shield-assisted Miraculous Saves replace the obsolete defensive Hero Die button. Not Today! retains GM-adjudicated protection and reflection.
- Hollow Hunter: renamed without changing saved Path IDs; Miraculous Save 5+; Legendary covers Hollow Eyes and Hollow Tongues; Made for This maintains Predator Ability access on ties and losses.
- Priest: Righteous Fury covers both Hollow stages; Fear No Evil remains Hollow Tongue-specific. Scarred still prohibits Karma.
- Corrupted: no longer deletes or disables Inclination choices.
- Moss Medic: Edible Healing spends three Moss uses, prepares a meal for the next unsupplied rest, and avoids a new shortage. Absorption supports all living Poison stages.
- Harvester: Poison Removal uses the Harvester's own save and cures either way; Questionable Ethics grants two Boons when the selected opposing Predator roller is marked Critter.
- Frog Tosser: one token-specific Pester/Expose attachment, Pester only against its owner, and support for standard named NPC attacks. Existing GM judgment for Sacrifice's prevention remains.
- Barbarian: ordinary and large melee weapons receive the Everything is a Weapon Boon; Hunter Crash Down applies damage to the chosen NPC.
- Updated the two Poison-treatment actions to use GM-authoritative resolution when an ally is not owned by the player.
- Retained the Pass 1 mechanics, Framework assets and themes. Enforced the GM-only Party-action boundary for Oracle controls.
- Pending rules clarification: whether a Moss meal also restores one ordinary Strike, and how Path encounter-wide effects apply in mixed Hollow/non-Hollow or Critter/non-Critter encounters. Test candidate retains current encounter-level behavior for Hollow Path effects, and uses the opposing roller's classification for Questionable Ethics. No automatic ordinary Strike recovery is added for the Moss meal pending clarification.

## v0.2.5 — Official Moss & Stone v0.24: Core Mechanics

Pass 1 of the v0.24 rules-compliance roadmap.

### Rules
- Reworked Poison to use Poison Marks, once-per-day follow-up Poison Saves, scene-start Karma loss, and the three-day death clock.
- Removed the obsolete general Poison Bane.
- Tier 2 and Tier 3 Safe Zones cure Poison.
- Updated Supply shortage results to Starving, Fatigued, No Ammo, Damaged Equipment, Hollow, and Broken Spirits.
- Starving may stack; other duplicate shortage results reroll.
- Damaged Equipment now makes both enemy critical hits and critical confirmations succeed on 5+ when the affected Armor Save was already 6+.
- Tier 3 Safe Zones now provide 8 Supplies before applicable Saddle Bag bonuses.

### Pass 1 test fixes
- Fixed Safe Zone party-wide updates so player-triggered shared actions are resolved authoritatively by the active GM.
- Entering a Tier 2 or Tier 3 Safe Zone now immediately cures Poison when the Party Safe Zone Tier changes.
- Full Safe Zone Rest now reliably restores normal Adventurers to maximum Strikes.
- Moved Predator Round and GM Scene Tools from the player-facing Party sheet into the GM-only Oracle.
- Party sheet now focuses on shared Supplies, rest, Safe Zone controls, travel penalties, and notes.

### Foundry
- Added v0.24 Poison day/death state and updated character status text.
- Start New Scene now applies Poison Karma loss to Adventurers on the current scene.
- Oracle shows Poison Marks/Day and includes a GM-only Start New Scene control.
- Added one-time migration from v0.2.4 legacy Poison/Supply fields.
- Preserved Foundry V14.369 compatibility and existing GMBen Framework behavior.

### Migration mappings
- Hunger → Starving
- Faithless → Broken Spirits
- legacy Broken Spirits → Hollow
- legacy Terminal Poison → active Day 3 Poison state for rules-compliant resolution
