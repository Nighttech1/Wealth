import { useCallback, useState } from "react";

export function useTableColumnVisibility<T extends string>(
  storageKey: string,
  defaults: Record<T, boolean>,
): [Record<T, boolean>, (key: T, visible: boolean) => void, () => void] {
  const [visible, setVisible] = useState<Record<T, boolean>>(() => {
    try {
      const raw = localStorage.getItem(storageKey);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<Record<T, boolean>>;
        return { ...defaults, ...parsed };
      }
    } catch {
      /* ignore */
    }
    return { ...defaults };
  });

  const setColumn = useCallback(
    (key: T, on: boolean) => {
      setVisible((prev) => {
        const next = { ...prev, [key]: on };
        try {
          localStorage.setItem(storageKey, JSON.stringify(next));
        } catch {
          /* ignore */
        }
        return next;
      });
    },
    [storageKey],
  );

  const reset = useCallback(() => {
    setVisible({ ...defaults });
    try {
      localStorage.removeItem(storageKey);
    } catch {
      /* ignore */
    }
  }, [defaults, storageKey]);

  return [visible, setColumn, reset];
}
