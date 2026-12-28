// Every tunable number of the game lives here. The host and the other players'
// browsers all import this file, so a change applies to all of them at once.

// The website build puts a fingerprint of the game's files here. Two browsers can only
// share a run when both have the same version.
export const VERSION = 'dev';

export const TICK_RATE = 30;
export const DT = 1 / TICK_RATE;
export const SNAPSHOT_EVERY = 2; // ticks between two snapshots (15 per second)
export const MAX_PLAYERS = 4;
export const SIGHT = 36; // how far from a warden others are sent to them
export const MAX_REWIND = 12; // the most connection delay, in ticks, that a warden is compensated for

// --- a warden (the players)
export const RADIUS = 0.45;
export const SPEED = 6.1;
export const SPEED_CUTTING = 5.9;
export const SPEED_DOWN = 0.9;
export const ACCEL = 60;
export const DASH_SPEED = 17;
export const DASH_TIME = 0.24; // nothing can hurt you meanwhile
export const DASH_PAUSE = 1.1;
export const HP = 100;
export const MEND_TO = 45; // health comes back by itself up to here
export const MEND_AFTER = 5; // seconds without a scratch
export const MEND_RATE = 7;
export const BLEED_TIME = 25; // seconds a friend has to reach you
export const REVIVE_TIME = 2.6;
export const REVIVE_REACH = 2.2;
export const CARRY_TIME = 4; // the Cast carry you back to the last bell, while they are still yours

// --- the katana, made of light. speed in m/s, angles in radians each way, damage in health points
export const TINT = 0x35c8ff; // its colour, until its owner picks another
export const CUT = { every: 0.36, dmg: 38, range: 2.7, arc: 1.2 };
export const CUT_TIME = 0.26; // how long one sweeps, and stops bolts
export const COMBO_TIME = 0.8; // cuts closer together than this belong together, and every third goes all the way round
export const SPIN_DMG = 1.5; // times the damage of a plain cut
export const SHIELDED = 0.25; // what is left of a cut that a shield stops
// flies out, turns and comes back, and hits both ways
export const THROW = { range: 11, speed: 25, r: 0.85, dmg: 42, pause: 1.6 }; // pause: from catching it to the next throw
export const DASH_DMG = 32; // to everyone a warden dashes through
export const DASH_REACH = 0.75;

// --- magic. arc in radians each way, pause in seconds until it can be done again
export const PUSH = { range: 9, arc: 0.8, far: 8, dmg: 10, pause: 6 };
export const PULL = { range: 14, arc: 0.55, near: 2.3, dmg: 0, pause: 6 };
export const FLING_SPEED = 24;
export const SLAM_DMG = 26; // for being flung into a wall
export const FALLEN_TIME = 1.5; // on the ground, and then
export const GETUP_TIME = 0.7; // getting up again

// --- what lies on the ground
export const FLASK = 0, CACHE = 1, RELIC = 2;
export const FLASK_CHANCE = 0.1; // that the dead leave one

// --- the bell on a warden's back
export const TOLL_RADIUS = 8.5;
export const TOLL_PER_SECOND = 2.2; // full at 100
export const TOLL_PER_KILL = 5;
export const TOLL_STUN = 2.4;
export const RALLY_RADIUS = 16;
export const RALLY_TIME = 7; // the Cast fire faster, as long as they still listen

// --- everyone else
export const WADER = 1, SKITTER = 2, SPITTER = 3, CANTOR = 4, NEST = 5;
export const RIFLE = 10, BULWARK = 11, PITCHER = 12, UMBER = 13;
export const isCast = (kind) => kind >= 10;
export const KINDS = {
  [WADER]: { hp: 36, speed: 2.7, r: 0.5, dmg: 9, reach: 1.25, windup: 0.45, every: 1.1, see: 19 },
  [SKITTER]: { hp: 18, speed: 5.3, r: 0.42, dmg: 7, reach: 1.1, windup: 0.25, every: 0.9, see: 19 },
  [SPITTER]: { hp: 46, speed: 2.1, r: 0.6, dmg: 15, reach: 13, windup: 0.6, every: 3.2, see: 21 },
  [CANTOR]: { hp: 2300, speed: 2.1, r: 1.7, dmg: 26, reach: 3.6, windup: 0.8, every: 2.4, see: 60 },
  [NEST]: { hp: 330, speed: 0, r: 1.5, dmg: 0, reach: 0, windup: 0, every: 3.2, see: 24 },
  [RIFLE]: { hp: 62, speed: 4.3, r: 0.48, dmg: 8, reach: 13, windup: 0.55, every: 2.3, see: 18, seals: 1 },
  [BULWARK]: { hp: 125, speed: 3.7, r: 0.62, dmg: 17, reach: 1.7, windup: 0.5, every: 1.5, see: 18, seals: 3 },
  [PITCHER]: { hp: 52, speed: 3.7, r: 0.48, dmg: 22, reach: 14, windup: 0.6, every: 3.6, see: 19, seals: 2 },
  [UMBER]: { hp: 1300, speed: 3.6, r: 0.8, dmg: 20, reach: 12, windup: 0.6, every: 1.9, see: 60, seals: 25 },
};
export const EXTRA_HP = 0.45; // more health for the big ones for each warden after the first
export const BOLT_SPEED = 13; // of the Cast's lances: slow enough to step out of the way

// what a unit is doing (sent in snapshots)
export const S_STAND = 0, S_WALK = 1, S_WINDUP = 2, S_STRIKE = 3, S_STUN = 4, S_RISE = 5, S_ASLEEP = 6, S_KNEEL = 7,
  S_FLUNG = 8, S_FALLEN = 9, S_GETUP = 10; // by a warden's magic

// --- stage one: the conquest
export const ARMY = 11; // and one more for each warden
export const HOLD_RADIUS = 8;
export const HOLD_TIME = 42;
// The posts at the harbour and kiln bells. The wardens choose who stays: a weak post can lose its bell
// to the Hush, and a strong one is in the way once the Cast have turned.
export const POST_START = 2; // stay by themselves
export const POST_MOST = 8;
export const POST_REACH = 13; // how far from its bell a soldier can be posted
export const RAID_FIRST = 14; // seconds from ringing a bell until the Hush come for it, and then
export const RAID_EVERY = 26;
export const RAID_SIZE = 7;
export const RAID_GROWS = 2; // more each time
export const FALL_TIME = 10; // how long they need at a bell that nobody defends
export const RING_REACH = 3.4;
export const RING_TIME = 1.5;
export const TRIUMPH_TIME = 9;
export const ORDER_TIME = 5.5;

// --- stage two: the escape
export const TOLL_EVERY = 13; // seconds between tolls, each of which sends another squad
export const ANSWER = 0.5; // hunters more in each squad for every soldier posted at a bell when the Cast turned
export const CASTOFF_TIME = 20;
export const SHIP_REACH = 7;
export const MAX_HUNTERS = 30; // and 8 more for each warden after the first
export const RELIQUARY = 10; // seals in one

// --- stages
export const LANDING = 0, CONQUEST = 1, TRIUMPH = 2, ORDER = 3, ESCAPE = 4, OVER = 5;

// --- what a warden's body can do
export const UP = 0, DOWN = 1, GONE = 2;

// --- hosting from a browser
// Where the host's and a friend's browser find each other before they connect
// directly. {} is PeerJS's free public server; see peerjs.com for running your own.
export const MEETING_POINT = {};
