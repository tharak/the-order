# The Order

A top-down twin-stick shooter for the browser, for one to four players. You are a warden: the bell on
your back commands the Cast, an army of fired clay. Take a drowned valley back from the Hush with them,
bell by bell. Then a ninth bell rings that nobody in the valley rang, and the army turns on you. Your ship is
at the far end of the map, behind every post you garrisoned on the way.

## How a run goes

1. **The conquest.** Three tasks: hold the harbour square until its bell wakes, break the nests around the
   kilns, and silence the Cantor in the chapel yard. The first two can be done in either order. Each bell you
   ring gets a garrison and becomes the place you are carried to when you fall. When both are rung, pickets
   take up posts on the roads.
2. **The ninth bell.** A few seconds of quiet. Then all of them turn.
3. **The escape.** Every soldier you shatter pays seals, but they only count if you get out. A squad of
   hunters arrives every 20 seconds, each bigger than the last. The caches you opened hold 10 seals each now.
   At the ship, stay on deck until it has cast off. Whoever is not aboard is left behind.

Friends can lift each other up. Alone, your bell saves you once.

## Controls

| | Keyboard and mouse | Touch | Gamepad |
|---|---|---|---|
| Walk | WASD | left thumb | left stick |
| Aim and fire | mouse, left button | right thumb, pushed out to fire | right stick |
| Dash, through bolts too | Space | Dash | A |
| Ring your bell: throws everyone back | F or right button | Bell | X |
| Send the army where you aim, call it back | Q | Send | Y |
| Weapon | 1 2 3 for guns, 4 or V for the saber; wheel or R for the next | its icon | B |

Every weapon needs ammo; the number on its icon is what is left. The dead leave boxes, mostly for what you are
short of, and every bell you ring and every cache fills you up. The saber is a katana made of light, in a colour you
pick in the menu or while paused. It cuts everyone in front of you, every third swing in a row goes all the way
round, it goes through shields and burns bolts out of the air, and kills with it fill your bell twice as fast. Its
light comes back by itself up to a few swings, so you are never left with nothing.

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
