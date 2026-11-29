// What `init` writes in `.claude/settings.json` for the package installed in `folder` (from the
// git root, "" or ending with "/"): the Stop hook, the hooks that record what the agent does for
// the Overview in VS Code, and the rule that lets the skills report their progress.
export function installedSettings(folder: string) {
  const binary = `"$(git rev-parse --show-toplevel)/${folder}node_modules/.bin/revelio"`;
  const activity = (matcher?: string) => ({
    ...(matcher && { matcher }),
    hooks: [{ type: "command", command: `${binary} activity 2>/dev/null || true`, async: true }],
  });
  return {
    permissions: { allow: ["Bash(npx revelio-ai progress *)"] },
    hooks: {
      Stop: [{ hooks: [{ type: "command", command: `${binary} stop-hook` }] }],
      UserPromptSubmit: [activity()],
      UserPromptExpansion: [activity()],
      PostToolUse: [activity("Read|Write|Edit|Skill")],
      Notification: [activity("permission_prompt|idle_prompt")],
      StopFailure: [activity()],
      SessionEnd: [activity()],
    },
  };
}
