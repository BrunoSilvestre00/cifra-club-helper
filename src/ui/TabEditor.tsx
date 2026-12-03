import { useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Plus,
  Trash2,
  Pause,
  CornerDownLeft,
  Undo2,
} from "lucide-react";
import {
  uid,
  type Tab,
  type Technique,
  type Note,
  type TabEvent,
} from "../domain/model";
import { renderNote, renderTab } from "../render/text";
import {
  selectFret,
  techniqueTools,
  toolForTechnique,
  techniqueBetween,
  noteTransitions,
  withTransitions,
  selectedEvent,
  eventAfterRemoval,
  notesFromPositions,
  addNotes,
  type DraftPosition,
  type TechniqueTool,
} from "../domain/arrangement";
import { useEditor } from "../store/editor";

const targeted = (t: Technique) =>
  ["hammer", "pull", "slideUp", "slideDown", "bend"].includes(t);
export default function TabEditor({ tab }: { tab: Tab }) {
  const { song, updateBlock } = useEditor();
  const instrument = tab.instrument ?? song.instrument;
  const [selected, setSelected] = useState<string | null>(
      tab.events[0]?.id ?? null,
    ),
    [noteId, setNoteId] = useState<string | null>(null);
  const [draft, setDraft] = useState<DraftPosition[]>([]);
  const positions = draft.filter((p) => p.course < instrument.courses.length);
  const [mode, setMode] = useState<"sequence" | "simultaneous">("sequence"),
    [technique, setTechnique] = useState<TechniqueTool>("none"),
    [startFret, setStartFret] = useState(0);
  const visibleFretCount = Math.min(20, 37 - startFret);
  const [feedback, setFeedback] = useState(
    "Selecione as posições no braço e clique em Adicionar ou pressione Enter.",
  );
  const event = selectedEvent(tab.events, selected),
    note = event?.notes.find((n) => n.id === noteId) ?? event?.notes[0];
  const mutate = (fn: (events: TabEvent[]) => void) =>
    updateBlock(tab.id, (b) => {
      if (b.kind === "tab") fn(b.events);
    });
  const commit = () => {
    if (!positions.length) return;
    const notes = notesFromPositions(positions);
    let next: string | null = null;
    mutate((events) => {
      next = addNotes(events, notes, event?.id ?? null, mode);
    });
    setSelected(next);
    setNoteId(notes[0].id);
    setDraft([]);
    setTechnique("none");
    setFeedback(
      `${notes.length === 1 ? "Nota adicionada" : `${notes.length} notas adicionadas juntas`}${mode === "simultaneous" && event ? " ao evento selecionado" : " em um novo evento"}.`,
    );
  };
  const changeNote = (patch: Partial<Note>) => {
    if (!event || !note) return;
    mutate((events) => {
      const ev = events.find((e) => e.id === event.id)!;
      const n = ev.notes.find((n) => n.id === note.id)!;
      if (
        patch.course !== undefined &&
        ev.notes.some(
          (other) => other.id !== n.id && other.course === patch.course,
        )
      )
        return;
      Object.assign(n, patch);
      const corrected = targeted(n.technique)
        ? withTransitions(n, noteTransitions(n))
        : { ...n, target: undefined, continuation: undefined };
      delete n.target;
      delete n.continuation;
      Object.assign(n, corrected);
    });
  };
  const move = (direction: number) => {
    if (!event) return;
    mutate((events) => {
      const index = events.findIndex((e) => e.id === event.id),
        to = index + direction;
      if (to >= 0 && to < events.length) {
        events.splice(index, 1);
        events.splice(to, 0, event);
      }
    });
  };
  return (
    <div
      className="tab-editor"
      onKeyDown={(e) => {
        if (
          e.key !== "Enter" ||
          e.nativeEvent.isComposing ||
          e.ctrlKey ||
          e.metaKey ||
          e.altKey ||
          e.shiftKey
        )
          return;
        if (!(e.target instanceof Element) || !e.target.closest("button.fret"))
          return;
        e.preventDefault();
        e.stopPropagation();
        if (!e.repeat) commit();
      }}
    >
      <div className="tab-toolbar">
        <div className="segmented">
          <button
            className={mode === "sequence" ? "active" : ""}
            onClick={() => setMode("sequence")}
          >
            Novo evento
          </button>
          <button
            className={mode === "simultaneous" ? "active" : ""}
            onClick={() => setMode("simultaneous")}
          >
            No evento selecionado
          </button>
        </div>
      </div>
      <div className="technique-tags" role="group" aria-label="Técnica para novas notas">
        {(Object.entries(techniqueTools) as [TechniqueTool, string][]).map(([key, label]) => (
          <button
            key={key}
            className="technique-tag"
            aria-pressed={technique === key}
            onClick={() => setTechnique(key)}
          >
            {label}
          </button>
        ))}
      </div>
      <p className="technique-help" aria-live="polite">
        {["slide", "legato", "bend"].includes(technique)
          ? "Clique nas próximas casas de cada corda para encadear as técnicas, por exemplo 7 → 8 → 7. Sem posição inicial? O primeiro clique define o início."
          : "Selecione as posições iniciais. Para ligar casas, escolha Slide ou Hammer-on / Pull-off e clique no destino de cada corda."}
        {" "}Só Adicionar ou Enter confirma as notas.
      </p>
      <div className="fretboard-scroll">
        <div
          className="fretboard"
          style={{
            gridTemplateColumns: `42px repeat(${visibleFretCount}, minmax(40px, 1fr))`,
            minWidth: 42 + visibleFretCount * 40,
          }}
        >
          <div className="fret-label">Casa</div>
          {Array.from({ length: visibleFretCount }, (_, i) => (
            <div className="fret-label" key={i}>
              {i + startFret}
            </div>
          ))}
          {instrument.courses.map((course, c) => (
            <div className="fret-row" key={c}>
              <div className="string-label" title={course.pitches.join(" + ")}>
                {course.label}
                <small>{c + 1}</small>
              </div>
              {Array.from({ length: visibleFretCount }, (_, i) => {
                const fret = i + startFret;
                const existing = event?.notes.some(
                  (n) => n.course === c && n.fret === fret,
                );
                const active = positions.some(
                  (p) => p.course === c && p.fret === fret,
                );
                const destination = positions.some(
                  (p) => p.course === c && noteTransitions(p).some(step => step.target === fret),
                );
                return (
                  <button
                    key={i}
                    className={
                      "fret " +
                      (course.pitches.length === 2 ? "double " : "") +
                      (active ? "selected" : destination ? "destination" : existing ? "existing" : "")
                    }
                    style={
                      {
                        "--string-weight": `${1 + c * 0.35}px`,
                      } as React.CSSProperties
                    }
                    aria-label={`${course.pitches.length === 2 ? "Ordem" : "Corda"} ${c + 1} ${course.label}, casa ${fret}`}
                    aria-pressed={active || destination}
                    onClick={() =>
                      setDraft((current) =>
                        selectFret(current, { course: c, fret }, technique),
                      )
                    }
                  >
                    <span>
                      {active || destination || existing ? fret : fret === 0 ? "0" : ""}
                    </span>
                  </button>
                );
              })}
            </div>
          ))}
          <div className="fretboard-markers" aria-hidden="true">
            {Array.from({ length: visibleFretCount }, (_, i) => {
              const fret = i + startFret;
              return [3, 5, 7, 9, 12, 15, 17].includes(fret) ? (
                <i
                  className="fretboard-marker"
                  key={fret}
                  style={{ gridColumn: i + 2 }}
                />
              ) : null;
            })}
          </div>
        </div>
      </div>
      <div className="fret-selection">
        <div className="fret-selection-notes">
          <strong>
            {positions.length
              ? `${positions.length} ${positions.length === 1 ? "posição selecionada" : "posições selecionadas"}`
              : "Selecione uma ou mais posições"}
          </strong>
          <span>
            {positions
              .map(
                (p) =>
                  `${p.course + 1}ª ${instrument.courses[p.course].label} · ${renderNote({ ...p, id: "draft", technique: p.technique ?? "none" }, song.symbols)}`,
              )
              .join("  +  ") ||
              "Uma posição por corda. Clique novamente para desmarcar."}
          </span>
          {positions.filter(p => noteTransitions(p).length).map(p => (
            <button
              key={p.course}
              className="text-button"
              title={`Desfazer última ligação da ${p.course + 1}ª corda`}
              onClick={() => setDraft(current => current.map(item => item.course === p.course
                ? withTransitions(item, noteTransitions(item).slice(0, -1))
                : item))}
            >
              <Undo2 size={13} />
              Desfazer última ligação · {p.course + 1}ª corda
            </button>
          ))}
        </div>
        <button
          className="text-button"
          disabled={!positions.length}
          onClick={() => {
            setDraft([]);
            setTechnique("none");
          }}
        >
          Limpar
        </button>
        <button
          className="primary add-fret-selection"
          disabled={!positions.length}
          onClick={commit}
        >
          <Plus size={15} />
          Adicionar <kbd>Enter</kbd>
        </button>
      </div>
      <div className="fret-caption">
        <span>
          Agudas acima · {instrument.courses.length}{" "}
          {instrument.courses.some((c) => c.pitches.length === 2)
            ? "ordens"
            : "cordas"}{" "}
          · {instrument.courses.reduce((n, c) => n + c.pitches.length, 0)}{" "}
          cordas físicas
        </span>
        <label>
          Casas{" "}
          <select
            aria-label="Faixa de casas"
            value={startFret}
            onChange={(e) => setStartFret(Number(e.target.value))}
          >
            {[0, 19].map((n) => (
              <option key={n} value={n}>
                {n}–{Math.min(n + 19, 36)}
              </option>
            ))}
          </select>
        </label>
      </div>
      <p className="inline-note" aria-live="polite">
        {mode === "simultaneous"
          ? "As posições serão acrescentadas ao evento selecionado ao confirmar. "
          : ""}
        {feedback}
      </p>
      <div className="sequence-head">
        <span className="eyebrow">SEQUÊNCIA DE EVENTOS</span>
        <button
          className="small-button"
          onClick={() => {
            const ev: TabEvent = {
              id: uid(),
              notes: [],
              gap: 3,
              breakBefore: false,
            };
            mutate((events) => {
              const i = events.findIndex((e) => e.id === event?.id);
              events.splice(i < 0 ? events.length : i + 1, 0, ev);
            });
            setSelected(ev.id);
            setNoteId(null);
          }}
        >
          <Pause size={13} />
          Pausa
        </button>
        <button
          className="small-button"
          onClick={() => {
            const last = tab.events.at(-1);
            setSelected(last?.id ?? null);
            setNoteId(last?.notes[0]?.id ?? null);
            setMode("sequence");
            setFeedback("A próxima nota será inserida no fim da sequência.");
          }}
        >
          <Plus size={13} />
          No fim
        </button>
      </div>
      <div className="event-list">
        {tab.events.length === 0 && (
          <div className="empty-sequence">Sua frase começa no braço acima.</div>
        )}
        {tab.events.map((ev, i) => (
          <button
            className={"event " + (event?.id === ev.id ? "selected" : "")}
            aria-pressed={event?.id === ev.id}
            key={ev.id}
            onClick={() => {
              setSelected(ev.id);
              setNoteId(ev.notes[0]?.id ?? null);
            }}
          >
            <small>
              {String(i + 1).padStart(2, "0")}
              {ev.breakBefore && " ↵"}
            </small>
            <span>
              {ev.notes.length
                ? ev.notes.map((n) => renderNote(n, song.symbols)).join(" · ")
                : "—"}
            </span>
            <small>
              {ev.notes.length > 1
                ? `${ev.notes.length} notas`
                : ev.notes.length
                  ? instrument.courses[ev.notes[0].course]?.label
                  : "Pausa"}
            </small>
          </button>
        ))}
      </div>
      {event && (
        <div className="event-inspector">
          <div className="inspector-heading">
            <strong>
              Evento {tab.events.findIndex((e) => e.id === event.id) + 1}
            </strong>
            <button
              className="icon-button"
              title="Mover evento para a esquerda"
              disabled={tab.events[0].id === event.id}
              onClick={() => move(-1)}
            >
              <ArrowLeft size={15} />
            </button>
            <button
              className="icon-button"
              title="Mover evento para a direita"
              disabled={tab.events.at(-1)?.id === event.id}
              onClick={() => move(1)}
            >
              <ArrowRight size={15} />
            </button>
            <button
              className="icon-button danger"
              title="Excluir evento"
              onClick={() => {
                const next = eventAfterRemoval(tab.events, event.id);
                mutate((events) => {
                  const i = events.findIndex((e) => e.id === event.id);
                  events.splice(i, 1);
                });
                setSelected(next?.id ?? null);
                setNoteId(next?.notes[0]?.id ?? null);
              }}
            >
              <Trash2 size={15} />
            </button>
          </div>
          <div className="inspector-fields">
            <label>
              Espaço após
              <input
                aria-label="Espaçamento do evento"
                type="number"
                min={1}
                max={16}
                value={event.gap}
                onChange={(e) => {
                  const gap = Number(e.target.value);
                  if (Number.isInteger(gap) && gap >= 1 && gap <= 16)
                    mutate((events) => {
                      events.find((ev) => ev.id === event.id)!.gap = gap;
                    });
                }}
              />
            </label>
            <label className="checkbox-label">
              <input
                type="checkbox"
                checked={event.breakBefore}
                onChange={(e) =>
                  mutate((events) => {
                    events.find((ev) => ev.id === event.id)!.breakBefore =
                      e.target.checked;
                  })
                }
              />
              <CornerDownLeft size={14} />
              Nova frase
            </label>
            {event.notes.length > 0 && (
              <label>
                Nota
                <select
                  aria-label="Selecionar nota do evento"
                  value={note?.id ?? ""}
                  onChange={(e) => setNoteId(e.target.value)}
                >
                  {event.notes.map((n) => (
                    <option value={n.id} key={n.id}>
                      {instrument.courses[n.course]?.label} ·{" "}
                      {renderNote(n, song.symbols)}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {note && (
              <>
                <label>
                  Corda / ordem
                  <select
                    aria-label="Corda da nota selecionada"
                    value={note.course}
                    onChange={(e) =>
                      changeNote({ course: Number(e.target.value) })
                    }
                  >
                    {instrument.courses.map((c, i) => (
                      <option
                        key={i}
                        value={i}
                        disabled={event.notes.some(
                          (n) => n.id !== note.id && n.course === i,
                        )}
                      >
                        {i + 1} · {c.label}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Casa
                  <input
                    aria-label="Casa da nota selecionada"
                    type="number"
                    min={0}
                    max={36}
                    value={note.fret}
                    onChange={(e) => {
                      const fret = Number(e.target.value);
                      if (Number.isInteger(fret) && fret >= 0 && fret <= 36)
                        changeNote({ fret });
                    }}
                  />
                </label>
                <label>
                  Técnica
                  <select
                    aria-label="Técnica da nota selecionada"
                    value={toolForTechnique(note.technique)}
                    onChange={(e) => {
                      const tool = e.target.value as TechniqueTool;
                      const target = note.target ?? (note.fret === 36 ? 35 : note.fret + 1);
                      const t = techniqueBetween(tool, note.fret, target);
                      changeNote({
                        technique: t,
                        target: targeted(t)
                          ? target
                          : undefined,
                      });
                    }}
                  >
                    {Object.entries(techniqueTools).map(([key, label]) => (
                      <option key={key} value={key}>
                        {label}
                      </option>
                    ))}
                  </select>
                </label>
                {targeted(note.technique) && (
                  <label>
                    Destino
                    <input
                      aria-label="Casa destino da nota selecionada"
                      type="number"
                      min={0}
                      max={36}
                      value={note.target ?? 0}
                      onChange={(e) => {
                        const target = Number(e.target.value);
                        if (
                          Number.isInteger(target) &&
                          target >= 0 &&
                          target <= 36
                        )
                          changeNote({ target });
                      }}
                    />
                  </label>
                )}
                {note.continuation?.map((step, index) => (
                  <label key={index}>
                    Ligação {index + 2} · {step.technique === "hammer" ? "Hammer-on" : step.technique === "pull" ? "Pull-off" : step.technique.startsWith("slide") ? "Slide" : "Bend"}
                    <input
                      aria-label={`Destino da ligação ${index + 2}`}
                      type="number"
                      min={0}
                      max={36}
                      value={step.target}
                      onChange={e => {
                        const target = Number(e.target.value);
                        if (!Number.isInteger(target) || target < 0 || target > 36) return;
                        const steps = noteTransitions(note).map((value, i) => i === index + 1 ? { ...value, target } : value);
                        const next = withTransitions(note, steps);
                        changeNote({ technique: next.technique, target: next.target, continuation: next.continuation });
                      }}
                    />
                  </label>
                ))}
                {!!note.continuation?.length && (
                  <button className="small-button" onClick={() => {
                    const next = withTransitions(note, noteTransitions(note).slice(0, -1));
                    changeNote({ technique: next.technique, target: next.target, continuation: next.continuation });
                  }}>
                    <Undo2 size={13} /> Remover última ligação
                  </button>
                )}
                <button
                  className="small-button danger"
                  onClick={() => {
                    mutate((events) => {
                      const ev = events.find((e) => e.id === event.id)!;
                      ev.notes = ev.notes.filter((n) => n.id !== note.id);
                    });
                    setNoteId(null);
                  }}
                >
                  <Trash2 size={13} />
                  Nota
                </button>
              </>
            )}
          </div>
        </div>
      )}
      <pre className="tab-output" aria-label="Tablatura ASCII">
        {renderTab(tab, instrument, song.lineWidth, song.symbols)}
      </pre>
    </div>
  );
}
