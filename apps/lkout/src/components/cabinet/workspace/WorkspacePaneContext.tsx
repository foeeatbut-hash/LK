import { createContext, useContext, useEffect } from 'react';
import type { PaneId } from '../../../utils/workspaceLayout';

/**
 * Контекст панели для разделов. Раздел, у которого есть несохранённые правки,
 * сообщает об этом через `useWorkspaceDirty(true)` — рабочая область тогда
 * спросит подтверждение, прежде чем закрыть или заменить эту панель.
 */
export interface WorkspacePaneContextValue {
  pane: PaneId;
  tabId: string;
  setDirty: (dirty: boolean) => void;
}

export const WorkspacePaneContext = createContext<WorkspacePaneContextValue | null>(null);

export function useWorkspacePane(): WorkspacePaneContextValue | null {
  return useContext(WorkspacePaneContext);
}

/** Отметить раздел как «есть несохранённые изменения» на время, пока dirty = true. */
export function useWorkspaceDirty(dirty: boolean): void {
  const ctx = useContext(WorkspacePaneContext);
  const setDirty = ctx?.setDirty;
  useEffect(() => {
    if (!setDirty) return;
    setDirty(dirty);
    return () => setDirty(false);
  }, [dirty, setDirty]);
}
