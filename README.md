# Moss & Stone — Framework Edition

**v0.2.8 · Official v0.24 Items & Equipment test candidate**

A community Foundry VTT implementation of Moss & Stone, built on the EZD6 rules engine. Framework Edition carries forward the original game mechanics and adds a customizable presentation layer. It has its own system ID, `moss-and-stone-framework`, and can be installed alongside the [original Foundry system](https://github.com/GMBen4/moss-and-stone-foundry).

## Features

- Adventurer, enemy, party, and item sheets, plus an Oracle tool.
- Path and species automation, Predator Rolls, Supplies and Safe Zones, Poison, Whisper Stones, Sammiches, and Tinker Tools.
- Combat and resource tracking, with optional Dice So Nice integration.
- Seven preset themes and a custom theme designer for supported sheets and chat cards.

## Installation (private test branch)

This is a test candidate, not a published Foundry release. While signed into GitHub, download the [v0.2.8 test branch archive](https://github.com/GMBen4/moss-and-stone-framework/archive/refs/heads/v0.2.8-items-equipment.zip). Stop Foundry, back up the test world's data, extract the archive and rename its top-level directory to `moss-and-stone-framework`. Install that directory under Foundry's `Data/systems/`, replacing the prior test system directory. Confirm that `Data/systems/moss-and-stone-framework/system.json` exists and restart Foundry. Use the existing Framework Edition test world or create a fresh one. This branch does not migrate original-edition worlds with a different system ID.

The Pass 1 and Pass 2 migrations remain intact. Retired Inclinations are archived on Actors and their slots made available for reselection; Heightened Senses migrates to Stone Touched. The Hollow Killer display name changes without changing its internal selection key. Existing Hollow Hunter actors retain their stable internal Path key; the former default Miraculous Save of 6 is migrated to 5 once, while other values are preserved. A manually customized 6 cannot be distinguished from the old default.

## Themes and accessibility

Open **Configure Settings → System Settings** in a Framework Edition world.

| Control | How it works |
| --- | --- |
| **Campaign Default Theme → Set Campaign Theme** | The GM selects a preset or custom theme. The designer sample previews changes locally. **Save** applies the default to players who inherit it. **Reset Woodland** restores the default palette in the designer. |
| **My Theme & Accessibility → Customize My Theme** | Players and GMs can follow the campaign theme or choose a personal preset or custom palette. **Live theme preview** lets players see drafts on supported open sheets and chat cards. **Save** keeps the preference and **Cancel** discards the draft. |
| **Custom theme** | Use the hue slider and color intensity slider to adjust the palette. Pick light or dark appearance and check the swatch, sample character sheet, and outcome indicators. |
| **Accessibility** | High contrast, 1–3 px borders, 14–20 px text, and green/red, blue/orange, or monochrome outcome colors are personal settings. They apply even when the player inherits the campaign theme. |

Some legacy dialogs and native Foundry controls have limited theme coverage.

## Compatibility and verification

- Foundry VTT generation 14 is required. The supplied manifest lists V14.369 as its verified build.
- The bundled Node tests cover palette contrast, settings registration, world inheritance, and personal overrides. Run them with `node --test tests/*.test.mjs`.
- This is a showcase-ready pre-release. Live installation and gameplay on V14.369 still require validation.

## Credits and permissions

The Foundry implementation is credited to Community Foundry Build. The [original Moss & Stone Foundry implementation](https://github.com/GMBen4/moss-and-stone-foundry) is maintained by GMBen4. The underlying [EZD6 rules engine](https://www.ezd6.com/) was created by Scotty “DM Scotty” McFarland.

Moss & Stone game text and the bundled sheet-frame artwork remain subject to their respective rightsholders' terms. The archive supplies no redistribution license for those materials. The release is held privately pending documented permission and confirmation of the Moss & Stone creator and artwork credits.
