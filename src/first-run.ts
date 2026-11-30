// What a Builder is offered right after init, before the first mapping.
export type FirstRun = {
  where: string;
  view: string;
  ask: ((question: string) => Promise<string>) | undefined;
  claudeOnPath: boolean;
  codexOnPath: boolean;
  mapped: boolean;
  print: (text: string) => void;
  openClaude: () => void;
  openCodex: () => void;
};

const guide = "https://github.com/AlexandreDeMoura/revelio/tree/main/docs";

export async function offerToMap({ where, view, ask, claudeOnPath, codexOnPath, mapped, print, openClaude, openCodex }: FirstRun): Promise<void> {
  if (ask && !mapped && (claudeOnPath || codexOnPath)) {
    const both = claudeOnPath && codexOnPath;
    const question = both ? "Map the app now with Claude Code or Codex? (claude/codex/n, default claude)"
      : `Map the app now in ${codexOnPath ? "Codex" : "Claude Code"}? (Y/n)`;
    const answer = (await ask(`\n? ${question} `)).trim().toLowerCase();
    if (both && answer === "codex") return openCodex();
    if ((both && answer === "claude") || ["", "y", "yes"].includes(answer)) {
      return claudeOnPath ? openClaude() : openCodex();
    }
  }
  print(
    `\nNext: open Codex ${where} and type $map-the-app, or use /map-the-app in Claude Code.\n` +
      `Then: ${view}, to read what it writes.   Guide: ${guide}`,
  );
}
