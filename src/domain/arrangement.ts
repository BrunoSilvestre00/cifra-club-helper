import { uid, type Note, type TabEvent, type Technique, type NoteTransition } from "./model";
export type FretPosition = Pick<Note, "course" | "fret">;
export type DraftPosition = FretPosition &
  Partial<Pick<Note, "technique" | "target" | "continuation">>;
export const techniqueTools = {
  none: "Sem técnica",
  slide: "Slide",
  legato: "Hammer-on / Pull-off",
  bend: "Bend",
  harmonic: "Harmônico natural",
  vibrato: "Vibrato",
} as const;
export type TechniqueTool = keyof typeof techniqueTools;
export function toolForTechnique(technique: Technique): TechniqueTool {
  if (technique === "slideUp" || technique === "slideDown") return "slide";
  if (technique === "hammer" || technique === "pull") return "legato";
  return technique;
}
export function techniqueBetween(
  tool: TechniqueTool,
  fret: number,
  target?: number,
): Technique {
  if (tool === "slide" || tool === "legato") {
    if (target === undefined || target === fret) return "none";
    if (tool === "slide") return target > fret ? "slideUp" : "slideDown";
    return target > fret ? "hammer" : "pull";
  }
  return tool;
}
export function noteTransitions(note: DraftPosition): NoteTransition[] {
  if (note.target === undefined || !["hammer", "pull", "slideUp", "slideDown", "bend"].includes(note.technique ?? "none")) return [];
  return [{ technique: note.technique as NoteTransition["technique"], target: note.target }, ...(note.continuation ?? [])];
}
export function withTransitions<T extends DraftPosition>(note: T, steps: NoteTransition[]): T {
  let fret = note.fret;
  const normalized: NoteTransition[] = [];
  for (const step of steps.slice(0, 32)) {
    if (step.target === fret) continue;
    normalized.push({
      technique: techniqueBetween(toolForTechnique(step.technique), fret, step.target) as NoteTransition["technique"],
      target: step.target,
    });
    fret = step.target;
  }
  const { target: _target, continuation: _continuation, ...base } = note;
  return {
    ...base,
    technique: normalized[0]?.technique ?? "none",
    ...(normalized.length ? { target: normalized[0].target } : {}),
    ...(normalized.length > 1 ? { continuation: normalized.slice(1) } : {}),
  } as T;
}
// Each course keeps its own starting position, destination and technique until commit.
export function selectFret(
  positions: DraftPosition[],
  position: FretPosition,
  tool: TechniqueTool,
): DraftPosition[] {
  const current = positions.find((p) => p.course === position.course);
  const other = positions.filter((p) => p.course !== position.course);
  const needsTarget = ["slide", "legato", "bend"].includes(tool);
  let next: DraftPosition | undefined;
  if (needsTarget && current) {
    const steps = noteTransitions(current);
    const from = steps.at(-1)?.target ?? current.fret;
    next = position.fret === from || steps.length >= 32
      ? current
      : withTransitions(current, [...steps, {
          target: position.fret,
          technique: techniqueBetween(tool, from, position.fret) as NoteTransition["technique"],
        }]);
  } else if (
    current?.fret !== position.fret ||
    (current.technique ?? "none") !== tool
  ) {
    next = {
      ...position,
      technique: needsTarget ? "none" : techniqueBetween(tool, position.fret),
    };
  }
  return (next ? [...other, next] : other).sort((a, b) => a.course - b.course);
}
export function selectedEvent(events: TabEvent[], id: string | null) {
  return events.find((e) => e.id === id) ?? events[0];
}
export function eventAfterRemoval(events: TabEvent[], id: string) {
  const index = events.findIndex((e) => e.id === id);
  if (index < 0) return events[0];
  return index > 0 ? events[index - 1] : events[1];
}
export function notesFromPositions(positions: DraftPosition[]): Note[] {
  return positions.map((position) => ({
    id: uid(),
    ...position,
    technique: position.technique ?? "none",
  }));
}
// Returns the event to keep open after a single atomic insertion.
export function addNotes(
  events: TabEvent[],
  notes: Note[],
  selectedId: string | null,
  mode: "sequence" | "simultaneous",
) {
  if (!notes.length) return selectedEvent(events, selectedId)?.id ?? null;
  const current = selectedEvent(events, selectedId);
  if (mode === "simultaneous" && current) {
    const courses = new Set(notes.map((n) => n.course));
    current.notes = [
      ...current.notes.filter((n) => !courses.has(n.course)),
      ...notes,
    ].sort((a, b) => a.course - b.course);
    return current.id;
  }
  const event: TabEvent = { id: uid(), notes, gap: 2, breakBefore: false };
  const index = current
    ? events.findIndex((e) => e.id === current.id) + 1
    : events.length;
  events.splice(index, 0, event);
  return event.id;
}
