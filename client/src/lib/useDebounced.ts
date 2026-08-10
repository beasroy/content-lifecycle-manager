import { useEffect, useState } from "react";

/**
 * Trailing-edge debounce for a changing value.
 *
 * Used to keep a search box from firing a request per keystroke: the returned
 * value only catches up once typing has paused for `delay` ms, so `useQuery`
 * keyed on it refetches once instead of eight times for "marketing".
 */
export function useDebounced<T>(value: T, delay = 250): T {
  const [debounced, setDebounced] = useState(value);

  useEffect(() => {
    const id = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(id);
  }, [value, delay]);

  return debounced;
}
