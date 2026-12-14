# Ember Banner — Turn-Based Tactics

[![make.fun · best-turn-based-tactics-game-20261213-1600](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600?utm_source=github&utm_medium=readme&utm_campaign=best-turn-based-tactics-game-20261213-1600)
[![rank](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600/Kh43t/best-turn-based-tactics-game-20261213-1600/rank.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-turn-based-tactics-game-20261213-1600)
[![reward](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600/Kh43t/best-turn-based-tactics-game-20261213-1600/reward.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600?utm_source=github&utm_medium=readme&utm_campaign=best-turn-based-tactics-game-20261213-1600)

Six sky-guards defend a floating island against a host of cinder golems led by
the **Magma Titan**. A complete, self-contained turn-based tactics battle in a
single canvas: no libraries, no assets, no network — every sprite, tree,
mountain and sound is generated in code.

![Title](screenshots/1-title.jpg)
![Battle](screenshots/2-battle.jpg)
![Combat forecast](screenshots/3-forecast.jpg)
![Victory](screenshots/4-victory.jpg)

## How to play

1. Click a sky-guard with a ▼ marker. **Blue tiles** are its move range
   (terrain costs movement); the **red fringe** is where it can strike.
2. Click a blue tile to move — the white path previews the route.
3. **Attack**, use a signature **ability**, **heal**, or **wait**.
4. Clicking a foe opens the **combat forecast**: damage, hit %, crit %,
   HP after, and the counterattack — before you commit.
5. **End Turn** hands over to the enemy AI. Defeat the Magma Titan to win;
   lose every guard and the banner falls.

Keyboard: WASD / arrows move the cursor, Enter confirms, Esc cancels,
F attack, H heal, Q ability, E end turn, R restart after the battle.
Right-click steps back one menu level. A Hard mode toggle lives on the title.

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
bastion/village heal); the river is impassable except at two plank bridges
that become natural chokepoints. Movement uses Dijkstra over terrain costs,
so forests and crags genuinely slow a charge.

The cinder host — golems, ash imps, a basalt brute, an ember hexer and the
Titan — scores every reachable tile each turn: expected damage, kill
opportunities, wounded targets, counterattack risk and defensive ground.
Imps kite at range, golems press the line, the Titan hunts your weakest
guard, and reinforcements scale the east ridge on turn 4.

## Run it

```sh
node serve.ts          # then open http://localhost:8080
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts   # build the dossier
```

`game/` is plain static files (`index.html` + `src/game.js`) and runs offline
in any desktop browser. Sound is synthesized with WebAudio; the `?shot=`
query stages the four screenshot scenes (`title`, `battle`, `forecast`,
`victory`) and `?seed=` fixes the dice.

MIT licensed.
