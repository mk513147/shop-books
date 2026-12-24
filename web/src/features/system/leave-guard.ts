import { useCallback, useContext, useEffect, useRef, useState } from 'react';
import { UNSAFE_DataRouterContext as DataRouterContext, useBlocker, type Blocker, type BlockerFunction } from 'react-router-dom';
import { allowUnload, isUnloadAllowed, registerLeaveGuard } from './unsaved-work';

const UNBLOCKED: Blocker = { state: 'unblocked', reset: undefined, proceed: undefined, location: undefined };
const useNoBlocker = (_: BlockerFunction): Blocker => UNBLOCKED;

/**
 * Stops the user leaving a screen with unsaved changes until they decide: links, the browser's Back
 * button, keyboard shortcuts and signing out. Closing or refreshing the tab shows the browser's own
 * question (nothing else is possible there).
 *
 * `hasChanges` is asked at the moment of leaving. While `asking` is true, show a dialog that calls
 * `stay()` or `leave()`. After a save call `finish()` before navigating: it lets every navigation
 * through and, if the user was on the way somewhere, goes there and returns true.
 */
export function useLeaveGuard(hasChanges: () => boolean) {
  // Navigation can only be blocked by the app's data router; unit tests may use a plain MemoryRouter.
  const useRouterBlocker = useContext(DataRouterContext) ? useBlocker : useNoBlocker;
  const finished = useRef(false);
  const changes = useRef(hasChanges);
  changes.current = hasChanges;
  const isDirty = useCallback(() => !finished.current && changes.current(), []);

  const blocker = useRouterBlocker(
    useCallback<BlockerFunction>(({ currentLocation, nextLocation }) => currentLocation.pathname !== nextLocation.pathname && isDirty(), [isDirty]),
  );
  // Leaving by something that is not a navigation (signing out).
  const [action, setAction] = useState<{ run: () => void } | null>(null);
  const waiting = useRef({ blocker, action });
  waiting.current = { blocker, action };

  useEffect(
    () =>
      registerLeaveGuard({
        hasChanges: isDirty,
        ask: (run) => setAction({ run }),
      }),
    [isDirty],
  );

  useEffect(() => {
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (isUnloadAllowed() || !isDirty()) return;
      e.preventDefault();
      e.returnValue = ''; // older browsers
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [isDirty]);

  const stay = useCallback(() => {
    setAction(null);
    if (waiting.current.blocker.state === 'blocked') waiting.current.blocker.reset();
  }, []);

  const leave = useCallback((): boolean => {
    const { blocker: b, action: a } = waiting.current;
    if (a) {
      setAction(null);
      if (b.state === 'blocked') b.reset();
      a.run();
      return true;
    }
    if (b.state !== 'blocked') return false;
    b.proceed();
    return true;
  }, []);

  const finish = useCallback((): boolean => {
    finished.current = true;
    return leave();
  }, [leave]);

  return { asking: action !== null || blocker.state === 'blocked', stay, leave, finish };
}

/** Reload on the user's explicit request to drop what is on screen: the browser does not ask again. */
export function reloadDiscardingChanges(): void {
  allowUnload();
  window.location.reload();
}
