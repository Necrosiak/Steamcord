// Directions telles que les livre RegisterForControllerInputMessages. 4-7 sont
// GAMEPAD_BUTTON_DPAD_*, 20-23 GAMEPAD_LEFTSTICK_* (enum du bundle steamui).
// Dans ses menus, Steam ne navigue qu'avec 20-23 : la croix y arrive sous ces
// codes, comme le stick gauche (mesuré, cf. voiceShortcut.ts). On garde 4-7
// pour les builds et configurations qui les envoient encore (#147).
export type DpadDir = "up" | "down" | "left" | "right";

const DPAD: Record<number, DpadDir> = {
  4: "up", 5: "right", 6: "down", 7: "left",
  20: "up", 21: "down", 22: "left", 23: "right",
};

export function dpadDir(id: number): DpadDir | null {
  return DPAD[id] ?? null;
}
