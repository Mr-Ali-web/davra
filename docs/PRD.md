# DAVRA — Product Requirements Document (MVP)

## 1. Vision

DAVRA — "Play together. Rise together. Rule your world." A social gaming Mini App inside Telegram where young people play daily knowledge duels, earn XP, build crews and compete for territory on a seasonal world map.

## 2. Problem & target users

- **Problem:** Daily quiz games are solo and short-lived; youth groups have no light, team-based competition that fits inside a messenger.
- **Primary users:** Telegram users aged 14–25 in Uzbekistan who enjoy quizzes, challenges and team competition.
- **Secondary users:** Crew leaders who recruit friends and want to see their team climb a leaderboard.

## 3. MVP scope (shipped)

| Engine | Feature | Status |
| --- | --- | --- |
| Identity | Telegram login, profile, unique name + emoji avatar, XP levels, stats, 8 achievements | Done |
| Social | Crews (create/join via invite code, max members), crew daily score (top 5 members) | Done |
| Game | Brain Battle — 5 questions/day, 15 s per question, speed bonus, anti-cheat flags | Done |
| Game | Social Battle — daily poll, minimum participants, weekly settlement | Done |
| Social War | **Duels** — challenge any player to today's Brain Battle; both play, higher XP wins; accept/decline; history; +3 XP played, +8 XP win via XP ledger | Done |
| World | **Seasons** — calendar-month season, crew standings, rank change vs previous season, 6-region world map screen | Done |
| Economy | XP from battles + `xp_ledger` bonus entries (idempotent unique keys) | Done |
| Admin | Reports review, user/crew moderation, content flags | Done |
| Bot | Webhook, `/start`, `/app`, `/help`, menu button, profile texts + avatar | Done |

## 4. Explicitly postponed (not MVP)

- 3D city and territory occupation in real time
- Real-time multiplayer sockets
- Creator marketplace
- Web3 / tokens
- Complex chat, payments and premium plans

## 5. Core rules

- **Brain Battle:** 100 XP per correct answer + up to 45 XP speed bonus; timeouts score 0.
- **Duel:** uses the same daily Brain Battle challenge. Creator challenges an opponent; opponent accepts. When both finish, higher XP wins; equal XP is a draw. Each participant gets +3 XP, winner gets +8 XP (recorded once in `xp_ledger`). Unfinished duels expire after the day; anyone who finished still gets +3 XP.
- **Season:** one calendar month. Crew season XP = sum of crew daily scores (top 5 members per day). Rank change compares current rank with the previous month's final board.
- **Achievements:** first battle, 10 correct, 50 correct, first duel, first duel win, join a crew, 7 active days, reach level 5.

## 6. Success metrics

- D1/D7 retention, daily attempts per user, duel acceptance rate, crew participation, weekly XP growth, share of users in a crew.

## 7. Acceptance criteria (verified by tests)

- Duel creation validates opponent, prevents self-duels and duplicate active pairs, respects a daily invitation limit.
- Only the invited opponent can accept/decline; accepting an expired duel fails.
- Duel completion awards XP exactly once; repeated reads never duplicate ledger rows.
- Public profiles show stats and achievements; search finds users by name/username.
- Season board matches crew daily scores, exposes rank delta against the previous season.
