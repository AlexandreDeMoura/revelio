// The Overview prepares Claude Code's slash command. Codex names the same
// installed skill with a dollar sign. Part questions and QA notes stay verbatim.
export function codexPrompt(prompt: string): string {
  return prompt.replace(/^\/map-the-app(?=\s|$)/, "$map-the-app");
}
