# Moss & Stone v0.1.0 — visual modernization
Source: original Moss & Stone v1.9.1 (Git commit a66d2c82e374fe074ecf1813c47b290bb6907f85). Framework tooling v0.8.0 / theme runtime v0.7.0. Independent ID moss-and-stone-framework. Install alongside original; create new world, do not switch existing worlds. Original data schema and mechanics preserved; only ID/version constants changed in legacy JS. Seven client themes, default Woodland. Legacy sheets and roll dialogs retained. Frog block moved outside attack dropdown, resources moved above combat. No automatic migration or release URL. Live testing pending.

## v0.2.0 — dynamic theme pilot
Theme-engine prototype for proposed framework v0.8.1–0.8.3; master framework is unchanged. Configure Settings → System Settings → Set Campaign Theme (GM only) / Customize My Theme (all users). Personal theme follows world by default. User-scoped personal settings include high contrast, 1–3px borders, 14–20px text, and outcome color choice. Personal preview updates open themed sheets and chat cards without rerender; cancel discards draft. GM previews sample before saving to world. Prior browser-local v0.1.0 preset is not imported; select a new personal preference if desired. The new setting registration uses the v14 documented world/user scopes. Some legacy dialogs, fixed-width controls and native Foundry UI are outside the full theme layer and need live testing; text scaling may expose layouts needing adjustment. The old rules JS differs only by version constant. Original ID and original v1.9.1 remain untouched.

Automated tests: `node tests/theme-engine.test.mjs` (34,602 palettes, all 360 hues, 8 saturation samples, both modes, both contrast modes, three outcome palettes, plus presets), `node tests/theme-settings.test.mjs` (mock Foundry settings and inheritance). No live Foundry validation yet.

## v0.2.1 — settings visibility hotfix
Register a visible user-scoped Live theme preview toggle to anchor the system settings category. Use native String setting types for serialized palettes instead of constructing a field. Actual cause of missing category not confirmed without live console evidence.

## v0.2.2 — color designer controls
Native draggable rainbow and saturation tracks, live hue swatch, light/dark buttons, preview tabs. Existing settings and theme engine unchanged. World designer previews locally in its sample until save; personal live preview respects the existing toggle.

## v0.2.4 — resource card click isolation
Replace interactive label wrappers around Karma, Hero Dice and Poison Marks with neutral div panels, preserving styling and action bindings. Add explicit accessible names to numeric inputs and increment/decrement buttons. No rules changes.
