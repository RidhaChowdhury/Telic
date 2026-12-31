/** Which flow to start next, so that the browsers finish at about the same time. */

/** A flow's length as far as it can be told before it runs: the commands it holds, in step files too. */
export const size = (flow) => {
  const count = (commands) => commands.reduce((n, c) => n + 1 + (c.skip ? 0 : count(c.commands ?? c.flow?.commands ?? [])), 0);
  return count(flow.commands);
};

/**
 * The names, the one with the most still waiting behind it first. A flow that starts with what another left cannot
 * start before it, so a chain of them is as long as all of it.
 * @param before name => the flow it starts after, or null
 */
export function longestFirst(names, before, length) {
  const known = new Map();
  const chain = (name) => {
    if (!known.has(name)) known.set(name, length(name) + Math.max(0, ...names.filter((n) => before(n) === name).map(chain)));
    return known.get(name);
  };
  return [...names].sort((a, b) => chain(b) - chain(a));
}
