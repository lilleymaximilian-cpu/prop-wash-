import { hoverThrottle } from '../physics/drone';
import { resetPhysics, saveSettings, settings, type PhysicsSettings } from '../settings';
import type { MenuItem, MenuPage } from './menu';

export interface PauseMenuHooks {
  resume: () => void;
  openControllerTest: () => void;
}

export function pauseMenu(hooks: PauseMenuHooks): MenuPage {
  return {
    title: 'PAUSED',
    items: [
      { kind: 'action', label: 'Resume', run: hooks.resume },
      { kind: 'page', label: 'Physics', hint: 'Tune how the quad flies. Changes save automatically.', page: physicsPage },
      { kind: 'action', label: 'Controller test', hint: 'Sticks, triggers, buttons and input settings.', run: hooks.openControllerTest },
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
