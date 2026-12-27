# DAVRA — Design System

## Visual language

Dark "arena at night" UI: deep navy ink surfaces, neon lime as the primary action colour, violet, coral, sky, mint and amber as semantic accents. Display font: Unbounded Variable; body: Inter Variable. Rounded 2xl/3xl surfaces, soft glow accents, glass-blur tab bar.

## Tokens (`frontend/src/styles.css`)

- Surfaces: `ink-950 #05070d`, `ink-900 #0a0c14`, `ink-850 #0f1220`, `ink-800 #141829`, `ink-700 #1c2238`
- Text: `cream #f5f7ff`, `mute #8e96b3`
- Accents: `lime #c8ff3d` (primary), `violet #7c5cff`, `coral #ff7a59`, `sky #4cc9ff`, `mint #3be58c`, `rose #ff5c6c`, `amber #ffc24b`
- Motion: `pop`, `rise`, `fade`, `shake`, `glow`

## Components (`frontend/src/components/`)

- `ui.tsx`: `Button` (primary/soft/violet/ghost), `Card`, `Chip` (neutral/lime/violet/coral/mint/rose/amber/sky), `Avatar`, `ProgressBar`, `Spinner`, `Sheet`, `ErrorBox`, `ToastHost`
- `Icons.tsx`: stroke icon set (home, swords, globe, trophy, target, crown, medal, trending-up, users, etc.)
- `Achievements.tsx`: `AchievementGrid` and icon mapper for the 8 achievements
- `TabBar.tsx`: 5 tabs — Asosiy, Arena, Crew, Reyting, Profil

## Screens (`frontend/src/screens/`)

- **Home** — hero greeting, level progress, crew card, Arena + Dunyo xaritasi quick cards, today's games.
- **Arena (Social War)** — duel stats, today's duel card, incoming challenges (accept/decline), active duels, opponent search, sent invitations, duel history with W/L/D badges and XP bonuses.
- **World (Dunyo xaritasi)** — season header + progress, 6 territory tiles (NA/SA/EU/AF/AS/OC) held by top crews, season standings with rank delta arrows.
- **Crew** — crew overview, invite code, members, daily score.
- **Leaderboard** — weekly crew podium + list, link to world map, week navigation.
- **Profile** — avatar/name editing, level progress, stats grid, achievements, battle history, settings.
- **UserProfile** — public profile of another player (stats, achievements, crew).
- **BrainBattle / Result / Admin / Onboarding** — game, result, moderation, first-run screens.

## UX rules

- One primary action per card; destructive/secondary actions use `soft` buttons.
- Every async action shows loading state; errors surface via `ErrorBox` or toast.
- Uzbek copy throughout; dates in `Asia/Tashkent`.
- Touch targets ≥ 40px, phone-first layout (max width 480px content column).
