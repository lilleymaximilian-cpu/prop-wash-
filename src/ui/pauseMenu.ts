import { hoverThrottle } from '../physics/drone';
import {
  resetPhysics,
  saveSettings,
  settings,
  THROTTLE_SOURCE_LABELS,
  THROTTLE_SOURCES,
  type PhysicsSettings,
} from '../settings';
import type { MenuItem, MenuPage } from './menu';

export interface PauseMenuHooks {
  resume: () => void;
  openControllerTest: () => void;
  /** Names of the map's spawn points, in order. */
  spawnNames: readonly string[];
  /** Called after the spawn point changes: move the drone there. */
  respawn: () => void;
  setVolume: (v: number) => void;
}

export function pauseMenu(hooks: PauseMenuHooks): MenuPage {
  return {
    title: 'PAUSED',
    items: [
      { kind: 'action', label: 'Resume', run: hooks.resume },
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
      { kind: 'page', label: 'Physics', hint: 'Tune how the quad flies. Changes save automatically.', page: physicsPage },
      { kind: 'page', label: 'Controller', hint: 'Throttle source, deadzones and stick inversion.', page: () => controllerPage(hooks) },
      { kind: 'page', label: 'Audio', hint: 'Sound volume.', page: () => audioPage(hooks) },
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
    ],
  };
}

function physicsPage(): MenuPage {
  return {
    title: 'PHYSICS',
    items: [
      { kind: 'info', label: 'Hover throttle', text: () => `≈ ${Math.round(hoverThrottle(settings.physics) * 100)}%` },
      slider('massKg', 'Weight', 0.4, 1.5, 0.025, (v) => `${Math.round(v * 1000)} g`,
        'Heavier carries more momentum through turns and dives. Thrust scales with weight, so power stays the same.'),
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
