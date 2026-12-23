/** Copies text, also where the browser blocks the Clipboard API, such as an embedded one.
 * `place` holds the short-lived field: inside a dialog it must be in the dialog, which keeps the focus. */
export async function copyText(text: string, place: HTMLElement | null = document.body): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const focused = document.activeElement as HTMLElement | null;
    const field = document.createElement("textarea");
    field.value = text;
    field.readOnly = true;
    field.setAttribute("aria-hidden", "true");
    field.style.cssText = "position:fixed;top:0;left:0;width:1px;height:1px;opacity:0;font-size:16px";
    (place ?? document.body).append(field);
    try {
      field.focus();
      field.select();
      return document.execCommand("copy");
    } catch {
      return false;
    } finally {
      field.remove();
      focused?.focus();
    }
  }
}
