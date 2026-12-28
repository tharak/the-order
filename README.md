# The Order

A top-down action game for the browser, for one to four players. You are a warden with a katana made of light
and the magic to push, pull and throw. The bell on
your back commands the Cast, an army of fired clay. Take a drowned valley back from the Hush with them,
bell by bell. Then a ninth bell rings that nobody in the valley rang, and the army turns on you. Your ship is
at the far end of the map, behind every post you manned on the way.

## How a run goes

1. **The conquest.** Three tasks: hold the harbour square until its bell wakes, break the nests around the
   kilns, and silence the Cantor in the chapel yard. The first two can be done in either order. Each bell you
   ring becomes the place you are carried to when you fall. When both are rung, pickets take up posts on the roads.
   **You decide who stays behind.** Two soldiers stay at a bell by themselves. Beside a rung bell the flag button
   posts one more where you point, up to eight, and the same place again calls them back. The Hush come back for
   their bells, each time with more, and take one that nobody defends. Then it has to be rung again.
2. **The ninth bell.** A few seconds of quiet. Then all of them turn.
3. **The escape.** Every soldier you shatter pays seals, but they only count if you get out. A squad of
   hunters arrives every 13 seconds, each bigger than the last. Your own posts answer the ninth bell: every
   two soldiers you left at the bells make each squad one bigger, and pay seals of their own. The caches you opened hold 10 seals each now.
   At the ship, stay on deck until it has cast off. Whoever is not aboard is left behind.

Friends can lift each other up. Alone, your bell saves you once.

## Controls

| | Keyboard and mouse | Touch | Gamepad |
|---|---|---|---|
| Walk | WASD | left thumb | left stick |
| Aim and cut | mouse, left button | right thumb, pushed out to cut | right stick, RT |
| Pull enemies to you | Q | hand with arrows towards it | LT |
| Push enemies away | E | hand with arrows away from it | LB |
| Throw the katana | R or right button | katana with arrows around it | RB |
| Dash through enemies and bolts | Space | runner | A |
| Ring your bell: throws everyone back | F | bell | X |
| Send the army where you aim, call it back; beside a rung bell, post a soldier | C or middle button | flag | Y |

A button on a touch screen goes for the closest enemy unless your right thumb is aiming.

You fight with a katana made of light, in a colour you pick in the menu or while paused. It never runs out. It
cuts everyone in front of you, every third swing in a row goes all the way round, and it cuts bolts out of the air.
Thrown, it spins forward, turns and comes back to your hand, and hits everyone it meets both ways; until you have
caught it you cannot cut. A shield stops it from the front.

Whoever you push or pull drops to the ground, and has to stand up again before attacking. Meanwhile a shield is
of no use to them. Pushed into a wall, they are hurt. The biggest ones only stagger. A dash cuts everyone you go
through. Push, pull, throw and dash need a moment before you can do them again; their buttons fill up meanwhile.

## Play with friends

One player presses **Host a game**, which copies an invite link. The game runs in the host's browser and the
others connect straight to it, so there is no server to pay for, and the host keeps the tab open. Some mobile
and office networks block direct connections. Players' browsers learn each other's IP addresses.
[PeerJS](https://peerjs.com)'s free public server introduces the browsers to each other; no game data goes
through it.

## Run it yourself

```
npm install
npm start          # http://localhost:3000, or set PORT; games then run on this server
npm test
npm run site       # the plain website, in site/
```

`.github/workflows/website.yml` publishes the website to GitHub Pages on each push to the default branch.
Set Settings > Pages > Source to "GitHub Actions" once.

## How it is put together

```
public/shared/   the game itself, used by the host, the server and every browser
  config.js        every tunable number
  map.js           the valley, drawn in letters: edit it like text
  nav.js, body.js  finding the way, and how a warden moves
  game.js          the rules: both armies, the tasks, the turn, the escape
  script.js        what Captain Umber says
  room.js          players, commands and snapshots
  autopilot.js     plays behind the menu, and whole runs in the tests
public/src/      drawing, sound, controls, HUD, prediction, connections
server/index.js  static files and WebSocket games
test/            rules, server and lag tests
```

All models, sounds and music are made in code; there are no asset files.
