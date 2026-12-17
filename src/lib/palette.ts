export interface Command {
  id: string;
  label: string;
  /** Small gray text on the right: where it goes. */
  hint: string;
  run: () => void;
}

const fold = (text: string) => text.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/** Commands whose label contains every word typed, those that start with the first word first. */
export function filterCommands(commands: Command[], query: string, limit = 8): Command[] {
  const words = fold(query).split(/\s+/).filter(Boolean);
  if (words.length === 0) return commands.slice(0, limit);
  return commands
    .map((command, index) => ({ command, index, label: fold(command.label) }))
    .filter(({ label }) => words.every((w) => label.includes(w)))
    .sort(
      (a, b) =>
        Number(b.label.startsWith(words[0])) - Number(a.label.startsWith(words[0])) ||
        a.index - b.index,
    )
    .slice(0, limit)
    .map(({ command }) => command);
}
