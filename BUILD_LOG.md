# Build log — Cairnlight

Original ASCII roguelike for make.fun "When the Mountain Calls".
Seeded nine-region pass, one quest per seed (relic / curse / beast), a true
clue, gear that gates danger, telegraphed ordinary encounters with live
priced options (strike / shove / pin / gear / brace / move), a changed pass
on the return (flood, rockfall, wolves, ice), and death ending the run.

Source split by job: game/src/rng.js (seeded randomness), world.js (nine
regions, quest, clue, gear, return changes), combat.js (intents and priced
options), render.js (ASCII map and panels), main.js (turn loop and input).
No external assets or libraries; original ASCII art and code.

Verified: 200 seeds generate nine regions with a walking route through each
and a return route after the pass changes; screenshots are real Firefox
renders of ?shot=fight|start|return|end at seed cairn-7.
