"use client";

import { createContext, Fragment, ReactNode, useContext, useEffect, useId, useRef, useCallback, useLayoutEffect, useState } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";

let activeModalCount = 0;
let originalBodyOverflow = "";
let originalHtmlOverflow = "";

function lockBodyScroll() {
  if (typeof document === "undefined") return;
  if (activeModalCount === 0) {
    originalBodyOverflow = document.body.style.overflow;
    originalHtmlOverflow = document.documentElement.style.overflow;
    document.body.style.overflow = "hidden";
    document.documentElement.style.overflow = "hidden";
    document.body.classList.add("haven-modal-open");
    document.documentElement.classList.add("haven-modal-open");
  }
  activeModalCount++;
}

function unlockBodyScroll() {
  if (typeof document === "undefined") return;
  activeModalCount = Math.max(0, activeModalCount - 1);
  if (activeModalCount === 0) {
    document.body.style.overflow = originalBodyOverflow;
    document.documentElement.style.overflow = originalHtmlOverflow;
    document.body.classList.remove("haven-modal-open");
    document.documentElement.classList.remove("haven-modal-open");
  }
}

export function resetModalScrollLockForTesting() {
  activeModalCount = 0;
  if (typeof document !== "undefined") {
    document.body.style.overflow = "";
    document.documentElement.style.overflow = "";
    document.body.classList.remove("haven-modal-open");
    document.documentElement.classList.remove("haven-modal-open");
  }
}

type Field = HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement;

function fieldValue(field: Field) {
  if (field instanceof HTMLInputElement && (field.type === "checkbox" || field.type === "radio")) return String(field.checked);
  return field.value;
}

/** A form field whose value would be lost on close. Search boxes only filter what is shown. */
function losableField(target: EventTarget): Field | null {
  return (target instanceof HTMLInputElement && target.type !== "search")
    || target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement ? target : null;
}

export interface ModalProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  /** Optional status or context beside the title. */
  titleSuffix?: ReactNode;
  description?: string;
  children: ReactNode;
  size?: "sm" | "md" | "lg" | "xl" | "full";
  /** Optional brand artwork kept in the non-scrolling header. */
  headerBrand?: ReactNode;
  showCloseButton?: boolean;
  closeOnOverlayClick?: boolean;
  closeOnEscape?: boolean;
  /**
   * Ask before the X, Escape or an outside click throws away what was typed.
   * Turn it off only where the dialog keeps the input or asks by itself.
   */
  confirmDiscard?: boolean;
  /** There is something to lose that the dialog cannot see, such as fields from an earlier step. */
  unsaved?: boolean;
  disableFocusTrap?: boolean;
  initialFocusRef?: React.RefObject<HTMLElement | null>;
  returnFocusRef?: React.RefObject<HTMLElement | null>;
  className?: string;
  footer?: ReactNode;
  /** Give a scrollable, read-only body a keyboard stop when it has no controls. */
  focusableBody?: boolean;
  /** A live result beside the form on a desktop and under it on a phone. */
  aside?: ReactNode;
  /**
   * Render at document.body via a portal. Defaults to true across the system so all
   * dialogs dim the full viewport (including header, sidebar, and navbars) without
   * being trapped inside ancestor transformed/filtered containers or layout bounds.
   */
  portal?: boolean;
}

const CloseContext = createContext<() => void>(() => {});
/** The Close button of a footer. Like the X, it asks before changes are lost. */
export function ModalCloseButton({ disabled, children = "Close" }: { disabled?: boolean; children?: ReactNode }) {
  const close = useContext(CloseContext);
  return <button type="button" className="btn btn-soft" disabled={disabled} onClick={close}>{children}</button>;
}

export function Modal({
  isOpen,
  onClose,
  title,
  titleSuffix,
  description,
  children,
  size = "md",
  headerBrand,
  showCloseButton = true,
  closeOnOverlayClick = true,
  closeOnEscape = true,
  confirmDiscard = true,
  unsaved = false,
  disableFocusTrap = false,
  initialFocusRef,
  returnFocusRef,
  className = "",
  focusableBody = false,
  footer,
  aside,
  portal = true,
}: ModalProps) {
  const hostRef = useRef<HTMLSpanElement>(null);
  const modalRef = useRef<HTMLDivElement>(null);
  const previousActiveElement = useRef<HTMLElement | null>(null);
  const [shellClass, setShellClass] = useState("");
  const generatedId = useId();
  const titleId = `modal-title-${generatedId}`;

  // Portal sizing depends on the host theme. Apply it before the first paint
  // so a staff sheet never appears at the default dialog size.
  useLayoutEffect(() => {
    const host = hostRef.current;
    const app = host
      ? host.closest(".app-shell")
      : typeof document !== "undefined" ? document.querySelector(".app-shell") : null;
    const isCustomer = host
      ? Boolean(host.closest(".customer-shell"))
      : typeof document !== "undefined" && Boolean(document.querySelector(".customer-shell"));
    const classes = [app ? "app-shell" : "", app?.classList.contains("housekeeping-shell") ? "housekeeping-shell" : "", isCustomer ? "customer-shell" : ""].filter(Boolean).join(" ");
    if (classes !== shellClass) {
      setShellClass(classes);
    }
  }, [isOpen, shellClass]);
  const descriptionId = `modal-description-${generatedId}`;

  // Callers almost always pass inline arrows (onClose) and fresh objects
  // (initialFocusRef/returnFocusRef), so these props change identity on every
  // parent render. Reading them through this ref lets the handlers and the
  // open/close effect below stay stable — with the props in the effect's dep
  // array, every parent re-render (i.e. every keystroke in a form whose state
  // lives above the Modal) tore the effect down and modal.focus() stole focus
  // from the input mid-typing.
  const latest = useRef({ onClose, closeOnEscape, disableFocusTrap, initialFocusRef, returnFocusRef });

  // Fields the person changed since the dialog opened, with the value each one
  // had on focus. A field that is gone or back to that value has nothing to lose.
  const original = useRef(new Map<Field, string>());
  const edited = useRef(new Set<Field>());
  const [asking, setAsking] = useState(false);
  if (!isOpen && asking) setAsking(false);

  const requestClose = useCallback(() => {
    const loses = confirmDiscard && (unsaved || [...edited.current].some((field) => field.isConnected && fieldValue(field) !== original.current.get(field)));
    if (loses) setAsking(true);
    else latest.current.onClose();
  }, [confirmDiscard, unsaved]);

  const keepEditing = useCallback(() => {
    setAsking(false);
    const field = [...edited.current].findLast((item) => item.isConnected);
    (field ?? modalRef.current)?.focus();
  }, []);
  // Sync the ref after commit (writing it during render is forbidden by
  // react-hooks). Event handlers only fire post-commit, so they always see
  // the freshest props.
  useEffect(() => {
    latest.current = { onClose, closeOnEscape, disableFocusTrap, initialFocusRef, returnFocusRef };
  });

  // A task opened from a reservation can sit above another dialog.
  // Let only the top dialog handle Escape and wrap keyboard focus.
  const isTopDialog = useCallback(() => {
    const dialogs = document.querySelectorAll('.dialog[role="dialog"][aria-modal="true"]');
    return modalRef.current === dialogs[dialogs.length - 1];
  }, []);

  const handleKeyDown = useCallback((event: KeyboardEvent) => {
    if (event.defaultPrevented || !latest.current.closeOnEscape || event.key !== "Escape" || !isTopDialog()) return;
    event.preventDefault();
    if (asking) keepEditing();
    else requestClose();
  }, [asking, isTopDialog, keepEditing, requestClose]);

  const handleOverlayClick = useCallback((event: React.MouseEvent) => {
    if (!closeOnOverlayClick) return;
    if (event.target === event.currentTarget) requestClose();
  }, [closeOnOverlayClick, requestClose]);

  const trapFocus = useCallback((event: KeyboardEvent) => {
    if (latest.current.disableFocusTrap || event.key !== "Tab" || !modalRef.current || !isTopDialog()) return;

    const modal = modalRef.current;
    const focusableElements = Array.from(
      modal.querySelectorAll<HTMLElement>(
        'button:not([disabled]), summary, [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
      )
    ).filter((el) => !el.matches('[tabindex="-1"]') &&
      !el.closest("[hidden], details:not([open]) > :not(summary)") &&
      el.getAttribute("aria-hidden") !== "true" && el.style.display !== "none" && el.style.visibility !== "hidden");

    if (focusableElements.length === 0) {
      event.preventDefault();
      modal.focus();
      return;
    }

    const firstElement = focusableElements[0];
    const lastElement = focusableElements[focusableElements.length - 1];

    if (event.shiftKey) {
      if (document.activeElement === firstElement || document.activeElement === modal || !modal.contains(document.activeElement)) {
        event.preventDefault();
        lastElement.focus();
      }
    } else {
      if (document.activeElement === lastElement || !modal.contains(document.activeElement)) {
        event.preventDefault();
        firstElement.focus();
      }
    }
  }, [isTopDialog]);

  useEffect(() => {
    if (!isOpen) return;

    previousActiveElement.current = document.activeElement as HTMLElement;
    original.current.clear();
    edited.current.clear();
    lockBodyScroll();

    const modal = modalRef.current;
    if (modal) {
      modal.focus();
      const { initialFocusRef: initial } = latest.current;
      setTimeout(() => {
        if (initial?.current) {
          initial.current.focus();
        } else {
          modal.focus();
        }
      }, 0);
    }

    return () => {
      unlockBodyScroll();
      const { returnFocusRef: returnFocus } = latest.current;
      if (returnFocus?.current) {
        returnFocus.current.focus();
      } else if (previousActiveElement.current) {
        previousActiveElement.current.focus();
      }
    };
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    document.addEventListener("keydown", handleKeyDown);
    document.addEventListener("keydown", trapFocus);
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      document.removeEventListener("keydown", trapFocus);
    };
  }, [isOpen, handleKeyDown, trapFocus]);

  if (!isOpen || (portal && typeof document === "undefined")) return null;

  const prefersReducedMotion = typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  const content = (
    <Fragment>
      <div
        className={`dialog-backdrop ${prefersReducedMotion ? "reduce-motion" : ""}`}
        onClick={handleOverlayClick}
        aria-hidden="true"
      />
      <div
        ref={modalRef}
        className={`dialog ${className} ${prefersReducedMotion ? "reduce-motion" : ""}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={description ? descriptionId : undefined}
        tabIndex={-1}
        onClick={handleOverlayClick}
      >
        <div
          className={`modal-content modal-${size}${aside ? " modal-has-aside" : ""}`}
          onClick={(e) => e.stopPropagation()}
          onFocusCapture={(e) => {
            const field = losableField(e.target);
            if (field && !original.current.has(field)) original.current.set(field, fieldValue(field));
          }}
          onInputCapture={(e) => {
            const field = losableField(e.target);
            if (field) edited.current.add(field);
          }}
        >
          <div className="modal-header">
            {headerBrand}
            <div className="modal-header-text">
              <h2 id={titleId} className="modal-title">{title}{titleSuffix}</h2>
              {description && (
                <p id={descriptionId} className="modal-description">
                  {description}
                </p>
              )}
            </div>
            {showCloseButton && (
              <button
                type="button"
                className="modal-close"
                onClick={requestClose}
                aria-label="Close dialog"
              >
                <X size={18} aria-hidden="true" />
              </button>
            )}
          </div>
          <div className="modal-body" tabIndex={focusableBody ? 0 : undefined}>{children}</div>
          {aside && <aside className="modal-aside">{aside}</aside>}
          {footer && <div className="modal-footer" hidden={asking}>{footer}</div>}
          {asking && (
            <div className="modal-footer modal-discard">
              <p role="alert">Discard your changes?</p>
              <button type="button" className="btn btn-soft" autoFocus onClick={keepEditing}>Keep editing</button>
              <button type="button" className="btn btn-accent danger-action" onClick={() => { setAsking(false); latest.current.onClose(); }}>Discard</button>
            </div>
          )}
        </div>
      </div>
    </Fragment>
  );

  const portaledContent = (
    <div className={`haven-modal-portal ${shellClass}`.trim()}>
      {content}
    </div>
  );

  return (
    <Fragment>
      <span ref={hostRef} style={{ display: "none" }} aria-hidden="true" />
      <CloseContext.Provider value={requestClose}>{portal ? createPortal(portaledContent, document.body) : content}</CloseContext.Provider>
    </Fragment>
  );
}

export interface ConfirmDialogProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: () => void | Promise<void>;
  title: string;
  message: string;
  /** What the action changes, shown beside the question. */
  aside?: ReactNode;
  confirmText?: string;
  cancelText?: string;
  variant?: "default" | "danger" | "warning";
  loading?: boolean;
  disabled?: boolean;
  portal?: boolean;
}

export function ConfirmDialog({
  isOpen,
  onClose,
  onConfirm,
  title,
  message,
  aside,
  confirmText = "Confirm",
  cancelText = "Cancel",
  variant = "default",
  loading = false,
  disabled = false,
  portal = true,
}: ConfirmDialogProps) {
  const cancelRef = useRef<HTMLButtonElement>(null);
  const handleConfirm = async () => {
    if (disabled) return;
    await onConfirm();
    onClose();
  };

  const confirmVariants = {
    default: "btn-accent",
    danger: "btn-accent danger-action",
    warning: "btn-accent",
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={title}
      size="sm"
      portal={portal}
      aside={aside}
      initialFocusRef={cancelRef as unknown as React.RefObject<HTMLElement>}
      footer={
        <div className="confirm-actions">
          <button type="button" ref={cancelRef} className="btn btn-soft" data-action="cancel" onClick={onClose} disabled={loading}>
            {cancelText}
          </button>
          <button type="button" className={`btn ${confirmVariants[variant]}`} onClick={handleConfirm} disabled={loading || disabled}>
            {loading ? "Processing…" : confirmText}
          </button>
        </div>
      }
    >
      <div className="confirm-dialog">
        <p className="confirm-message">{message}</p>
      </div>
    </Modal>
  );
}

export interface PromptDialogProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (value: string) => void | Promise<void>;
  title: string;
  message?: string;
  /** What the decision is about, shown above the field. */
  summary?: ReactNode;
  /** The live result beside the question, drawn from what is typed. */
  aside?: (value: string) => ReactNode;
  variant?: "default" | "danger";
  label?: string;
  placeholder?: string;
  defaultValue?: string;
  inputType?: "text" | "number" | "email" | "tel" | "password" | "date";
  required?: boolean;
  min?: number;
  max?: number;
  step?: number;
  submitText?: string;
  cancelText?: string;
  validation?: (value: string) => string | null;
  loading?: boolean;
  multiline?: boolean;
  rows?: number;
  portal?: boolean;
  className?: string;
}

export function PromptDialog(props: PromptDialogProps) {
  return props.isOpen ? <OpenPromptDialog key={props.defaultValue} {...props} /> : null;
}

function OpenPromptDialog({
  isOpen,
  onClose,
  onSubmit,
  title,
  message,
  summary,
  aside,
  variant = "default",
  label,
  placeholder,
  defaultValue = "",
  inputType = "text",
  required = false,
  min,
  max,
  step,
  submitText = "Submit",
  cancelText = "Cancel",
  validation,
  loading = false,
  multiline = false,
  rows = 4,
  portal = true,
  className,
}: PromptDialogProps) {
  const formId = `prompt-form-${useId()}`;
  const inputRef = useRef<HTMLInputElement | HTMLTextAreaElement | null>(null);
  const [value, setValue] = useState(defaultValue);
  const [error, setError] = useState("");

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    const field = inputRef.current;
    // The form skips the browser's own message, so its rules (number, date, min, max) are checked here.
    const problem = validation?.(value) || (required && !value.trim() ? "Please complete this field." : field?.validationMessage) || "";
    setError(problem);
    if (problem) { field?.focus(); return; }
    await onSubmit(value);
    onClose();
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={title}
      size="sm"
      portal={portal}
      className={className}
      aside={aside?.(value)}
      initialFocusRef={inputRef}
      footer={
        <div className="prompt-actions">
          <button type="button" className="btn btn-soft" onClick={onClose} disabled={loading}>{cancelText}</button>
          <button type="submit" form={formId} className={`btn btn-accent${variant === "danger" ? " danger-action" : ""}`} disabled={loading}>
            {loading ? "Submitting…" : submitText}
          </button>
        </div>
      }
    >
      <form id={formId} onSubmit={handleSubmit} className="prompt-dialog" noValidate>
        {summary}
        {message && <p className="prompt-message">{message}</p>}
        <div className="prompt-field">
          {label && <label htmlFor="prompt-input" className="prompt-label">{label}</label>}
          {multiline ? (
            <textarea
              ref={(el) => { inputRef.current = el; }}
              id="prompt-input"
              className={`prompt-input ${error ? "error" : ""}`}
              placeholder={placeholder}
              value={value}
              onChange={(e) => setValue(e.target.value)}
              required={required}
              minLength={required ? 1 : undefined}
              rows={rows}
              disabled={loading}
              aria-invalid={!!error}
              aria-describedby={error ? "prompt-error" : undefined}
            />
          ) : (
            <input
              ref={(el) => { inputRef.current = el; }}
              id="prompt-input"
              type={inputType}
              className={`prompt-input ${error ? "error" : ""}`}
              placeholder={placeholder}
              value={value}
              onChange={(e) => setValue(e.target.value)}
              required={required}
              min={min?.toString()}
              max={max?.toString()}
              step={step?.toString()}
              disabled={loading}
              aria-invalid={!!error}
              aria-describedby={error ? "prompt-error" : undefined}
            />
          )}
          {error && (
            <p id="prompt-error" className="prompt-error" role="alert">{error}</p>
          )}
        </div>
      </form>
    </Modal>
  );
}

export interface SelectDialogProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (value: string) => void | Promise<void>;
  title: string;
  message?: string;
  label?: string;
  options: { value: string; label: string; disabled?: boolean }[];
  defaultValue?: string;
  submitText?: string;
  cancelText?: string;
  required?: boolean;
  loading?: boolean;
  multiple?: boolean;
  portal?: boolean;
}

export function SelectDialog(props: SelectDialogProps) {
  return props.isOpen ? <OpenSelectDialog key={props.defaultValue} {...props} /> : null;
}

function OpenSelectDialog({
  isOpen,
  onClose,
  onSubmit,
  title,
  message,
  label,
  options,
  defaultValue = "",
  submitText = "Submit",
  cancelText = "Cancel",
  required = false,
  loading = false,
  multiple = false,
  portal = true,
}: SelectDialogProps) {
  const formId = `select-form-${useId()}`;
  const selectRef = useRef<HTMLSelectElement>(null);
  const [value, setValue] = useState(defaultValue);
  const [error, setError] = useState("");

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (required && !value) {
      setError("Please choose an option.");
      return;
    }
    setError("");
    await onSubmit(value);
    onClose();
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={title}
      size="sm"
      portal={portal}
      initialFocusRef={selectRef}
      footer={
        <div className="prompt-actions">
          <button type="button" className="btn btn-soft" onClick={onClose} disabled={loading}>{cancelText}</button>
          <button type="submit" form={formId} className="btn btn-accent" disabled={loading}>
            {loading ? "Submitting…" : submitText}
          </button>
        </div>
      }
    >
      <form id={formId} onSubmit={handleSubmit} className="prompt-dialog">
        {message && <p className="prompt-message">{message}</p>}
        <div className="prompt-field">
          {label && <label htmlFor="prompt-select" className="prompt-label">{label}</label>}
          <select
            ref={selectRef}
            id="prompt-select"
            className={`prompt-input ${error ? "error" : ""}`}
            value={value}
            onChange={(e) => setValue(e.target.value)}
            required={required}
            disabled={loading}
            multiple={multiple}
            aria-invalid={!!error}
            aria-describedby={error ? "prompt-error" : undefined}
          >
            {required ? <option value="" disabled>Select an option</option> : null}
            {options.map((opt) => (
              <option key={opt.value} value={opt.value} disabled={opt.disabled}>
                {opt.label}
              </option>
            ))}
          </select>
          {error && <p id="prompt-error" className="prompt-error" role="alert">{error}</p>}
        </div>
      </form>
    </Modal>
  );
}

