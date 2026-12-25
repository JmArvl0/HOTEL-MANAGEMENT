"use client";

import { useState, useEffect, useRef, useCallback, useId, type ReactNode } from "react";
import { Fragment } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Modal, ModalProps } from "./Modal";
import { RoomTypeBadge } from "./RoomTypeBadge";

export type FormValue = string | number | boolean;
export type FormValues = Record<string, FormValue>;

export interface FormField {
  key: string;
  label: string;
  /** `money` is a number shown as pesos. */
  type: "text" | "money" | "number" | "email" | "tel" | "password" | "date" | "datetime-local" | "select" | "textarea" | "radio" | "checkbox";
  required?: boolean;
  placeholder?: string;
  defaultValue?: FormValue;
  options?: { value: string; label: string; disabled?: boolean }[];
  // Grouped select options (rendered as <optgroup>s) — takes precedence over `options`.
  groups?: { label: string; options: { value: string; label: string }[] }[];
  validation?: (value: FormValue) => string | null;
  dependsOn?: string;
  showWhen?: (value: FormValue) => boolean;
  min?: number;
  max?: number;
  step?: number;
  rows?: number;
  disabled?: boolean;
  helpText?: string;
}

export interface FormDialogProps extends Omit<ModalProps, "children" | "footer" | "aside"> {
  fields: FormField[];
  /** The live result beside the form, drawn from what is typed. */
  aside?: (values: FormValues) => ReactNode;
  /** Return a message to keep the form open with everything typed still in it. */
  onSubmit: (data: FormValues) => void | string | Promise<void | string>;
  /** Name the action. A function can put the typed amount or team in it. */
  submitText?: string | ((values: FormValues) => string);
  cancelText?: string;
  danger?: boolean;
  loading?: boolean;
  initialData?: FormValues;
  validateOnBlur?: boolean;
  validateOnChange?: boolean;
}

// Stable identity for the "no initialData" default so the reset effect's
// deps don't churn on every render (default params are fresh objects).
const EMPTY_VALUES: FormValues = {};

function getInitialFormValues(
  fields: FormField[],
  initialData: FormValues
): FormValues {
  const merged = { ...initialData };
  fields.forEach((field) => {
    if (field.key in merged) return;
    merged[field.key] =
      field.defaultValue !== undefined
        ? field.defaultValue
        : field.type === "checkbox" ? false : "";
  });
  return merged;
}

/** A short required list is answered with one tap instead of a dropdown. */
const TAP_LIMIT = 6;

function FormControl({ field, value, error, disabled: busy, onChange, onBlur }: {
  field: FormField; value: FormValue; error?: string; disabled: boolean;
  onChange: (key: string, value: FormValue) => void; onBlur: (key: string) => void;
}) {
  const { key, label, type, required, options = [], groups } = field;
  const errorId = `${key}-error`;
  const disabled = field.disabled || busy;
  const shared = {
    name: key, disabled, required, onBlur: () => onBlur(key),
    "aria-invalid": Boolean(error), "aria-describedby": error ? errorId : undefined,
  };
  const name = <>{label}{required ? <span className="required">*</span> : null}</>;
  const problem = error && <p id={errorId} className="form-error" role="alert">{error}</p>;
  const help = field.helpText && <p className="form-help">{field.helpText}</p>;

  if (type === "radio" || (type === "select" && required && !groups && options.length <= TAP_LIMIT)) {
    return <fieldset className="form-field form-fieldset" aria-invalid={Boolean(error)}>
      <legend className="form-label">{name}</legend>
      <div className="form-chips">{options.map(option => <label key={option.value} className="form-chip">
        <input type="radio" {...shared} aria-invalid={undefined} value={option.value} checked={value === option.value}
          disabled={disabled || option.disabled} onChange={() => onChange(key, option.value)} />
        <span>{option.label}</span>
      </label>)}</div>
      {problem}{help}
    </fieldset>;
  }
  if (type === "checkbox") {
    return <div className="form-field">
      <label className="checkbox-option">
        <input type="checkbox" {...shared} checked={Boolean(value)} onChange={event => onChange(key, event.target.checked)} />
        <span>{name}</span>
      </label>
      {problem}{help}
    </div>;
  }
  const input = { ...shared, id: key, className: `form-input${error ? " error" : ""}`, value: value as string };
  const box = type === "money" || type === "number"
    ? <input {...input} type="number" placeholder={field.placeholder} min={field.min} max={field.max} step={field.step}
        onChange={event => onChange(key, event.target.value === "" ? "" : Number(event.target.value))} />
    : type === "select" ? <select {...input} onChange={event => onChange(key, event.target.value)}>
        {required ? <option value="" disabled>Select an option</option> : <option value="">—</option>}
        {groups ? groups.map(group => <optgroup key={group.label} label={group.label}>{group.options.map(formOption)}</optgroup>) : options.map(formOption)}
      </select>
    : type === "textarea" ? <textarea {...input} placeholder={field.placeholder} rows={field.rows || 3} onChange={event => onChange(key, event.target.value)} />
    : <input {...input} type={type} placeholder={field.placeholder} min={field.min} max={field.max} step={field.step} onChange={event => onChange(key, event.target.value)} />;
  return <div className="form-field">
    <label htmlFor={key} className="form-label">{name}</label>
    {type === "money" ? <div className="form-money"><span aria-hidden="true">₱</span>{box}</div> : box}
    {problem}{help}
  </div>;
}

const formOption = (option: { value: string; label: string; disabled?: boolean }) =>
  <option key={option.value} value={option.value} disabled={option.disabled}>{option.label}</option>;

export function FormDialog({
  isOpen,
  onClose,
  title,
  description,
  fields,
  onSubmit,
  aside,
  danger,
  submitText = "Submit",
  cancelText = "Cancel",
  loading: saving = false,
  initialData = EMPTY_VALUES,
  validateOnBlur = true,
  validateOnChange = false,
  size = "md",
  showCloseButton = true,
  closeOnOverlayClick = true,
  closeOnEscape = true,
  className = "",
  portal = true,
}: FormDialogProps) {
  const formId = `form-dialog-${useId()}`;
  const formRef = useRef<HTMLFormElement>(null);
  const [values, setValues] = useState<FormValues>(() =>
    getInitialFormValues(fields, initialData)
  );
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [touched, setTouched] = useState<Record<string, boolean>>({});
  const [submitted, setSubmitted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState("");
  const loading = saving || busy;
  const close = () => { if (!busy) onClose(); };
  const firstErrorRef = useRef<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement | null>(null);
  const prevOpenRef = useRef(false);

  useEffect(() => {
    if (isOpen && !prevOpenRef.current) {
      setValues(getInitialFormValues(fields, initialData));
      setErrors({});
      setTouched({});
      setSubmitted(false);
      setFailure("");
      setTimeout(() => {
        const firstField = formRef.current?.querySelector<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>(
          "input:checked, input:not([type=radio]), select, textarea"
        );
        firstField?.focus();
      }, 0);
    }
    prevOpenRef.current = isOpen;
  }, [isOpen, fields, initialData]);

  const validateField = useCallback(
    (key: string, value: FormValue) => {
      const field = fields.find((f) => f.key === key);
      if (!field?.validation) return null;
      return field.validation(value);
    },
    [fields]
  );

  const validateAll = useCallback(() => {
    const newErrors: Record<string, string> = {};
    let firstErrorKey: string | null = null;

    fields.forEach((field) => {
      if (field.showWhen && !field.showWhen(values[field.dependsOn || ""])) return;
      const error = validateField(field.key, values[field.key]);
      if (error) {
        newErrors[field.key] = error;
        if (!firstErrorKey) firstErrorKey = field.key;
      }
    });

    setErrors(newErrors);
    if (firstErrorKey) {
      firstErrorRef.current = formRef.current?.querySelector(`[name="${firstErrorKey}"]`) ?? null;
      firstErrorRef.current?.focus();
    }
    return Object.keys(newErrors).length === 0;
  }, [fields, values, validateField]);

  const handleChange = useCallback(
    (key: string, value: FormValue) => {
      setValues((prev) => ({ ...prev, [key]: value }));
      if (touched[key] && validateOnChange) {
        const error = validateField(key, value);
        setErrors((prev) => ({ ...prev, [key]: error || "" }));
      }
    },
    [touched, validateOnChange, validateField]
  );

  const handleBlur = useCallback(
    (key: string) => {
      setTouched((prev) => ({ ...prev, [key]: true }));
      if (validateOnBlur) {
        const error = validateField(key, values[key]);
        setErrors((prev) => ({ ...prev, [key]: error || "" }));
      }
    },
    [validateOnBlur, validateField, values]
  );

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (loading) return;
    setSubmitted(true);
    if (!validateAll()) return;
    setErrors({});
    setFailure("");
    setBusy(true);
    try {
      const message = await onSubmit(values);
      if (message) { setFailure(message); return; }
    } finally {
      setBusy(false);
    }
    onClose();
  };

  const visibleFields = fields.filter(
    (field) => !field.showWhen || field.showWhen(values[field.dependsOn || ""])
  );

  return (
    <Modal
      isOpen={isOpen}
      onClose={close}
      title={title}
      description={description}
      size={size}
      portal={portal}
      showCloseButton={showCloseButton}
      closeOnOverlayClick={closeOnOverlayClick}
      closeOnEscape={closeOnEscape}
      className={className}
      initialFocusRef={formRef as unknown as React.RefObject<HTMLElement>}
      aside={aside?.(values)}
      footer={
        <div className="form-actions">
          <button type="button" className="btn btn-soft" onClick={close} disabled={loading}>{cancelText}</button>
          <button type="submit" form={formId} className={`btn btn-accent${danger ? " danger-action" : ""}`} disabled={loading}>
            {loading ? "Submitting…" : typeof submitText === "function" ? submitText(values) : submitText}
          </button>
        </div>
      }
    >
      <form id={formId} ref={formRef} onSubmit={handleSubmit} className="form-dialog" noValidate>
        {visibleFields.map((field) => <FormControl key={field.key} field={field} value={values[field.key]} disabled={loading}
          error={touched[field.key] || submitted ? errors[field.key] : undefined} onChange={handleChange} onBlur={handleBlur} />)}
        {failure && <p className="form-error" role="alert">{failure}</p>}
      </form>
    </Modal>
  );
}

export interface MultiStepFormDialogProps extends Omit<ModalProps, "children" | "footer"> {
  steps: {
    title: string;
    description?: string;
    fields: FormField[];
  }[];
  onSubmit: (data: FormValues) => void | Promise<void>;
  submitText?: string;
  cancelText?: string;
  nextText?: string;
  backText?: string;
  loading?: boolean;
  initialData?: FormValues;
}

export function MultiStepFormDialog({
  isOpen,
  onClose,
  title,
  description,
  steps,
  onSubmit,
  submitText = "Submit",
  cancelText = "Cancel",
  nextText = "Continue",
  backText = "Back",
  loading = false,
  initialData = EMPTY_VALUES,
  size = "md",
  showCloseButton = true,
  closeOnOverlayClick = true,
  closeOnEscape = true,
  className = "",
  portal = true,
}: MultiStepFormDialogProps) {
  const formId = `multistep-form-${useId()}`;
  const [currentStep, setCurrentStep] = useState(0);
  const [values, setValues] = useState<FormValues>(() =>
    getInitialFormValues(steps.flatMap((s) => s.fields), initialData)
  );
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [touched, setTouched] = useState<Record<string, boolean>>({});
  const [submitted, setSubmitted] = useState(false);
  const prevOpenRef = useRef(false);

  useEffect(() => {
    if (isOpen && !prevOpenRef.current) {
      setValues(getInitialFormValues(steps.flatMap((s) => s.fields), initialData));
      setErrors({});
      setTouched({});
      setSubmitted(false);
      setCurrentStep(0);
    }
    prevOpenRef.current = isOpen;
  }, [isOpen, steps, initialData]);

  const validateStep = useCallback(
    (stepIndex: number) => {
      const step = steps[stepIndex];
      const newErrors: Record<string, string> = {};

      step.fields.forEach((field) => {
        if (field.showWhen && !field.showWhen(values[field.dependsOn || ""])) return;
        if (field.validation) {
          const error = field.validation(values[field.key]);
          if (error) newErrors[field.key] = error;
        } else if (field.required) {
          const value = values[field.key];
          if (value === "" || value === false || (Array.isArray(value) && value.length === 0)) {
            newErrors[field.key] = `${field.label} is required`;
          }
        }
      });

      setErrors((prev) => ({ ...prev, ...newErrors }));
      return Object.keys(newErrors).length === 0;
    },
    [steps, values]
  );

  const handleNext = () => {
    if (validateStep(currentStep)) {
      setCurrentStep((prev) => prev + 1);
    }
  };

  const handleBack = () => {
    setCurrentStep((prev) => prev - 1);
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setSubmitted(true);
    if (!validateStep(currentStep)) return;
    if (currentStep < steps.length - 1) {
      handleNext();
      return;
    }
    await onSubmit(values);
    onClose();
  };

  const handleChange = useCallback(
    (key: string, value: FormValue) => {
      setValues((prev) => ({ ...prev, [key]: value }));
    },
    []
  );

  const handleBlur = useCallback((key: string) => {
    setTouched((prev) => ({ ...prev, [key]: true }));
  }, []);

  const currentStepData = steps[currentStep];
  const isLastStep = currentStep === steps.length - 1;

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={title}
      description={description || currentStepData.description}
      size={size}
      portal={portal}
      showCloseButton={showCloseButton}
      closeOnOverlayClick={closeOnOverlayClick}
      closeOnEscape={closeOnEscape}
      className={className}
      footer={
        <div className="form-actions multistep-actions">
          {currentStep > 0 && (
            <button type="button" className="btn btn-soft" onClick={handleBack} disabled={loading}>
              <ChevronLeft size={16} aria-hidden="true" /> {backText}
            </button>
          )}
          {!isLastStep && <button type="button" className="btn btn-soft" onClick={onClose} disabled={loading}>{cancelText}</button>}
          {isLastStep ? (
            <button type="submit" form={formId} className="btn btn-accent" disabled={loading}>
              {loading ? "Submitting…" : submitText}
            </button>
          ) : (
            <button type="button" className="btn btn-accent" onClick={handleNext} disabled={loading}>
              {nextText} <ChevronRight size={16} aria-hidden="true" />
            </button>
          )}
        </div>
      }
    >
      <form id={formId} onSubmit={handleSubmit} className="form-dialog multistep-form" noValidate>
        <div className="multistep-progress" role="progressbar" aria-valuenow={currentStep + 1} aria-valuemin={1} aria-valuemax={steps.length} aria-label="Form progress">
          {steps.map((_, index) => (
            <div key={index} className={`multistep-step ${index <= currentStep ? "completed" : ""} ${index === currentStep ? "active" : ""}`}>
              <span className="multistep-step-number">{index + 1}</span>
            </div>
          ))}
        </div>

        {currentStepData.fields.map((field) => <FormControl key={field.key} field={field} value={values[field.key]} disabled={loading}
          error={touched[field.key] || submitted ? errors[field.key] : undefined} onChange={handleChange} onBlur={handleBlur} />)}
      </form>
    </Modal>
  );
}

export interface RoomSelectDialogProps {
  isOpen: boolean;
  onClose: () => void;
  onSelect: (roomNumber: string) => void;
  title: string;
  message?: string;
  rooms: { number: string; type: string; id?: string; colorKey?: string | null; floor?: string }[];
  currentRoom?: string;
  /** The live result for the chosen room. */
  aside?: (room: string) => ReactNode;
  loading?: boolean;
  portal?: boolean;
}

export function RoomSelectDialog(props: RoomSelectDialogProps) {
  return props.isOpen ? <OpenRoomSelectDialog key={props.currentRoom || props.rooms[0]?.number} {...props} /> : null;
}

function OpenRoomSelectDialog({
  isOpen,
  onClose,
  onSelect,
  title,
  message,
  rooms,
  currentRoom,
  aside,
  loading = false,
  portal = true,
}: RoomSelectDialogProps) {
  const [selectedRoom, setSelectedRoom] = useState(currentRoom || rooms[0]?.number || "");
  const [error, setError] = useState("");

  const handleSubmit = () => {
    if (!selectedRoom) {
      setError("Please select a room");
      return;
    }
    if (!rooms.some((r) => r.number === selectedRoom || r.id === selectedRoom)) {
      setError("Choose one of the eligible rooms shown");
      return;
    }
    setError("");
    onSelect(selectedRoom);
    onClose();
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={title}
      size="md"
      portal={portal}
      aside={aside?.(selectedRoom)}
      footer={
        <div className="room-select-actions">
          <button type="button" className="btn btn-soft" onClick={onClose} disabled={loading}>Cancel</button>
          <button type="button" className="btn btn-accent" onClick={handleSubmit} disabled={loading}>
            {loading ? "Selecting…" : selectedRoom ? `Assign room ${selectedRoom}` : "Choose a room"}
          </button>
        </div>
      }
    >
      <div className="room-select-dialog">
        {message && <p className="room-select-message">{message}</p>}
        {error && <p className="room-select-error" role="alert">{error}</p>}
        <div className="room-select-options" role="radiogroup" aria-label="Available rooms">
          {rooms.map((room) => (
            <label key={room.number || room.id} className="room-option">
              <input
                type="radio"
                name="room-select"
                value={room.number}
                checked={selectedRoom === room.number}
                onChange={(e) => setSelectedRoom(e.target.value)}
                disabled={loading}
              />
              <div className="room-option-info">
                <strong><span className="sr-only">Room </span>{room.number}</strong>
                {room.floor && <small>Floor {room.floor}</small>}
                <RoomTypeBadge name={room.type} colorKey={room.colorKey} />
              </div>
            </label>
          ))}
        </div>
      </div>
    </Modal>
  );
}

export interface ChecklistDialogProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (data: Record<string, boolean>) => void | Promise<void>;
  title: string;
  message?: string;
  items: { key: string; label: string }[];
  submitText?: string;
  cancelText?: string;
  loading?: boolean;
  portal?: boolean;
}

export function ChecklistDialog(props: ChecklistDialogProps) {
  return props.isOpen ? <OpenChecklistDialog key={JSON.stringify(props.items.map(item => item.key))} {...props} /> : null;
}

function OpenChecklistDialog({
  isOpen,
  onClose,
  onSubmit,
  title,
  message,
  items,
  submitText = "Complete",
  cancelText = "Cancel",
  loading = false,
  portal = true,
}: ChecklistDialogProps) {
  const [values, setValues] = useState<Record<string, boolean>>(() =>
    Object.fromEntries(items.map(item => [item.key, false]))
  );

  const handleChange = (key: string, checked: boolean) => {
    setValues((prev) => ({ ...prev, [key]: checked }));
  };

  const handleSubmit = async () => {
    await onSubmit(values);
    onClose();
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={title}
      size="md"
      portal={portal}
      footer={
        <div className="checklist-actions">
          <button type="button" className="btn btn-soft" onClick={onClose} disabled={loading}>{cancelText}</button>
          <button type="button" className="btn btn-accent" onClick={handleSubmit} disabled={loading}>
            {loading ? "Completing…" : submitText}
          </button>
        </div>
      }
    >
      <div className="checklist-dialog">
        {message && <p className="checklist-message">{message}</p>}
        <div className="checklist-items" role="group" aria-label="Checklist items">
          {items.map((item) => (
            <label key={item.key} className="checklist-item">
              <input
                type="checkbox"
                checked={values[item.key] ?? false}
                onChange={(e) => handleChange(item.key, e.target.checked)}
                disabled={loading}
              />
              <span>{item.label}</span>
            </label>
          ))}
        </div>
      </div>
    </Modal>
  );
}
