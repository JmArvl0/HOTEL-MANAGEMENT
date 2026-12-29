"use client";

import { useEffect, useRef, useState } from "react";
import { focusFirstFormError, type FormFieldErrors } from "@/components/ui/form-field-errors";
import { fetchPublic, readResponse } from "@/lib/client-errors";
import { userMessage } from "@/lib/errors";

// Open deep links after hydration so the sheet can portal into the document.
export function useServiceSheet(openInitially: boolean, endpoint: string) {
  const [open, setOpen] = useState(false);
  const [warning,setWarning]=useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [fields, setFields] = useState<FormFieldErrors>({});
  const submitting = useRef(false);
  const retry = useRef<{ signature: string; key: string } | null>(null);

  useEffect(() => {
    if (!openInitially) return;
    const frame = window.requestAnimationFrame(() => setOpen(true));
    return () => window.cancelAnimationFrame(frame);
  }, [openInitially]);

  function clearErrors() {
    setFields({});
    setError("");
  }

  function showFields(form: HTMLFormElement, errors: FormFieldErrors) {
    setFields(errors);
    setError("Please check the highlighted details.");
    focusFirstFormError(form, errors);
  }

  // An uncertain response can be retried safely until the guest changes the draft.
  async function send(form: HTMLFormElement, payload: Record<string, unknown>, revealFields?: (errors: FormFieldErrors) => void) {
    if (submitting.current) return false;
    submitting.current = true;
    setLoading(true);
    clearErrors();
    try {
      const signature = JSON.stringify(payload);
      if (retry.current?.signature !== signature) retry.current = { signature, key: crypto.randomUUID() };
      const response = await fetchPublic(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...payload, idempotencyKey: retry.current.key }),
      });
      const body = await readResponse(response);
      if (!response.ok) {
        if (Object.keys(body.fields ?? {}).length) {
          revealFields?.(body.fields);
          showFields(form, body.fields);
        }
        else setError(userMessage(body.error, "Unable to submit your request."));
        return false;
      }
      setWarning(typeof body.warning==="string"?body.warning:"");
      retry.current = null;
      return true;
    } catch {
      setError("We couldn't confirm this request. Check its current status before sending it again.");
      return false;
    } finally {
      submitting.current = false;
      setLoading(false);
    }
  }

  return { open, setOpen, loading, fields, error, warning, clearErrors, showFields, send };
}
