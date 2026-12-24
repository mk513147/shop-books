/**
 * "Would a reload lose something?" for the app updater (app-update.ts).
 *
 * Generic on purpose, so every form is covered without wiring each one (expenses, supplier payments,
 * customer entries, dialogs, sign-in): typing or choosing anything inside a <form> or a <dialog>
 * marks the screen as having unsaved work until the user moves to another screen (a successful
 * save navigates away, and so does Cancel). In addition, a reload is never safe while a dialog is
 * open, a text field has focus, or a save is still in flight.
 */

let dirty = false;

const IGNORED_INPUT_TYPES = new Set(['search']);

function marksUnsavedWork(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;
  if (target.closest('[data-no-unsaved]')) return false;
  if (target instanceof HTMLInputElement && IGNORED_INPUT_TYPES.has(target.type) && !target.closest('dialog')) return false;
  return target.closest('form, dialog') !== null;
}

function onUserInput(event: Event): void {
  if (marksUnsavedWork(event.target)) dirty = true;
}

/** How many callers are tracking each document (the app updater, the keyboard shortcuts…). */
const trackers = new WeakMap<Document, number>();

/**
 * Starts listening (shared per document). Returns a function that stops THIS caller's tracking.
 * Reference-counted: the browser de-duplicates identical listeners, so without the count one
 * caller stopping would silently stop tracking for every other caller too.
 */
export function trackUnsavedWork(doc: Document = document): () => void {
  const count = trackers.get(doc) ?? 0;
  if (count === 0) {
    doc.addEventListener('input', onUserInput, true);
    doc.addEventListener('change', onUserInput, true);
  }
  trackers.set(doc, count + 1);
  let stopped = false;
  return () => {
    if (stopped) return;
    stopped = true;
    const remaining = (trackers.get(doc) ?? 1) - 1;
    trackers.set(doc, remaining);
    if (remaining <= 0) {
      doc.removeEventListener('input', onUserInput, true);
      doc.removeEventListener('change', onUserInput, true);
    }
  };
}

/** A new screen: whatever was typed on the previous one was saved or deliberately left. */
export function resetUnsavedWork(): void {
  dirty = false;
}

export function hasUnsavedInput(): boolean {
  return dirty || hasGuardedChanges();
}

/** A screen that asks before it is left (see useLeaveGuard): it knows exactly whether something changed. */
export interface LeaveGuard {
  hasChanges: () => boolean;
  /** Ask the user; `go` runs if they decide to leave. */
  ask: (go: () => void) => void;
}
let guard: LeaveGuard | null = null;

export function registerLeaveGuard(next: LeaveGuard): () => void {
  guard = next;
  return () => {
    if (guard === next) guard = null;
  };
}

/** The current screen asks by itself when it is left: callers must not ask a second time. */
export function hasLeaveGuard(): boolean {
  return guard !== null;
}

function hasGuardedChanges(): boolean {
  return guard?.hasChanges() ?? false;
}

/** Runs `go` (e.g. sign out) now, or after the user agrees to leave a screen with unsaved changes. */
export function confirmLeaving(go: () => void): void {
  if (guard?.hasChanges()) guard.ask(go);
  else go();
}

let unloadAllowed = false;
/** The user already agreed to lose what is on screen: the coming reload does not ask again. */
export function allowUnload(): void {
  unloadAllowed = true;
}
export function isUnloadAllowed(): boolean {
  return unloadAllowed;
}

/** A text field, select, textarea or contenteditable element (typing there must not trigger shortcuts). */
export function isEditableField(el: Element | null): boolean {
  if (!el) return false;
  if (el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement) return true;
  if (el instanceof HTMLInputElement) return !['button', 'submit', 'reset', 'checkbox', 'radio', 'file', 'range', 'color'].includes(el.type);
  return el instanceof HTMLElement && el.isContentEditable;
}

/** True when nothing would be lost by reloading the page right now. */
export function isSafeToReload(options: { mutationsInFlight: number; doc?: Document }): boolean {
  const doc = options.doc ?? document;
  if (hasUnsavedInput()) return false;
  if (options.mutationsInFlight > 0) return false;
  if (doc.querySelector('dialog[open]')) return false;
  if (isEditableField(doc.activeElement)) return false;
  return true;
}
