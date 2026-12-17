// #146 : l'onglet Serveurs montre les salons vocaux ET textuels d'un serveur. Le
// backend les donne en deux listes, déjà triées et masquées selon les mêmes
// réglages ; un serveur peut n'être que dans l'une des deux.
export function mergeGuilds<T extends { id: string }, V extends { id: string; channels: C[] }, C>(text: T[], voice: V[]): (T & { voice: C[] })[] {
  const byId = new Map(voice.map((g) => [g.id, g]));
  const out: any[] = text.map((g) => ({ ...g, voice: byId.get(g.id)?.channels ?? [] }));
  const known = new Set(text.map((g) => g.id));
  // Serveur sans salon textuel : replacé juste après celui qui le précède côté vocal.
  let after: string | null = null;
  for (const g of voice) {
    if (!known.has(g.id)) {
      const at = after === null ? 0 : out.findIndex((o) => o.id === after) + 1;
      out.splice(at, 0, { ...g, channels: [], voice: g.channels });
    }
    after = g.id;
  }
  return out;
}
