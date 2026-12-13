import { useEffect } from "react";
import { recordView } from "./backend.ts";
import { advance, beginView, report, reportDue, tickMs, type View } from "./reading.ts";

/** 지금 보여 주는 읽을거리가 화면에 보인 시간을 읽음 기록에 남긴다. 창이 가려지면 한 번의 보기가 끝난다. */
export function useReadingLog(noteId: string | null) {
  useEffect(() => {
    if (noteId === null) return;
    let view: View | null = null;

    const save = () => {
      if (!view) return;
      const result = report(view, new Date().toISOString());
      view = result.view;
      if (result.record) recordView(result.record).catch(console.error);
    };
    const step = () => {
      if (!view) return;
      view = advance(view, performance.now());
      if (reportDue(view)) save();
    };
    const end = () => {
      if (!view) return;
      view = advance(view, performance.now());
      save();
      view = null;
    };
    const followVisibility = () => {
      if (document.visibilityState !== "visible") end();
      else if (!view) view = beginView(noteId, crypto.randomUUID(), new Date().toISOString(), performance.now());
    };

    followVisibility();
    const timer = setInterval(step, tickMs);
    document.addEventListener("visibilitychange", followVisibility);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", followVisibility);
      end();
    };
  }, [noteId]);
}
