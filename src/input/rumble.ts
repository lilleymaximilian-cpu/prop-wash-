/**
 * Fire the controller's rumble motors if the browser supports it.
 * Chrome on macOS doesn't support rumble for every Xbox pad, so this does nothing there.
 */
export function rumble(pad: Gamepad | null, strong: number, weak: number, ms: number): void {
  const actuator = pad?.vibrationActuator;
  if (!actuator || typeof actuator.playEffect !== 'function') return;
  actuator
    .playEffect('dual-rumble', { duration: ms, strongMagnitude: strong, weakMagnitude: weak })
    .catch(() => undefined);
}
