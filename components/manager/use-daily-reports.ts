"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useInitialLoad } from "@/hooks/use-initial-load";
import { fetchPublic, readResponse } from "@/lib/client-errors";
import { userMessage } from "@/lib/errors";
import { indexReports, type ReportDecision, type ReportDocument, type ReportEntry } from "@/lib/daily-report-history";

const endpoint = "/api/front-desk/reports";

type Selection =
  | { place: "day"; date: string; supersedes?: string }
  | { place: "day" | "history"; row: ReportEntry };

type ReadState = { target: Selection; document?: ReportDocument; error?: string };

export function useDailyReports() {
  const [rows, setRows] = useState<ReportEntry[] | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState<{ message: string; warning?: boolean }>();
  const [active, setActive] = useState<ReadState>();
  const [decision, setDecision] = useState<ReportDecision>();
  const reading = useRef<AbortController | null>(null);
  const refreshing = useRef<AbortController | null>(null);
  const index = useMemo(() => indexReports(rows ?? []), [rows]);

  const close = useCallback(() => {
    reading.current?.abort();
    setActive(undefined);
    setDecision(undefined);
  }, []);

  const load = useCallback(async (signal: AbortSignal) => {
    try {
      const response = await fetchPublic(endpoint + "?view=index", { cache: "no-store", signal });
      const body = await readResponse(response);
      if (signal.aborted) return;
      if (!response.ok || !Array.isArray(body.data?.rows)) throw new Error(body.error);
      setRows(body.data.rows);
      setError("");
    } catch (cause) {
      if (!signal.aborted) setError(userMessage(cause, "Unable to load report history."));
    }
  }, []);
  useInitialLoad(load);
  useEffect(() => () => {
    reading.current?.abort();
    refreshing.current?.abort();
  }, []);

  function refresh() {
    close();
    setRows(null);
    setError("");
    refreshing.current?.abort();
    refreshing.current = new AbortController();
    void load(refreshing.current.signal);
  }

  async function open(target: Selection, preserveNotice = false) {
    close();
    if (!preserveNotice) setNotice(undefined);
    const controller = new AbortController();
    reading.current = controller;
    setActive({ target });
    const { signal } = controller;
    const query = "row" in target ? "record=" + encodeURIComponent(target.row.id) : "date=" + target.date;
    try {
      const response = await fetchPublic(endpoint + "?" + query, { cache: "no-store", signal });
      const body = await readResponse(response);
      if (signal.aborted) return;
      if (!response.ok) throw new Error(body.error);
      if ("row" in target) {
        const { row } = target;
        if (body.data?.id !== row.id || body.data.version !== row.version || body.data.snapshot?.reportDate !== row.report_date) {
          setActive({ target, error: "This report changed. Refresh history before reviewing it." });
          return;
        }
        setActive({ target, document: { row, snapshot: body.data.snapshot } });
      } else {
        if (body.data?.reportDate !== target.date) {
          setActive({ target, error: "The preview date does not match your selection. Generate a new preview." });
          return;
        }
        setActive({ target, document: { snapshot: body.data, supersedes: target.supersedes } });
      }
    } catch (cause) {
      if (!signal.aborted) setActive({ target, error: userMessage(cause, "Could not open this report. Please try again.") });
    }
  }

  async function save(note: string) {
    if (!active?.document || !decision) return;
    const { row, snapshot, supersedes } = active.document;
    const url = row ? endpoint + "/" + row.id + "/review" : endpoint;
    const payload = row ? { decision, note, version: row.version }
      : { reportDate: snapshot.reportDate, previewVersion: snapshot.previewVersion, supersedes };
    const response = await fetchPublic(url, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload),
    });
    const body = await readResponse(response);
    if (!response.ok) {
      if (response.status === 409 || body.outcome === "unknown" || response.status >= 500) {
        setNotice({ warning: true, message: response.status === 409 ? userMessage(body.error, "This report changed. Review the latest history before continuing.")
          : "Could not confirm the update. Check report history before retrying." });
        refresh();
        return;
      }
      throw new Error(body.error);
    }
    setNotice({ message: row ? (decision === "acknowledge" ? "Report acknowledged." : "Report returned to Front Desk.")
      : supersedes ? "Revised report submitted to the Manager." : "Report submitted to the Manager." });
    refresh();
  }
  return { rows, index, active, error, notice, setNotice, decision, setDecision, refresh, open, close, save };
}
