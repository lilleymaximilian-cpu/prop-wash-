import './style.css';
import { Controls } from './input/controls';
import { ConnectPrompt } from './ui/connectPrompt';
import { ControllerTest } from './ui/controllerTest';

const app = document.getElementById('app');
if (!app) throw new Error('#app element missing');

const controls = new Controls();
const prompt = new ConnectPrompt(app);
const tester = new ControllerTest(app);

let last = performance.now();
function frame(now: number): void {
  // Clamp so a backgrounded tab doesn't produce one giant step on return.
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  const state = controls.update(dt);
  prompt.update(state.pad);
  tester.update(state);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
