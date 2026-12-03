import {
  type Lyric,
  type Song,
  type Note,
  type Instrument,
  type Tab,
  type Block,
  defaultSymbols,
  defaultLineWidth,
} from "../domain/model";
import { chars, splitLyric } from "../domain/lyrics";
export function layoutLyric(line: Lyric) {
  const letters = chars(line.text);
  const positions: number[] = [];
  const chords = [...line.chords].sort((a, b) => a.offset - b.offset);
  const placed: { id: string; name: string; column: number; offset: number }[] =
    [];
  let column = 0,
    end = -1,
    lyric = "";
  for (let offset = 0; offset <= letters.length; offset++) {
    for (const chord of chords.filter((c) => c.offset === offset)) {
      const at = Math.max(column, end + 1);
      lyric += " ".repeat(at - column);
      column = at;
      placed.push({ ...chord, column: at });
      end = at + chars(chord.name).length;
    }
    positions[offset] = column;
    if (offset < letters.length) {
      lyric += letters[offset];
      column++;
    }
  }
  let chordText = "";
  for (const c of placed)
    chordText += " ".repeat(c.column - chars(chordText).length) + c.name;
  return { lyric, chordText, placed, positions, expanded: lyric !== line.text };
}
export function lyricLayoutRows(line: Lyric, width = defaultLineWidth) {
  return splitLyric(line).flatMap((part) => {
    const layout = layoutLyric(part);
    const lyric = chars(layout.lyric), chords = chars(layout.chordText);
    const length = Math.max(lyric.length, chords.length);
    const rows: ReturnType<typeof layoutLyric>[] = [];
    let start = 0;
    do {
      let end = Math.min(length, start + width);
      if (end < length) {
        const space = lyric.slice(start, end).lastIndexOf(" ");
        if (space > width / 2) end = start + space + 1;
        const crossing = layout.placed.find(c => c.column < end && c.column + chars(c.name).length > end);
        if (crossing) end = crossing.column;
      }
      const placed = layout.placed.filter(c => c.column >= start && c.column < end)
        .map(c => ({ ...c, column: c.column - start }));
      rows.push({ ...layout, lyric: lyric.slice(start, end).join(""), chordText: chords.slice(start, end).join("").trimEnd(), placed });
      start = end;
    } while (start < length);
    return rows;
  });
}
export function renderLyric(line: Lyric, width = defaultLineWidth): string {
  return lyricLayoutRows(line, width).map(r => r.chordText ? `${r.chordText}\n${r.lyric}` : r.lyric).join("\n");
}
export function renderNote(note: Note, symbols = defaultSymbols) {
  const fret = String(note.fret);
  if (note.technique === "none") return fret;
  if (note.technique === "harmonic")
    return symbols.harmonic === "<>"
      ? `<${fret}>`
      : `${fret}${symbols.harmonic}`;
  const destination = [
    "hammer",
    "pull",
    "slideUp",
    "slideDown",
    "bend",
  ].includes(note.technique)
    ? (note.target ?? "")
    : "";
  return `${fret}${symbols[note.technique]}${destination}` +
    (note.continuation ?? []).map((step) => `${symbols[step.technique]}${step.target}`).join("");
}
export function renderTab(
  tab: Tab,
  instrument: Instrument,
  width = defaultLineWidth,
  symbols = defaultSymbols,
): string {
  const labels = instrument.courses.map((c) => c.label);
  const labelWidth = Math.max(...labels.map((l) => chars(l).length));
  const prefix = labelWidth + 1;
  const groups: string[][] = [];
  let rows = labels.map(() => "--"),
    used = false;
  const flush = () => {
    if (used) groups.push(rows);
    rows = labels.map(() => "--");
    used = false;
  };
  for (const event of tab.events) {
    const cells = labels.map((_, course) => {
      const n = event.notes.find((n) => n.course === course);
      return n ? renderNote(n, symbols) : "";
    });
    const cellWidth = Math.max(1, ...cells.map((c) => chars(c).length));
    const capacity = Math.max(1, width - prefix - 3 - event.gap);
    for (let start = 0; start < cellWidth; start += capacity) {
      const chunk = cells.map(cell => chars(cell).slice(start, start + capacity).join(""));
      const size = Math.min(cellWidth - start, capacity) + event.gap;
      if (((event.breakBefore && start === 0) || start > 0 || prefix + rows[0].length + size + 1 > width) && used)
        flush();
      rows = rows.map((row, i) => row + chunk[i] + "-".repeat(size - chars(chunk[i]).length));
      used = true;
    }
  }
  if (used || !groups.length) groups.push(rows);
  return groups
    .map((group) =>
      group
        .map((row, i) => labels[i].padEnd(labelWidth) + "|" + row + "|")
        .join("\n"),
    )
    .join("\n\n");
}
export function songSegments(song: Song) {
  const segments = song.sections.flatMap((section) =>
    section.blocks.map((block, index) => ({
      section,
      block,
      heading: block.part
        ? block.part === "Introdução"
          ? "Intro"
          : block.part
        : index === 0 && section.name !== "Música"
          ? section.name
          : null,
    })),
  );
  return segments.map((segment, index) => ({
    ...segment,
    heading: segment.heading === segments[index - 1]?.heading
      ? null
      : segment.heading,
  }));
}
export function renderSong(song: Song) {
  return [
    song.key ? `Tom: ${song.key}` : "",
    ...songSegments(song).map(
      ({ block, heading }) =>
        (heading ? `[${heading}]\n\n` : "") + renderBlock(block, song),
    ),
  ]
    .filter(Boolean)
    .join("\n\n");
}
export function renderBlock(block: Block, song: Song): string {
  if (block.kind === "lyrics") return renderLyric(block, song.lineWidth);
  if (block.kind === "tab")
    return renderTab(
      block,
      block.instrument ?? song.instrument,
      song.lineWidth,
      song.symbols,
    );
  return [renderBlock(block.tab, song), renderLyric(block.lyrics, song.lineWidth)]
    .filter((text) => text.trim())
    .join("\n\n");
}
