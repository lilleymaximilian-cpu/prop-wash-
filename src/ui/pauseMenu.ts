import { RACE, RACE_LEVELS, SKILLS } from '../race/config';
import { bloom } from '../world/bloom';
import { HEIST, type HeistDifficulty } from '../heist/config';
import { PAD_SYMBOLS, padKey, padKindChanged } from '../input/padStyle';
import { SKY_MOODS } from '../world/sky';
import { BINDABLE, bind, boundKey, keyLabel, resetBinds } from '../input/keyBinds';
import { music } from '../audio/music';
import { TRACKS } from '../audio/tracks';
import { config } from '../config';
import { BOMB_IDS, MODEL_IDS, bombId, isExactPaint, massAndThrust, modelId } from '../loadout';
import { carId, HANGAR_IDS } from '../physics/car';
import { hoverThrottle } from '../physics/drone';
import { stickToRate, type AxisRates } from '../physics/rates';
import {
  GRAPHICS_QUALITIES,
  GORE_LEVELS,
  loadBestRaceLap,
  resetPhysics,
  resetRates,
  saveSettings,
  settings,
  THROTTLE_SOURCE_LABELS,
  THROTTLE_SOURCES,
  type CameraSettings,
  type GoreLevel,
  type PhysicsSettings,
} from '../settings';
import { CODE_LETTERS } from '../net/room';
import type { MenuItem, MenuPage } from './menu';
import { formatLap } from './osd';
import { heistWays } from './briefing';
import { DUEL } from '../modes/rifleConfig';
import { SNIPER_FIRST_TO } from '../modes/sniperBattle';
import { AMMO, BARRELS, FINISHES, TORCHES, GRIPS, LASERS, MAGS, RETICLES, STOCKS, MUZZLES, OPTICS, WEAPONS, magLabel, magRounds, myLoadout, selectGun, type Loadout, type MagId, type WeaponId } from '../strike/loadout';

export interface PauseMenuHooks {
  resume: () => void;
  /** From the title menu: into the game. */
  play: () => void;
  /** Back to the title menu. */
  mainMenu: () => void;
  openControllerTest: () => void;
  /** Names of the map's spawn points, in order. */
  spawnNames: readonly string[];
  /** Kill-screen names of the special targets, in file order (for the Target dossier). */
  targetNames: () => string[];
  /** Called after the spawn point changes: move the drone there. */
  respawn: () => void;
  setVolume: (v: number) => void;
  setMotorVolume: (v: number) => void;
  setVoiceVolume: (v: number) => void;
  setHitVolume: (v: number) => void;
  /** Called after any Hangar change: rebuild the drone. */
  loadoutChanged: () => void;
  /** Called after the Graphics quality changes: apply it. */
  graphicsChanged: () => void;
  /** The flight tutorial (see ui/tutorial.ts). */
  tutorial: {
    active: () => boolean;
    start: () => void;
    skip: () => void;
    end: () => void;
  };
  /** Co-op rooms (see net/coop.ts). */
  multiplayer: {
    status: () => string;
    inRoom: () => boolean;
    /** e.g. 'Room GDMF · 3 players', or '' on your own. */
    room: () => string;
    host: () => void;
    join: (code: string) => void;
    leave: () => void;
  };
  /** Race for Slips (see modes/raceForSlips.ts). */
  race: {
    active: () => boolean;
    /** One line: what's going on. */
    status: () => string;
    /** Can this player start a round? (Not a guest in a room: the host starts.) */
    canStart: () => boolean;
    start: () => void;
    end: () => void;
  };
  /** Sniper Battle 1v1 (see modes/sniperBattle.ts). */
  sniper: {
    active: () => boolean;
    status: () => string;
    canStart: () => boolean;
    start: () => void;
    end: () => void;
  };
  /** Warehouse rifle fights (see modes/warehouseSolo.ts). */
  warehouse: {
    active: () => boolean;
    status: () => string;
    start: (difficulty: 'easy' | 'normal' | 'hard') => void;
    /** Host: a Rifle 1v1 against the next player in the room. */
    duel: () => void;
    canDuel: () => boolean;
    end: () => void;
  };
  /** Robbing the bank (see src/heist/). */
  heist: {
    active: () => boolean;
    /** Being robbed, or shut after a job: a new one can't start from fresh. */
    busy: () => boolean;
    status: () => string;
    start: (difficulty: HeistDifficulty) => void;
    end: () => void;
  };
  /** Zombie mode (see src/zombies/). */
  zombies: {
    active: () => boolean;
    status: () => string;
    canStart: () => boolean;
    start: () => void;
    end: () => void;
  };
  /** The saved best lap (s), or null. */
  bestLap: () => number | null;
  resetBestLap: () => void;
}

/** The pause menu's tabs (Q / E, LB / RB). */
const PAUSE_TABS = ['PLAY', 'LOADOUT', 'SETTINGS'] as const;

export function pauseMenu(hooks: PauseMenuHooks, tab = 0): MenuPage {
  const base = { title: 'PAUSED', layout: 'pause' as const, tabs: PAUSE_TABS, tab, toTab: (i: number) => pauseMenu(hooks, i) };
  if (PAUSE_TABS[tab] === 'LOADOUT') {
    return {
      ...base,
      items: [
        { kind: 'section', label: 'ON FOOT' },
        { kind: 'page', label: 'Armoury', hint: ARMOURY_HINT, page: () => armouryPage(hooks) },
        { kind: 'section', label: 'VEHICLES & LOOKS' },
        { kind: 'page', label: 'Hangar', hint: 'Your drone, its paint, props and bomb; your car; and how you look on foot.', page: () => hangarPage(hooks) },
        { kind: 'section', label: 'INTEL' },
        { kind: 'page', label: 'Target dossier', hint: 'Wanted files on the special targets: photo, description, reward and where to find them.', page: () => dossierPage(hooks) },
      ],
    };
  }
  if (PAUSE_TABS[tab] === 'SETTINGS') {
    return {
      ...base,
      items: [
        { kind: 'section', label: 'CONTROLS' },
        { kind: 'page', label: 'Controller', hint: 'Throttle source, deadzones and stick inversion.', page: () => controllerPage(hooks) },
        { kind: 'page', label: 'Keyboard', hint: 'Change which key does what. Pick an action, then press the new key.', page: keyboardPage },
        { kind: 'page', label: 'Aim sensitivity', hint: 'How fast you turn and aim with a gun: looking around, and aiming down the sights or scope.', page: sensitivityPage },
        { kind: 'section', label: 'DRONE' },
        { kind: 'page', label: 'Rates', hint: 'How fast the quad rotates for each stick position (Betaflight rates).', page: ratesPage },
        { kind: 'page', label: 'Camera', hint: 'FPV camera uptilt and field of view; chase camera distance.', page: cameraPage },
        { kind: 'page', label: 'Physics', hint: 'Tune how the quad flies. Changes save automatically.', page: physicsPage },
        { kind: 'page', label: 'Reset best lap', hint: 'Clear the saved best race lap.', page: () => resetBestLapPage(hooks) },
        { kind: 'section', label: 'DISPLAY & SOUND' },
        { kind: 'page', label: 'Graphics', hint: 'Quality (lower it if the framerate drops), view distance, kill feed and gore.', page: () => graphicsPage(hooks) },
        { kind: 'page', label: 'Audio', hint: 'Volumes, hit sounds, and the soundtrack in flight.', page: () => audioPage(hooks) },
      ],
    };
  }
  return {
    ...base,
    items: [
      { kind: 'action', label: 'Resume', hint: 'Back to the game.', run: hooks.resume },
      {
        kind: 'choice',
        label: 'Spawn point',
        hint: 'Where you start, and where A (reset) takes you. Changing it moves you there.',
        options: hooks.spawnNames,
        get: () => settings.spawnIndex % hooks.spawnNames.length,
        set: (i) => {
          settings.spawnIndex = i;
          saveSettings();
          hooks.respawn();
        },
      },
      { kind: 'section', label: 'GAME MODES' },
      { kind: 'page', label: 'Zombies', hint: ZOMBIES_HINT, page: () => zombiesPage(hooks) },
      { kind: 'page', label: 'Sniper 1v1', hint: SNIPER_HINT, page: () => sniperPage(hooks) },
      { kind: 'page', label: 'Warehouse', hint: 'Close-quarters rifle fights: five waves of soldiers solo, or Rifle 1v1 with a friend.', page: () => warehousePage(hooks) },
      { kind: 'page', label: 'Bank heist', hint: 'Rob Vale & Thorne downtown, quietly or not: crack the vault, fill a bag and get away with it.', page: () => heistPage(hooks) },
      { kind: 'page', label: 'Race for Slips', hint: 'Three laps of the town in supercars, against the computer or your room.', page: () => racePage(hooks) },
      { kind: 'page', label: 'Flight tutorial', hint: 'Learn to fly step by step: arming, hovering, turning, then acro flips and rolls.', page: () => tutorialPage(hooks) },
      { kind: 'section', label: 'ONLINE' },
      { kind: 'page', label: 'Multiplayer', hint: 'Co-op: host a room or join a friend’s with a 4-letter code.', page: () => multiplayerPage(hooks) },
      { kind: 'action', label: 'Main menu', hint: 'Back to the title screen.', run: hooks.mainMenu },
    ],
  };
}

/** The game's logo, for the title menu. */
const LOGO = `<div class="tm-logo">
  <div class="tm-band">RESTRICTED // UNMANNED AIR SYSTEMS // TRAINING</div>
  <div class="tm-name">SHIFTERS</div>
  <div class="tm-sub">FPV SIMULATOR</div>
</div>`;

/** The title menu's tabs (LB / RB). */
const TITLE_TABS = ['PLAY', 'LOADOUT', 'MULTIPLAYER', 'INTEL', 'SETTINGS'] as const;

/** Pictures on the title menu's mode cards (public/menu). */
const card = (name: string) => `${import.meta.env.BASE_URL}menu/${name}.jpg`;

/**
 * The main menu after loading. Tabs along the top; Play shows the modes
 * as picture cards, the others are lists (loadout, multiplayer, intel, settings).
 */
export function titleMenu(hooks: PauseMenuHooks, tab = 0): MenuPage {
  const base = { title: LOGO, layout: 'title' as const, locked: true, tabs: TITLE_TABS, tab, toTab: (i: number) => titleMenu(hooks, i) };
  switch (TITLE_TABS[tab]) {
    case 'LOADOUT':
      return {
        ...base,
        // Slow-moving studio shots of the guns behind the list.
        backdrop: [1, 2, 3, 4, 5, 6].map((n) => `${import.meta.env.BASE_URL}menu/loadout/${n}.jpg`),
        items: [
          { kind: 'page', label: 'Armoury', hint: ARMOURY_HINT, page: () => armouryPage(hooks) },
          { kind: 'page', label: 'Hangar', hint: 'Your drone, its paint and bomb; your car; how you look on foot.', page: () => hangarPage(hooks) },
        ],
      };
    case 'MULTIPLAYER':
      return { ...base, items: multiplayerPage(hooks).items };
    case 'INTEL':
      return {
        ...base,
        items: [
          { kind: 'page', label: 'Target dossier', hint: 'Wanted files on the special targets: photo, description, reward and where to find them.', page: () => dossierPage(hooks) },
          { kind: 'page', label: 'Flight tutorial', hint: 'Learn to fly step by step, from arming to flips.', page: () => tutorialPage(hooks) },
        ],
      };
    case 'SETTINGS':
      return { ...base, items: settingsPage(hooks).items };
  }
  const lap = () => {
    const b = hooks.bestLap();
    return b === null ? '' : `BEST LAP ${formatLap(b)}`;
  };
  return {
    ...base,
    items: [
      { kind: 'action', label: 'PLAY', run: hooks.play },
      { kind: 'page', label: 'BANK HEIST', page: () => heistPage(hooks) },
      { kind: 'page', label: 'ZOMBIES', page: () => zombiesPage(hooks) },
      { kind: 'page', label: 'SNIPER 1V1', page: () => sniperPage(hooks) },
      { kind: 'page', label: 'RACE FOR SLIPS', page: () => racePage(hooks) },
      { kind: 'page', label: 'WAREHOUSE', page: () => warehousePage(hooks) },
    ],
    cards: [
      {
        image: card('freeroam'),
        badges: [['FREE ROAM', 'green'], ['SOLO'], ['CO-OP']],
        blurb: 'The whole town is yours. Fly the drone, drive, steal the heli or the tank, race the gates and hunt special targets.',
        best: lap,
        go: 'DEPLOY',
      },
      {
        image: card('heist'),
        badges: [['NEW', 'green'], ['SOLO']],
        blurb: 'Rob Vale & Thorne. Sneak past the guards and crack the vault, or go in loud, drill it and fight your way out.',
        go: 'PLAN THE JOB',
      },
      {
        image: card('zombies'),
        badges: [ ['SOLO'], ['CO-OP']],
        blurb: 'Survive the rounds, find the cure and put down Patient Zero.',
        best: () => (hooks.zombies.status().startsWith('Off') ? '' : hooks.zombies.status().toUpperCase()),
        go: 'START RUN',
        purple: true,
      },
      {
        image: card('sniper'),
        badges: [['1V1']],
        blurb: `Two players, one deck in the sky. First to ${SNIPER_FIRST_TO} kills wins.`,
        go: 'PLAY',
      },
      {
        image: card('race'),
        badges: [['NEW', 'green'], ['SOLO'], ['2–4 PLAYERS']],
        blurb: 'Supercars, three laps, one floodlit circuit. Beat the computer 1v1, or race your friends.',
        best: () => {
          const t = loadBestRaceLap();
          return t === null ? '' : `BEST LAP ${lapTime(t)}`;
        },
        go: 'RACE',
      },
      {
        image: card('warehouse'),
        badges: [['NEW', 'green'], ['SOLO'], ['1V1']],
        blurb: 'Close-quarters rifle fights in a working warehouse. Clear five waves of soldiers solo, or take on a friend in Rifle 1v1.',
        go: 'ENTER',
      },
    ],
    panels: {
      kit: () => {
        const l = myLoadout();
        return [
          ['OPERATOR', settings.look === 'scientist' && settings.unlocked.scientist ? 'Mad Scientist' : settings.look === 'arctic' ? 'Arctic' : settings.look === 'recon' ? 'Recon' : 'Special Forces'],
          ['PRIMARY', `${WEAPONS[l.gun].label} · ${OPTICS[l.optic].label}`],
          ['DRONE', config.models[modelId()].label],
          ['VEHICLE', config.cars[carId()].label],
        ];
      },
      squad: () => (hooks.multiplayer.inRoom() ? hooks.multiplayer.status() : 'P1 · SOLO'),
      ticker: () =>
        [
          'Patient Zero is loose somewhere in town',
          'Special targets are active downtown',
          'A tank is parked at the military base',
          'The helicopter on the base helipad can be stolen',
          lap() ? `Your best lap: ${lap().slice(9)}` : 'Race the gates to set a best lap',
          'The Coach and Horses is open',
        ].join('  ▮  '),
    },
  };
}

/** Everything that isn't a mode: for the title menu. */
function settingsPage(hooks: PauseMenuHooks): MenuPage {
  const all = pauseMenu(hooks).items;
  const keep = ['Spawn point', 'Rates', 'Camera', 'Physics', 'Aim sensitivity', 'Controller', 'Graphics', 'Audio', 'Reset best lap'];
  return { title: 'SETTINGS', items: all.filter((i) => keep.includes(i.label)) };
}

/** Start, skip ahead in, or stop the flight tutorial. */
function tutorialPage(hooks: PauseMenuHooks): MenuPage {
  const t = hooks.tutorial;
  return {
    title: 'FLIGHT TUTORIAL',
    items: [
      { kind: 'info', label: 'Status', text: () => (t.active() ? 'In progress' : 'Not started') },
      {
        kind: 'action',
        label: 'Start tutorial',
        hint: '12 short lessons from the race start pad, from arming to flips. Each one passes by itself when you’ve done it. Bombs are made safe.',
        run: t.start,
      },
      { kind: 'action', label: 'Skip this lesson', hint: () => (t.active() ? 'Move on to the next lesson.' : 'The tutorial isn’t running.'), run: t.skip },
      { kind: 'action', label: 'End tutorial', hint: () => (t.active() ? 'Stop the tutorial and fly freely.' : 'The tutorial isn’t running.'), run: t.end },
    ],
  };
}

/** Under a mode's name: solo, or the room you're in. */
const where = (hooks: PauseMenuHooks, solo = 'Solo') => hooks.multiplayer.room() || solo;
const lapTime = (sec: number) => `${Math.floor(sec / 60)}:${(Math.floor((sec % 60) * 100) / 100).toFixed(2).padStart(5, '0')}`;

/** Race for Slips: pick how good the computer's driver is, then race it (or everyone in your room, if you're hosting). */
function racePage(hooks: PauseMenuHooks): MenuPage {
  const rl = hooks.race;
  const room = () => hooks.multiplayer.room() !== '';
  return {
    title: 'RACE<br>FOR SLIPS',
    layout: 'briefing',
    brief: () => {
      const best = loadBestRaceLap();
      return {
        goal: room() ? 'Everyone in the room, three laps, first across the line wins.' : `${RACE.laps} laps against the computer. First across the line wins.`,
        image: 'menu/brief/race.jpg',
        at: '55% 60%',
        room: where(hooks, 'Solo · 1v1'),
        state: rl.active() ? rl.status() : '',
        ways: [
          {
            name: 'The circuit',
            note: `${padKey('RT')} gas · ${padKey('LT')} brake · ${padKey('B')} handbrake`,
            facts: [['Laps', String(RACE.laps)], ['Circuit', 'Heartbreak, 2 km'], ...(best === null ? [] : [['Best lap', lapTime(best)] as [string, string]])],
            steps: ['Hold the revs in the green for a perfect start', `Tap ${padKey('B')} as you turn in to drift; steer out of it for a kick of speed`, 'Tuck in behind the other car to be pulled along, then pull out', 'Stay off the walls: they cost far more than braking does', `In trouble? Slow down and press ${padKey('A')} to go back on the track`],
          },
        ],
      };
    },
    items: [
      {
        kind: 'choice',
        label: 'Rival',
        hint: () => (room() ? 'Only for racing on your own: in a room you race each other.' : 'How good the computer’s driver is. It has the same car as you.'),
        options: RACE_LEVELS.map((l) => SKILLS[l].label),
        get: () => RACE_LEVELS.indexOf(settings.raceLevel),
        set: (i) => {
          settings.raceLevel = RACE_LEVELS[i] ?? 'medium';
          saveSettings();
        },
      },
      {
        kind: 'choice',
        label: 'Effects',
        hint: 'Reduced: fewer flashes, less camera shake, no streaks.',
        options: ['Full', 'Reduced'],
        get: () => (settings.raceCalm ? 1 : 0),
        set: (i) => {
          settings.raceCalm = i === 1;
          saveSettings();
        },
      },
      { kind: 'action', primary: true, off: () => !rl.canStart(), label: 'Start race', hint: 'In a room, the host starts the race.', run: rl.start },
      { kind: 'action', label: 'Leave race', hint: 'Stop racing. (If you’re the host, it ends for everyone.)', run: rl.end, when: rl.active },
    ],
  };
}

const SNIPER_HINT = 'Bolt rifles at either end of the long sky platform. First to 5 kills wins. Practice on your own.';

/** Sniper Battle 1v1: start a round (for you and the next player, if you're hosting a room), or practice alone. */
function sniperPage(hooks: PauseMenuHooks): MenuPage {
  const sb = hooks.sniper;
  const room = () => hooks.multiplayer.room() !== '';
  const aim = () => `Hold ${padKey('LT')} or right-click to look through the 8× scope`;
  return {
    title: 'SNIPER<br>1V1',
    layout: 'briefing',
    brief: () => ({
      goal: room() ? `246 metres apart. First to ${SNIPER_FIRST_TO} kills wins.` : 'Zero in on the steel, at every range.',
      image: 'menu/brief/sniper.jpg',
      at: '60% 40%',
      room: where(hooks, 'Solo practice'),
      state: sb.active() ? sb.status() : '',
      ways: [
        room()
          ? { name: 'The duel', note: 'Killed? You’re back in your pod in four seconds', steps: ['The host starts in the west pod, the next player in the east', aim(), 'Fire through your pod’s slit, or use the cover outside', 'One body hit kills'] }
          : { name: 'The range', note: 'Host a room in Multiplayer to fight a friend', steps: [aim(), 'Seven steel targets stand down the deck', 'They ring and swing when hit. The orange disc is the head', 'Your hits, hit rate and headshots are counted'] },
      ],
    }),
    items: [
      { kind: 'action', primary: true, off: () => !sb.canStart(), label: room() ? 'Start round' : 'Start practice', hint: 'In a room, the host starts the round.', run: sb.start },
      { kind: 'action', label: 'End round', hint: 'Stop the round (for both players, in a room).', run: sb.end, when: sb.active },
    ],
  };
}

const DIFFS = ['easy', 'normal', 'hard'] as const;
let whDiff = 1;
let whDuel = 0;

/** Warehouse: on your own at a difficulty, or a Rifle 1v1. */
function warehousePage(hooks: PauseMenuHooks): MenuPage {
  const wh = hooks.warehouse;
  return {
    title: 'WAREHOUSE',
    layout: 'briefing',
    brief: () => ({
      goal: whDuel ? `Same rifle each. First to ${DUEL.firstTo} rounds wins.` : 'Five waves are coming in. Outlast every one of them.',
      image: 'menu/brief/warehouse.jpg',
      at: '60% 40%',
      room: where(hooks),
      state: wh.active() ? wh.status() : '',
      ways: [
        whDuel
          ? { name: 'Rifle 1v1', note: 'You against the next player in your room', steps: ['Start at opposite ends of the warehouse', `Rounds last ${DUEL.roundSecs} seconds`, 'Four body hits or two headshots kill', 'Swap ends after every round'] }
          : { name: 'Hold out', note: 'Health doesn’t come back by itself', steps: ['Start at the west end and find cover', 'Khaki riflemen keep their distance, maroon rushers close in', 'Black heavies soak up rounds and pin you down', 'Grab ammo and a med kit between waves'] },
      ],
    }),
    items: [
      {
        kind: 'choice',
        label: 'Difficulty',
        hint: 'Easy: slower to react and less accurate, one shooter at a time. Hard: quick, accurate, three shooters and a flanker.',
        options: ['Easy', 'Normal', 'Hard'],
        get: () => whDiff,
        set: (i) => {
          whDiff = i;
        },
        when: () => !whDuel,
      },
      {
        kind: 'choice',
        label: 'Play',
        hint: 'Solo: five waves of soldiers. Rifle 1v1: you against the next player in your room.',
        options: ['Solo', 'Rifle 1v1'],
        get: () => whDuel,
        set: (i) => {
          whDuel = i;
        },
      },
      {
        kind: 'action',
        primary: true,
        off: () => !!whDuel && !wh.canDuel(),
        label: 'Start the fight',
        hint: () => (where(hooks, '') ? 'In a room, the host starts the match.' : 'Rifle 1v1 needs two players: host a room in Multiplayer and get a friend to join.'),
        run: () => (whDuel ? wh.duel() : wh.start(DIFFS[whDiff] ?? 'normal')),
      },
      { kind: 'action', label: 'Leave the warehouse', hint: 'Ends the fight (a Rifle 1v1 for both players) and goes back to town.', run: wh.end, when: wh.active },
    ],
  };
}

const HEIST_LEVELS = Object.keys(HEIST.difficulty) as HeistDifficulty[];
let heistLevel = 0;

/** The bank: pick how hard, and go and rob it. */
function heistPage(hooks: PauseMenuHooks): MenuPage {
  const { hard } = HEIST.difficulty;
  const level = () => HEIST_LEVELS[heistLevel] ?? 'normal';
  return {
    title: 'BANK HEIST',
    layout: 'briefing',
    brief: () => ({
      goal: 'Open the vault, fill a bag, reach the drop-off',
      room: where(hooks),
      state: hooks.heist.busy() ? hooks.heist.status() : '',
      ways: heistWays(level()),
    }),
    items: [
      {
        kind: 'choice',
        label: 'Difficulty',
        hint: `Hard: you’re noticed quicker, the drill jams more, more police come sooner, and it pays ${hard.pay} times as much.`,
        options: HEIST_LEVELS.map((k) => HEIST.difficulty[k].label),
        get: () => heistLevel,
        set: (i) => {
          heistLevel = i;
        },
      },
      { kind: 'action', primary: true, label: 'Start the job', run: () => hooks.heist.start(level()) },
      { kind: 'action', label: 'Call it off', hint: 'Drop the job and leave the money.', run: hooks.heist.end, when: hooks.heist.active },
    ],
  };
}

const ZOMBIES_HINT = 'An outbreak in town: survive rounds of zombies, alone or with your room. Early version.';

/** Zombie mode: start a run (for your whole room, if you're hosting) or end it. */
function zombiesPage(hooks: PauseMenuHooks): MenuPage {
  const zb = hooks.zombies;
  return {
    title: 'ZOMBIES',
    layout: 'briefing',
    brief: () => ({
      goal: 'Contain the outbreak, find the cure and put down Patient Zero.',
      image: 'menu/zombies.jpg',
      at: '60% 20%',
      room: where(hooks),
      state: zb.active() ? (zb.status().split('\n')[0] ?? '') : '',
      ways: [{ name: 'How to win', note: 'You lose if everyone is down', steps: ['Survive rounds that get bigger and faster', 'Board up safe houses, buy ammo and perks', 'Find three clues around town', 'Gather the cure parts and hold the lab', 'Kill Patient Zero to save the town'] }],
    }),
    items: [
      { kind: 'action', primary: true, off: () => !zb.canStart(), label: 'Start run', hint: 'In a room, the host starts the run.', run: zb.start },
      { kind: 'action', label: 'End run', hint: 'Stop the run (for everyone, in a room).', run: zb.end, when: zb.active },
    ],
  };
}

/** The room code being entered on the Multiplayer page, as indices into CODE_LETTERS (kept between visits). */
const joinCode = [0, 0, 0, 0];
const codeText = () => joinCode.map((i) => CODE_LETTERS[i]).join('');

/**
 * Host a co-op room, or dial in a friend's code one letter at a time
 * (left/right on each letter row) and join it.
 */
function multiplayerPage(hooks: PauseMenuHooks): MenuPage {
  const mp = hooks.multiplayer;
  const letters = CODE_LETTERS.split('');
  return {
    title: 'MULTIPLAYER · CO-OP STRIKE',
    items: [
      { kind: 'info', label: 'Status', text: mp.status },
      {
        kind: 'action',
        label: 'Host a co-op room',
        hint: 'Opens a room and shows its 4-letter code above. Give it to up to 3 friends. Your world becomes everyone’s world.',
        run: mp.host,
      },
      ...joinCode.map((_, n): MenuItem => ({
        kind: 'choice',
        label: `Room code letter ${n + 1}`,
        hint: 'Left/right to pick each letter of your friend’s room code.',
        options: letters,
        get: () => joinCode[n]!,
        set: (i) => {
          joinCode[n] = i;
        },
      })),
      { kind: 'action', label: 'Join room', hint: () => `Join room ${codeText()}.`, run: () => mp.join(codeText()) },
      {
        kind: 'action',
        label: 'Leave room',
        hint: () => (mp.inRoom() ? 'Back to flying solo. If you’re the host, the room closes for everyone.' : 'You’re not in a room.'),
        run: mp.leave,
      },
      { kind: 'info', label: 'In co-op', text: () => 'Shared targets and team score. The world doesn’t pause.' },
    ],
  };
}

/** One row per special target; the file for the highlighted one shows beside the menu (see ui/dossier.ts). */
function dossierPage(hooks: PauseMenuHooks): MenuPage {
  return {
    title: 'TARGET DOSSIER',
    layout: 'dossier',
    items: hooks.targetNames().map((name, i) => ({
      kind: 'action' as const,
      label: `HVT-0${i + 1}  ${name}`,
      hint: 'Up / down to flip through the files.',
      run: () => {},
    })),
  };
}

const BOMB_HINTS: Record<string, string> = {
  none: 'No payload: crashes are just crashes. Use this for racing.',
  frag: 'Fragmentation: wide lethal radius against people, light damage to vehicles.',
  antiArmour: 'Anti-armour: small blast, but a hit right on a tank or APC destroys it.',
  thermobaric: 'Thermobaric: huge blast that reaches round cover. Heavy: the drone gets sluggish.',
};

function hangarPage(hooks: PauseMenuHooks): MenuPage {
  const d = settings.drone;
  const changed = () => {
    saveSettings();
    hooks.loadoutChanged();
  };
  const colourNames = config.colours.map((c) => c.name);
  const colour = (key: 'frameColour' | 'accentColour' | 'propColour', label: string, hint: string): MenuItem => ({
    kind: 'choice',
    label,
    hint,
    options: colourNames,
    get: () => d[key] % colourNames.length,
    set: (i) => {
      d[key] = i;
      changed();
    },
  });
  const c = settings.car;
  // Driving something you took: its own paint is a choice too.
  const found = isExactPaint(c.colour) ? c.colour : null;
  return {
    title: 'HANGAR',
    layout: 'hangar',
    items: [
      {
        kind: 'choice',
        label: 'Vehicle',
        group: 'vehicle',
        hint: 'How you start: on foot by the car, at the wheel, or in the drone. The car is always parked by your pad: D-pad ↑ (keyboard F) gets in and out.',
        options: ['Drone', 'Car', 'On foot'],
        get: () => (c.startOnFoot ? 2 : c.startInCar ? 1 : 0),
        set: (i) => {
          c.startInCar = i === 1;
          c.startOnFoot = i === 2;
          saveSettings();
          hooks.respawn();
        },
      },
      {
        kind: 'choice',
        label: 'Drone',
        hint: 'Bigger frames carry bombs more easily but turn and flip more slowly.',
        options: MODEL_IDS.map((id) => config.models[id].label),
        get: () => MODEL_IDS.indexOf(modelId()),
        set: (i) => {
          d.model = MODEL_IDS[i] ?? 'freestyle5';
          changed();
        },
      },
      {
        kind: 'choice',
        label: 'Bomb',
        hint: () => BOMB_HINTS[bombId()] ?? '',
        options: BOMB_IDS.map((id) => config.bombs[id].label),
        get: () => BOMB_IDS.indexOf(bombId()),
        set: (i) => {
          d.bomb = BOMB_IDS[i] ?? 'none';
          changed();
        },
      },
      {
        kind: 'choice',
        label: 'Player appearance',
        hint: () =>
          settings.unlocked.scientist
            ? 'How you look on foot, to you and to other players: the special-ops soldier, recon in tan camo and goggles, the arctic operator, or the mad scientist.'
            : 'How you look on foot: the special-ops soldier, recon in tan camo and goggles, or the arctic operator. The mad scientist is locked: beat Zombies (kill Patient Zero) to unlock him.',
        options: ['Special Forces', 'Recon', 'Arctic', 'Mad Scientist'],
        get: () => (settings.look === 'recon' ? 1 : settings.look === 'arctic' ? 2 : settings.look === 'scientist' && settings.unlocked.scientist ? 3 : 0),
        set: (i) => {
          if (i === 3 && !settings.unlocked.scientist) return;
          settings.look = i === 3 ? 'scientist' : i === 2 ? 'arctic' : i === 1 ? 'recon' : 'soldier';
          changed();
        },
      },
      colour('frameColour', 'Frame colour', 'Tint of the carbon-fibre frame.'),
      colour('accentColour', 'Accent colour', 'Printed parts: camera cage, front arm guards and antenna mount.'),
      colour('propColour', 'Prop colour', 'Colour of the three-blade props.'),
      {
        kind: 'choice',
        label: 'Car',
        group: 'car',
        hint: () => CAR_HINTS[carId()] ?? '',
        options: HANGAR_IDS.map((id) => config.cars[id].label),
        get: () => Math.max(0, HANGAR_IDS.indexOf(carId())),
        set: (i) => {
          c.model = HANGAR_IDS[i] ?? 'supercar';
          changed();
        },
      },
      {
        kind: 'choice',
        label: 'Car colour',
        group: 'car',
        hint: 'Paint for your car.',
        options: found === null ? colourNames : [...colourNames, 'As found'],
        get: () => (isExactPaint(c.colour) ? colourNames.length : c.colour % colourNames.length),
        set: (i) => {
          c.colour = i === colourNames.length && found !== null ? found : i;
          changed();
        },
      },
      {
        kind: 'info',
        label: 'All-up weight',
        text: () => `${Math.round(massAndThrust(settings.physics).total * 1000)} g · hover ≈ ${Math.round(hoverThrottle(settings.physics) * 100)}%`,
      },
    ],
  };
}

const ARMOURY_HINT = 'Choose your gun for on foot (carbine, SMG, shotgun, battle rifle, machine gun, bolt-action rifle or homing launcher) and set it up: sight, muzzle, magazine, grip, laser and finish.';

/** How a gun fires, for the Armoury's summary line. */
function fireMode(id: WeaponId): string {
  const w = WEAPONS[id];
  if (id === 'launcher') return 'locks on to vehicles and helicopters';
  if (w.bolt) return 'bolt action';
  if (!w.auto) return 'semi-auto';
  return `${Math.round(60 / w.rate)} rounds/min`;
}

/**
 * The Armoury (its own page in the main and pause menus): which gun you carry
 * on foot and its set-up (strike/loadout.ts). The preview on the right shows
 * the gun as you change it.
 */
export function armouryPage(hooks: PauseMenuHooks): MenuPage {
  const changed = () => {
    saveSettings();
    hooks.loadoutChanged();
  };
  const row = <K extends keyof Loadout>(key: K, label: string, table: Record<Loadout[K], { label: string; hint: string }>): MenuItem => {
    const ids = Object.keys(table) as Loadout[K][];
    return {
      kind: 'choice',
      label,
      group: 'armoury',
      hint: () => table[myLoadout()[key]].hint,
      options: ids.map((id) => table[id].label),
      get: () => Math.max(0, ids.indexOf(myLoadout()[key])),
      set: (i) => {
        settings.rifle[key] = ids[i] ?? ids[0]!;
        changed();
      },
    };
  };
  const guns = Object.keys(WEAPONS) as WeaponId[];
  const mags = Object.keys(MAGS) as MagId[];
  return {
    title: 'ARMOURY',
    layout: 'hangar',
    items: [
      {
        kind: 'choice',
        label: 'Gun',
        group: 'armoury',
        hint: () => WEAPONS[myLoadout().gun].hint,
        options: guns.map((id) => WEAPONS[id].label),
        get: () => Math.max(0, guns.indexOf(myLoadout().gun)),
        set: (i) => {
          // Each gun keeps its own set-up; the first time, it comes with the sight that suits it (change it below).
          selectGun(guns[i] ?? 'carbine');
          changed();
        },
      },
      row('optic', 'Sight', OPTICS),
      row('reticle', 'Reticle', RETICLES),
      row('barrel', 'Barrel', BARRELS),
      row('muzzle', 'Muzzle', MUZZLES),
      {
        kind: 'choice',
        label: 'Magazine',
        group: 'armoury',
        hint: () => MAGS[myLoadout().mag].hint,
        get options() {
          const gun = myLoadout().gun;
          return mags.map((id) => magLabel(gun, id));
        },
        get: () => Math.max(0, mags.indexOf(myLoadout().mag)),
        set: (i) => {
          settings.rifle.mag = mags[i] ?? 'std';
          changed();
        },
      },
      row('grip', 'Foregrip', GRIPS),
      row('stock', 'Stock', STOCKS),
      row('ammo', 'Ammo', AMMO),
      row('laser', 'Laser', LASERS),
      row('torch', 'Flashlight', TORCHES),
      row('finish', 'Finish', FINISHES),
      {
        kind: 'info',
        label: 'Gun',
        text: () => {
          const l = myLoadout();
          return `${fireMode(l.gun)} · ${l.gun === 'launcher' ? '1 missile' : `${magRounds(l)} rounds`}${MUZZLES[l.muzzle].suppressed ? ' · quiet' : ''}`;
        },
      },
      {
        kind: 'info',
        label: 'Range',
        text: () => {
          const l = myLoadout();
          const w = WEAPONS[l.gun];
          const reload = MAGS[l.mag].reload * w.reload;
          return `${Math.round(w.range * (l.gun === 'launcher' ? 1 : BARRELS[l.barrel].range))} m · reload ${reload.toFixed(1)} s · ${(75 / OPTICS[l.optic].fov).toFixed(1)}×`;
        },
      },
    ],
  };
}

/** What each car is like to drive. */
const CAR_HINTS: Partial<Record<string, string>> = {
  supercar: 'Fastest by far (about 250 km/h) and grips hard, but low: it scrapes over hills.',
  hatch: 'An everyday hatchback: easy to drive, about 180 km/h.',
  van: 'A panel van: roomy, tall and in no hurry, about 150 km/h. Take one in traffic and it keeps its firm\'s name and roof rack.',
  offroader: 'Big black 4×4 on huge tyres, roll cage and LED light bar (lit at night): soaks up rough ground, about 160 km/h. A friend can sit up on the back to shoot. Always black. Also parked at Banjo\'s house: walk up and get in.',
  jeep: 'Light 4×4: nimble on rough ground, about 145 km/h.',
  technical: 'Pickup with a gun mount on the back: about 135 km/h.',
  mrap: 'Heavy armoured truck: slow to get going and to stop, about 110 km/h.',
};

const AXES = [
  ['roll', 'Roll'],
  ['pitch', 'Pitch'],
  ['yaw', 'Yaw'],
] as const;

function ratesPage(): MenuPage {
  const rateSlider = (axis: AxisRates, axisLabel: string, key: keyof AxisRates): MenuItem => {
    const spec = {
      rcRate: { label: 'RC rate', min: 0.5, max: 2.5, step: 0.05, hint: 'Overall sensitivity: the slope of the curve around centre stick.' },
      superRate: { label: 'Super rate', min: 0, max: 0.95, step: 0.01, hint: 'Steepens the ends of the stick: raises full-stick rate without making centre twitchier.' },
      expo: { label: 'Expo', min: 0, max: 1, step: 0.05, hint: 'Softens the centre for fine control; full-stick rate is unchanged.' },
    }[key];
    return {
      kind: 'slider',
      label: `${axisLabel} ${spec.label}`,
      hint: () => `${spec.hint} ${axisLabel} at full stick: ${Math.round(stickToRate(1, axis))}°/s.`,
      min: spec.min,
      max: spec.max,
      step: spec.step,
      format: (v) => v.toFixed(2),
      get: () => axis[key],
      set: (v) => {
        axis[key] = v;
        saveSettings();
      },
    };
  };
  const r = settings.rates;
  return {
    title: 'RATES',
    items: [
      { kind: 'info', label: 'Full-stick rate', text: () => AXES.map(([k, l]) => `${l[0]} ${Math.round(stickToRate(1, r[k]))}`).join(' · ') + ' °/s' },
      ...AXES.flatMap(([k, l]) => (['rcRate', 'superRate', 'expo'] as const).map((key) => rateSlider(r[k], l, key))),
      { kind: 'action', label: 'Reset rates to defaults', hint: 'RC rate 1.00, super rate 0.70, expo 0.00 on every axis (≈ 667°/s).', run: resetRates },
    ],
  };
}

function cameraPage(): MenuPage {
  const c = settings.camera;
  const slider = (key: keyof CameraSettings, label: string, min: number, max: number, step: number, format: (v: number) => string, hint: string): MenuItem => ({
    kind: 'slider',
    label,
    hint,
    min,
    max,
    step,
    format,
    get: () => c[key],
    set: (v) => {
      c[key] = v;
      saveSettings();
    },
  });
  return {
    title: 'CAMERA',
    items: [
      slider('uptiltDeg', 'FPV uptilt', 0, 60, 1, (v) => `${v}°`, 'Camera tilt up from the frame. More uptilt suits faster flying (the quad leans further forward).'),
      slider('fovDeg', 'FPV field of view', 80, 150, 1, (v) => `${v}°`, 'Horizontal field of view. Wider shows more, but makes speed and distance look stretched.'),
      slider('chaseDistance', 'Chase distance', 0.8, 5, 0.1, (v) => `${v.toFixed(1)} m`, 'How far behind the drone the chase camera (Y) sits.'),
      {
        kind: 'action',
        label: 'Reset camera to defaults',
        hint: `${config.camera.fpvUptiltDeg}° uptilt, ${config.camera.fpvFovDeg}° field of view, ${config.camera.chase.distance} m chase distance.`,
        run: () => {
          Object.assign(c, { uptiltDeg: config.camera.fpvUptiltDeg, fovDeg: config.camera.fpvFovDeg, chaseDistance: config.camera.chase.distance });
          saveSettings();
        },
      },
    ],
  };
}

const QUALITY_HINTS = {
  potato: 'Very low: no shadows, no grass, reduced resolution. For older or weaker laptops.',
  low: 'Low: no shadows, lower resolution. For the smoothest framerate.',
  medium: 'Medium: softer shadows, slightly lower resolution.',
  high: 'High: sharp shadows, full resolution (capped at 1.5× on Retina screens).',
} as const;

const GORE_HINTS: Record<GoreLevel, string> = {
  low: 'Low: no blood, and bodies stay in one piece.',
  normal: 'Normal: blood spray and pools; limbs only come off right under the blast.',
  extra: 'Extra: heavy spray, red mist, gibs and splatter, limbs off further out, bodies keep bleeding.',
};

function graphicsPage(hooks: PauseMenuHooks): MenuPage {
  return {
    title: 'GRAPHICS',
    items: [
      {
        kind: 'choice',
        label: 'Quality',
        hint: () => QUALITY_HINTS[settings.graphics.quality] ?? '',
        options: GRAPHICS_QUALITIES.map((q) => config.graphics.quality[q].label),
        get: () => Math.max(0, GRAPHICS_QUALITIES.indexOf(settings.graphics.quality)),
        set: (i) => {
          settings.graphics.quality = GRAPHICS_QUALITIES[i] ?? config.graphics.defaultQuality;
          saveSettings();
          hooks.graphicsChanged();
        },
      },
      {
        kind: 'choice',
        label: 'Sky',
        hint: 'The daytime weather in the sky. Random picks a different one each time you play.',
        options: ['Random', ...SKY_MOODS.map((m) => m.label)],
        get: () => 1 + SKY_MOODS.findIndex((m) => m.id === settings.graphics.sky),
        set: (i) => {
          settings.graphics.sky = i === 0 ? 'random' : (SKY_MOODS[i - 1]?.id ?? 'random');
          saveSettings();
          hooks.graphicsChanged();
        },
      },
      {
        kind: 'choice',
        label: 'View distance',
        hint: 'How far you can see before the haze. Near is fastest; Far looks better but draws more.',
        options: ['Near', 'Normal', 'Far'],
        get: () => (settings.graphics.view < 0.9 ? 0 : settings.graphics.view > 1.1 ? 2 : 1),
        set: (i) => {
          settings.graphics.view = [0.7, 1, 1.3][i] ?? 1;
          saveSettings();
          hooks.graphicsChanged();
        },
      },
      {
        kind: 'choice',
        label: 'Kill feed',
        hint: 'The list of recent kills at the top right: who got who, with what, and how far.',
        options: ['Off', 'On'],
        get: () => (settings.graphics.killFeed ? 1 : 0),
        set: (i) => {
          settings.graphics.killFeed = i === 1;
          saveSettings();
        },
      },
      {
        kind: 'choice',
        label: 'Auto resolution',
        hint: 'On: when the framerate drops, draws a slightly lower resolution until it recovers (the FPS readout shows "% RES" while it does). Off: always the full resolution for the quality setting.',
        options: ['Off', 'On'],
        get: () => (settings.graphics.autoRes ? 1 : 0),
        set: (i) => {
          settings.graphics.autoRes = i === 1;
          saveSettings();
          hooks.graphicsChanged();
        },
      },
      {
        kind: 'choice',
        label: 'Bloom',
        hint: () => `Lights glow softly at night, in Zombies and in the race. The game times it on your computer first and only uses it if it's free: ${bloom.size('town') ? 'it is, so it is in use.' : settings.graphics.bloom ? 'here it would cost frames, so it is left out.' : 'switched off.'}`,
        options: ['Off', 'On'],
        get: () => (settings.graphics.bloom ? 1 : 0),
        set: (i) => {
          settings.graphics.bloom = i === 1;
          saveSettings();
          hooks.graphicsChanged();
        },
      },
      {
        kind: 'choice',
        label: 'Time of day',
        hint: 'Night: dark sky, stars and moonlight, lit street lamps and car headlights. In flight, D-pad ← (keyboard L) switches; D-pad ↓ (N) is night vision.',
        options: ['Day', 'Night'],
        get: () => (settings.graphics.night ? 1 : 0),
        set: (i) => {
          settings.graphics.night = i === 1;
          saveSettings();
          hooks.graphicsChanged();
        },
      },
      {
        kind: 'choice',
        label: 'Button prompts',
        hint: 'The box on the left of the screen: which buttons switch between the drone, on foot and the car, and change the view.',
        options: ['Off', 'On'],
        get: () => (settings.graphics.prompts ? 1 : 0),
        set: (i) => {
          settings.graphics.prompts = i === 1;
          saveSettings();
        },
      },
      {
        kind: 'choice',
        label: 'Mini map',
        hint: 'The round map at the top right: turns with you, and shows your team (green), soldiers, vehicles and helicopters near you (red), special targets (gold), and your car.',
        options: ['Off', 'On'],
        get: () => (settings.graphics.minimap ? 1 : 0),
        set: (i) => {
          settings.graphics.minimap = i === 1;
          saveSettings();
        },
      },
      {
        kind: 'choice',
        label: 'Gore',
        hint: () => GORE_HINTS[settings.graphics.gore],
        options: ['Low', 'Normal', 'Extra'],
        get: () => Math.max(0, GORE_LEVELS.indexOf(settings.graphics.gore)),
        set: (i) => {
          settings.graphics.gore = GORE_LEVELS[i] ?? 'normal';
          saveSettings();
        },
      },
    ],
  };
}

function resetBestLapPage(hooks: PauseMenuHooks): MenuPage {
  return {
    title: 'RESET BEST LAP',
    items: [
      { kind: 'info', label: 'Best lap', text: () => { const b = hooks.bestLap(); return b === null ? 'none' : formatLap(b); } },
      { kind: 'action', label: 'Clear best lap', hint: 'Press A to clear it, or B to go back.', run: hooks.resetBestLap },
    ],
  };
}

/** Look and aim speed with a gun, on foot, from a car or on the helicopter's chain gun. */
function sensitivityPage(): MenuPage {
  const inp = settings.input;
  const slider = (key: 'lookSpeed' | 'scopeSpeed', label: string, hint: string): MenuItem => ({
    kind: 'slider',
    label,
    hint,
    min: 0.3,
    max: 2.5,
    step: 0.05,
    format: (v) => `${Math.round(v * 100)}%`,
    get: () => inp[key],
    set: (v) => {
      inp[key] = v;
      saveSettings();
    },
  });
  return {
    title: 'AIM SENSITIVITY',
    items: [
      slider('lookSpeed', 'Look speed', 'How fast the right stick turns you with a gun out: on foot, shooting from a car, and on the helicopter chain gun. Raise it to turn faster, lower it for finer control.'),
      slider(
        'scopeSpeed',
        'Aim-down-sight speed',
        'Extra speed while aiming down a sight or scope, on top of Look speed. Looking already slows to match the zoom (slowest in the 8× sniper scope); lower this for steadier aim, raise it to turn faster.',
      ),
      {
        kind: 'action',
        label: 'Reset to default',
        hint: 'Both back to 100%.',
        run: () => {
          inp.lookSpeed = 1;
          inp.scopeSpeed = 1;
          saveSettings();
        },
      },
    ],
  };
}

function controllerPage(hooks: PauseMenuHooks): MenuPage {
  const inp = settings.input;
  const invert = (axis: keyof typeof inp.invert, label: string): MenuItem => ({
    kind: 'choice',
    label,
    options: ['Normal', 'Inverted'],
    get: () => (inp.invert[axis] ? 1 : 0),
    set: (i) => {
      inp.invert[axis] = i === 1;
      saveSettings();
    },
  });
  const deadzone = (key: 'deadzoneLeft' | 'deadzoneRight', label: string): MenuItem => ({
    kind: 'slider',
    label,
    hint: 'Stick movement ignored around centre. Raise it if the drone drifts with sticks released.',
    min: 0,
    max: 0.3,
    step: 0.01,
    format: (v) => v.toFixed(2),
    get: () => inp[key],
    set: (v) => {
      inp[key] = v;
      saveSettings();
    },
  });
  return {
    title: 'CONTROLLER',
    items: [
      {
        kind: 'choice',
        label: 'Throttle',
        hint: 'Right trigger: 0–100%. Left stick centre = 50%: full stick travel. Left stick centre = 0%: push up from centre for throttle.',
        options: THROTTLE_SOURCES.map((t) => THROTTLE_SOURCE_LABELS[t]),
        get: () => THROTTLE_SOURCES.indexOf(inp.throttleSource),
        set: (i) => {
          inp.throttleSource = THROTTLE_SOURCES[i] ?? 'rightTrigger';
          saveSettings();
        },
      },
      {
        kind: 'choice',
        label: 'Button symbols',
        hint: 'Auto shows the names on the controller you’re using: Xbox (A B X Y) or PlayStation (✕ ○ □ △).',
        options: ['Auto', 'Xbox', 'PlayStation'],
        get: () => PAD_SYMBOLS.indexOf(inp.padSymbols),
        set: (i) => {
          inp.padSymbols = PAD_SYMBOLS[i] ?? 'auto';
          saveSettings();
          padKindChanged();
        },
      },
      deadzone('deadzoneLeft', 'Left deadzone'),
      deadzone('deadzoneRight', 'Right deadzone'),
      invert('lx', 'Left stick X'),
      invert('ly', 'Left stick Y'),
      invert('rx', 'Right stick X'),
      invert('ry', 'Right stick Y'),
      { kind: 'action', label: 'Controller test screen', hint: 'Live view of every stick, trigger and button.', run: hooks.openControllerTest },
    ],
  };
}

function audioPage(hooks: PauseMenuHooks): MenuPage {
  return {
    title: 'AUDIO',
    items: [
      {
        kind: 'slider',
        label: 'Volume',
        hint: 'Click anywhere on the page once to let the browser play sound (gamepad buttons do not count).',
        min: 0,
        max: 1,
        step: 0.05,
        format: (v) => `${Math.round(v * 100)}%`,
        get: () => settings.volume,
        set: (v) => {
          settings.volume = v;
          saveSettings();
          hooks.setVolume(v);
        },
      },
      {
        kind: 'slider',
        label: 'Motors',
        hint: 'Motor hum and prop wash, relative to the master volume.',
        min: 0,
        max: 1,
        step: 0.05,
        format: (v) => `${Math.round(v * 100)}%`,
        get: () => settings.motorVolume,
        set: (v) => {
          settings.motorVolume = v;
          saveSettings();
          hooks.setMotorVolume(v);
        },
      },
      {
        kind: 'slider',
        label: 'Hit sounds',
        hint: 'The tick when your round lands, the ping for a headshot and the thud of a kill. 0% turns them off.',
        min: 0,
        max: 1,
        step: 0.05,
        format: (v) => `${Math.round(v * 100)}%`,
        get: () => settings.hitVolume,
        set: (v) => {
          settings.hitVolume = v;
          saveSettings();
          hooks.setHitVolume(v);
        },
      },
      {
        kind: 'slider',
        label: 'Voice',
        hint: 'Radio callouts: BOMB ARMED, DOUBLE KILL and so on. 0% turns them off.',
        min: 0,
        max: 1,
        step: 0.05,
        format: (v) => `${Math.round(v * 100)}%`,
        get: () => settings.voiceVolume,
        set: (v) => {
          settings.voiceVolume = v;
          saveSettings();
          hooks.setVoiceVolume(v);
        },
      },
      {
        kind: 'choice',
        label: 'Music in flight',
        hint: 'Keep the soundtrack playing once you’re in the game. The main menu always has its own.',
        options: ['Off', 'On'],
        get: () => (settings.musicInFlight ? 1 : 0),
        set: (i) => {
          settings.musicInFlight = i === 1;
          saveSettings();
          if (settings.musicInFlight) music.start();
          else if (!music.inMenu) music.stop();
        },
      },
      {
        kind: 'choice',
        label: 'Soundtrack',
        hint: () => `Now playing: ${music.nowPlaying}. "All tracks" plays them one after another.`,
        options: ['All tracks', ...TRACKS.map((t) => t.name)],
        get: () => (settings.musicTrack < TRACKS.length ? settings.musicTrack + 1 : 0),
        set: (i) => {
          settings.musicTrack = i - 1;
          saveSettings();
          music.choose(i === 0 ? null : i - 1);
        },
      },
      {
        kind: 'action',
        label: 'Next track',
        hint: () => `Now playing: ${music.nowPlaying}.`,
        run: () => music.next(),
      },
      {
        kind: 'slider',
        label: 'Music volume',
        hint: 'Soundtrack level, in the menus and in flight.',
        min: 0,
        max: 1,
        step: 0.05,
        format: (v) => `${Math.round(v * 100)}%`,
        get: () => settings.musicVolume,
        set: (v) => {
          settings.musicVolume = v;
          saveSettings();
          music.setVolume(v);
        },
      },
    ],
  };
}

function physicsPage(): MenuPage {
  return {
    title: 'PHYSICS',
    items: [
      { kind: 'info', label: 'Hover throttle', text: () => `≈ ${Math.round(hoverThrottle(settings.physics) * 100)}%` },
      slider('massKg', 'Weight', 0.4, 1.5, 0.025, (v) => `${Math.round(v * 1000)} g`,
        'Weight of a bare 5-inch frame (bigger frames scale from it; the bomb adds its own). Thrust scales with it, so power stays the same.'),
      slider('thrustToWeight', 'Power', 3, 15, 0.5, (v) => `${v.toFixed(1)} : 1`,
        'Max thrust as a multiple of weight. Higher = harder punch-outs, lower hover throttle.'),
      slider('gravityScale', 'Gravity', 0.5, 2, 0.05, (v) => `${v.toFixed(2)} ×`,
        'Higher makes it drop faster and feel heavier, but also less powerful.'),
      slider('dragScale', 'Air drag', 0.25, 3, 0.05, (v) => `${v.toFixed(2)} ×`,
        'Lower = keeps speed and slides more. Higher = slows down quickly and grips in turns.'),
      slider('spoolMs', 'Motor spool', 5, 80, 5, (v) => `${v} ms`,
        'How quickly thrust follows the throttle. Lower = snappier.'),
      slider('rotationResponse', 'Rotation lock-in', 0.4, 2, 0.05, (v) => `${v.toFixed(2)} ×`,
        'How hard the flight controller holds the rate you ask for. Higher = sharper, lower = looser.'),
      slider('rotationLagMs', 'Rotation weight', 5, 60, 1, (v) => `${v} ms`,
        'How long the motors take to start and stop a rotation. Higher = flips feel heavier.'),
      { kind: 'action', label: 'Reset physics to defaults', run: resetPhysics },
    ],
  };
}

function slider(
  key: keyof PhysicsSettings,
  label: string,
  min: number,
  max: number,
  step: number,
  format: (v: number) => string,
  hint: string,
): MenuItem {
  return {
    kind: 'slider',
    label,
    hint,
    min,
    max,
    step,
    format,
    get: () => settings.physics[key],
    set: (v) => {
      settings.physics[key] = v;
      saveSettings();
    },
  };
}

/** Keyboard → rebind keys: pick a row, press the new key (Esc cancels). */
function keyboardPage(): MenuPage {
  let waiting = -1;
  const listen = (i: number) => {
    waiting = i;
    const onKey = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopImmediatePropagation();
      window.removeEventListener('keydown', onKey, true);
      const row = BINDABLE[waiting];
      waiting = -1;
      if (e.code === 'Escape' || !row) return;
      bind(row.code, e.code);
    };
    // Wait a frame so the Enter / click that chose the row isn't taken as the new key.
    setTimeout(() => window.addEventListener('keydown', onKey, true), 50);
  };
  const items: MenuItem[] = BINDABLE.map((b, i) => ({
    kind: 'action' as const,
    get label() {
      return `${b.label}  ·  ${waiting === i ? 'PRESS A KEY…' : keyLabel(boundKey(b.code))}`;
    },
    hint: 'Press Enter (or click), then the key you want. Esc cancels. Taking a key that another action uses swaps them.',
    run: () => listen(i),
  }));
  items.push({ kind: 'action', label: 'Reset to defaults', hint: 'Put every key back to how it started.', run: resetBinds });
  return { title: 'KEYBOARD', items };
}
