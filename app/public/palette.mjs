// The command palette. Decision D2: the docked analyst, plus Cmd/Ctrl+K.
//
// The palette is a small, pure list of things a keyboard can do, so it can be
// tested without a browser and the studio only has to render it. Every command
// names an action the studio already has; the palette invents no capability.

const el = (tag, className, text) => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
};

/**
 * Commands. `run` receives `{ setTick, setLens, toggleAnalyst, openSetup,
 * openReport, loadRun, runs, view, tick, ask }` — the studio's own actions.
 */
export const COMMANDS = Object.freeze([
  {
    id: "day-next",
    label: "Go to the next day",
    keywords: "next forward",
    available: (state) => Boolean(state.view),
    run: (actions) => actions.setTick(actions.tick + 1),
  },
  {
    id: "day-prev",
    label: "Go to the previous day",
    keywords: "back previous",
    available: (state) => Boolean(state.view),
    run: (actions) => actions.setTick(actions.tick - 1),
  },
  {
    id: "day-zero",
    label: "Go back to day 0",
    keywords: "restart start",
    available: (state) => Boolean(state.view),
    run: (actions) => actions.setTick(0),
  },
  {
    id: "day-last",
    label: "Go to the last day",
    keywords: "end latest",
    available: (state) => Boolean(state.view),
    run: (actions) => actions.setTick(Math.max(0, (actions.view?.series?.length || 1) - 1)),
  },
  {
    id: "lens-segments",
    label: "Lens: segments",
    keywords: "view population",
    available: () => true,
    run: (actions) => actions.setLens("segments"),
  },
  {
    id: "lens-flow",
    label: "Lens: flow",
    keywords: "view funnel",
    available: () => true,
    run: (actions) => actions.setLens("flow"),
  },
  {
    id: "lens-network",
    label: "Lens: network",
    keywords: "view ties graph",
    available: (state) => Boolean(state.view?.capabilities?.network),
    unavailable: "This run has no social graph.",
    run: (actions) => actions.setLens("network"),
  },
  {
    id: "present-table",
    label: "Show the numbers instead of the picture",
    keywords: "table accessible data",
    available: () => true,
    run: (actions) => actions.setPresent("table"),
  },
  {
    id: "present-visual",
    label: "Show the picture",
    keywords: "visual canvas",
    available: () => true,
    run: (actions) => actions.setPresent("visual"),
  },
  {
    id: "analyst-toggle",
    label: "Toggle the analyst panel",
    keywords: "dock ask",
    available: () => true,
    run: (actions) => actions.toggleAnalyst(),
  },
  {
    id: "analyst-why",
    label: "Ask the analyst: why did people churn?",
    keywords: "ask question churn",
    available: (state) => Boolean(state.view),
    run: (actions) => actions.ask("Why did people churn?"),
  },
  {
    id: "open-setup",
    label: "Start a new run",
    keywords: "setup new brief",
    available: () => true,
    run: (actions) => actions.openSetup(),
  },
  {
    id: "open-report",
    label: "Open the report",
    keywords: "print export",
    available: (state) => Boolean(state.view),
    run: (actions) => actions.openReport(),
  },
]);

/** Ranks commands by how well their label and keywords match what was typed. */
export function filterCommands(query, commands = COMMANDS, limit = 8) {
  const text = String(query || "").trim().toLowerCase();
  if (!text) return commands.slice(0, limit).map((command) => ({ command, score: 0 }));
  const scored = [];
  for (const command of commands) {
    const label = command.label.toLowerCase();
    const haystack = `${label} ${command.keywords || ""} ${command.id}`;
    if (!haystack.includes(text)) continue;
    // A prefix on the label beats a hit in the keywords, which beats the middle.
    const score = label.startsWith(text) ? 3 : label.includes(text) ? 2 : 1;
    scored.push({ command, score });
  }
  return scored.sort((a, b) => b.score - a.score || a.command.label.localeCompare(b.command.label)).slice(0, limit);
}

/**
 * Renders the list. Returns the nodes and the ids that are available, so the
 * studio can move the selection without re-deriving anything.
 */
export function renderPalette({ query = "", selected = 0, state = {} } = {}) {
  const node = el("ul", "palette-list");
  node.setAttribute("role", "listbox");
  const matches = filterCommands(query);
  const commands = [];
  matches.forEach(({ command }, index) => {
    const available = command.available ? command.available(state) : true;
    const item = el("li", `palette-item${index === selected ? " selected" : ""}${available ? "" : " unavailable"}`);
    item.setAttribute("role", "option");
    item.setAttribute("aria-selected", String(index === selected));
    item.setAttribute("aria-disabled", String(!available));
    item.dataset.command = command.id;
    item.dataset.index = String(index);
    item.append(el("span", "palette-label", command.label));
    if (!available && command.unavailable) item.append(el("small", "palette-note", command.unavailable));
    node.append(item);
    commands.push({ ...command, available });
  });
  return { node, commands, selected: Math.min(selected, Math.max(0, commands.length - 1)) };
}

/** Runs a command by id, refusing one the current run cannot support. */
export function runCommand(id, { state = {}, actions = {} } = {}) {
  const command = COMMANDS.find((entry) => entry.id === id);
  if (!command) return { ok: false, reason: `unknown command ${id}` };
  if (command.available && !command.available(state)) return { ok: false, reason: command.unavailable || "not available for this run" };
  command.run(actions);
  return { ok: true, id };
}
