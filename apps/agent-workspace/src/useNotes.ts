import { useEffect, useState } from "react";
import { loadNotes, onNotesChanged } from "./backend.ts";
import { parseNotes, type Note } from "./notes.ts";

type NotesState = { notes: Note[]; error: string | null; loaded: boolean };

/** 읽을거리 파일을 읽고, 파일이 바뀌거나 창이 다시 보일 때 다시 읽는다. */
export function useNotes(): NotesState {
  const [state, setState] = useState<NotesState>({ notes: [], error: null, loaded: false });

  useEffect(() => {
    let active = true;
    let latestRequest = 0;
    const reload = () => {
      const request = ++latestRequest;
      const isCurrent = () => active && request === latestRequest;
      loadNotes().then(
        (values) => {
          if (isCurrent()) setState({ notes: parseNotes(values), error: null, loaded: true });
        },
        (error) => {
          // 다시 읽기에 실패해도 이미 보여 주던 읽을거리는 그대로 둔다.
          if (isCurrent()) setState((previous) => ({ ...previous, error: String(error), loaded: true }));
        },
      );
    };
    const reloadWhenShown = () => {
      if (document.visibilityState === "visible") reload();
    };

    reload();
    const stopListening = onNotesChanged(reload);
    document.addEventListener("visibilitychange", reloadWhenShown);
    return () => {
      active = false;
      stopListening();
      document.removeEventListener("visibilitychange", reloadWhenShown);
    };
  }, []);

  return state;
}
