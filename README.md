# Ember Banner — A Three-Chapter Tactics Campaign

[![make.fun · best-turn-based-tactics-game-20261213-1600](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600?utm_source=github&utm_medium=readme&utm_campaign=best-turn-based-tactics-game-20261213-1600)
[![rank](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600/Kh43t/best-turn-based-tactics-game-20261213-1600/rank.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-turn-based-tactics-game-20261213-1600)
[![reward](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600/Kh43t/best-turn-based-tactics-game-20261213-1600/reward.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600?utm_source=github&utm_medium=readme&utm_campaign=best-turn-based-tactics-game-20261213-1600)

Six sky-guards defend a floating island across a **three-chapter campaign**:
hold **Ember Village** against cinder raiders, force **The Cinder Ford**
across a wide river, then face the **Magma Titan** in the **Heart of the
Bastion**. Three maps, three objectives, one party — levels and XP carry
between chapters. A complete, self-contained turn-based tactics game in a
single canvas: no libraries, no assets, no network — every sprite, tree,
mountain and sound is generated in code.

![Title](screenshots/1-title.jpg)
![Chapter 2 battle with the danger zone lit](screenshots/2-battle.jpg)
![Flanking combat forecast against the Magma Titan](screenshots/3-forecast.jpg)
![Campaign victory](screenshots/4-victory.jpg)

## The campaign

| Chapter | Map | Objective |
| --- | --- | --- |
| 1 · Ember Village | village, pinewood, a river with two plank bridges | defeat all raiders — **or survive 6 turns** |
| 2 · The Cinder Ford | a wide river, two narrow bridges, far-bank bastion | rout the host — **or seize the bastion** |
| 3 · Heart of the Bastion | crag ring and old bastion stone | **defeat the MAGMA TITAN** |

Each chapter opens with an intro card (story, objective, party roster).
Between chapters the guards mend **half their max HP** and the fallen rise
again at **30% HP**; levels and XP always carry over. Defeat retries only
the current chapter, party restored to how it entered. Clearing chapter 3
shows the full campaign tally: turns, KOs, losses, damage, healing.

## How to play

1. Click a sky-guard with a ▼ marker. **Blue tiles** are its move range
   (terrain costs movement); the **red fringe** is where it can strike.
2. Click a blue tile to move — the white path previews the route. Changed
   your mind? **Undo the move** (U, Esc, right-click, or the panel button)
   any time before the unit acts.
3. **Attack**, use a signature **ability**, **heal**, or **wait**.
4. ⚑ **Flanking:** an ally standing directly across the foe pins it between
   two guards for **+15 HIT and +2 DMG** — shown in the forecast and marked
   with gold rings on the board. Enemies flank you back.
5. Clicking a foe opens the **combat forecast**: damage, hit %, crit %,
   HP after, flanking, and the counterattack — before you commit.
6. 🔴 **Danger zone** (G, Tab, or the button) paints every tile any enemy
   could strike next turn, so you can plan where *not* to stand.
7. **End Turn** hands over to the enemy AI. The initiative strip tracks
   speed order and who has acted (✓).

Keyboard: WASD / arrows move the cursor, Enter confirms, Esc steps back,
F attack, H heal, Q ability, **G danger zone**, **U undo move**, E end turn,
R retry/new campaign on the end screens. Right-click steps back one level
(forecast → targeting → undo move → deselect). Hard mode toggle on the title
applies to every chapter.

## The six guards

| Class | Role | Signature ability |
| --- | --- | --- |
| Knight | armoured front line | **Bulwark** — +5 DEF and mend 6 HP |
| Cavalry | fast winged charger, MOV 7 | **Sky Charge** — +5 damage after moving 3+ |
| Archer | range 2–3, high crit | **Piercing Volley** — range 2–4, ignores terrain DEF |
| Mage | fragile artillery | **Ember Nova** — splashes neighbouring foes |
| Healer | keeps the line alive | **Radiant Mend** — restore 14 HP within 3 tiles |
| Spearman | anti-golem brace | **Skewer Line** — hits the foe behind the target too |

Abilities run on cooldowns, kills earn XP, and level-ups raise HP/ATK/DEF.

## Terrain & the enemy

Forest, hills, crags, village and bastion grant DEF and evasion (and the
bastion/village heal); rivers are impassable except at plank bridges that
become natural chokepoints — chapter 2's river is two tiles wide, so both
bridges are kill-zones the danger overlay makes painfully clear. Movement
uses Dijkstra over terrain costs, so forests and crags genuinely slow a charge.

The cinder host — golems, ash imps, a basalt brute, an ember hexer and the
Titan — scores every reachable tile each turn: expected damage, kill
opportunities, wounded targets, **flanking pins**, counterattack risk and
defensive ground. Imps kite at range, golems press the line, the Titan hunts
your weakest guard, and every chapter springs one reinforcement wave
mid-battle to keep the pressure on.

## Run it

```sh
node serve.ts          # then open http://localhost:8080
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts   # build the dossier
```

`game/` is plain static files (`index.html` + `src/game.js`) and runs offline
in any desktop browser. Sound is synthesized with WebAudio; the `?shot=`
query stages the screenshot scenes (`title`, `battle` — chapter 2 with the
danger zone lit, `forecast` — a flanking strike on the Titan, `victory`,
plus `intro`, `clear` and `defeat`) and `?seed=` fixes the dice.

MIT licensed.
