export type OrganizationRole = "Manager" | "Director" | "VP" | "Chief Executive Orchestrator (C.E.O.)";

/** Cycles collapse into one layer; only active, explicit outgoing links count. */
export function organizationRoles(members: readonly { id: string; memberIds?: readonly string[] }[]): Map<string, OrganizationRole | undefined> {
  const graph = new Map(members.map(member => [member.id, new Set(member.memberIds ?? [])]));
  const indexes = new Map<string, number>();
  const low = new Map<string, number>();
  const stack: string[] = [];
  const onStack = new Set<string>();
  const groups: string[][] = [];
  let index = 0;
  const visit = (id: string) => {
    indexes.set(id, index);
    low.set(id, index++);
    stack.push(id);
    onStack.add(id);
    for (const target of graph.get(id)!) {
      if (!graph.has(target)) continue;
      if (!indexes.has(target)) {
        visit(target);
        low.set(id, Math.min(low.get(id)!, low.get(target)!));
      } else if (onStack.has(target)) low.set(id, Math.min(low.get(id)!, indexes.get(target)!));
    }
    if (low.get(id) !== indexes.get(id)) return;
    const group: string[] = [];
    let node: string;
    do {
      node = stack.pop()!;
      onStack.delete(node);
      group.push(node);
    } while (node !== id);
    groups.push(group);
  };
  for (const id of graph.keys()) if (!indexes.has(id)) visit(id);
  const groupOf = new Map(groups.flatMap((group, i) => group.map(id => [id, i] as const)));
  const edges = groups.map(() => new Set<number>());
  for (const [id, targets] of graph) for (const target of targets) {
    const from = groupOf.get(id)!, to = groupOf.get(target);
    if (to !== undefined && from !== to) edges[from].add(to);
  }
  const levels = new Map<number, number>();
  const depth = (group: number): number => {
    const cached = levels.get(group);
    if (cached !== undefined) return cached;
    const cycle = groups[group].length > 1 || graph.get(groups[group][0])!.has(groups[group][0]);
    const value = Math.max(cycle ? 1 : 0, ...[...edges[group]].map(next => 1 + depth(next)));
    levels.set(group, value);
    return value;
  };
  const labels: OrganizationRole[] = ["Manager", "Director", "VP", "Chief Executive Orchestrator (C.E.O.)"];
  return new Map(members.map(member => {
    const level = depth(groupOf.get(member.id)!);
    return [member.id, level ? labels[Math.min(level, 4) - 1] : undefined];
  }));
}
