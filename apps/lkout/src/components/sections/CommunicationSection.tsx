// Раздел «Сообщения»: переписка проектировщика с ВЕЗА. Сам мессенджер —
// в components/messenger; здесь только точка входа для кабинета.
import React from 'react';
import { Messenger } from '../messenger/Messenger';
import type { ChatThread, HvacProject, SelectionRequest, UserProfile } from '../../types/hvac';

interface CommunicationSectionProps {
  threads: ChatThread[];
  projects: HvacProject[];
  requests: SelectionRequest[];
  currentUser: Pick<UserProfile, 'id' | 'name' | 'initials' | 'roleLabel'>;
  activeThreadId: string;
  prefillMessage?: string | null;
  onConsumePrefill?: () => void;
  onSelectThread: (threadId: string) => void;
  /** Заявка (и позиция в ней), на которую сослались в переписке. */
  onOpenRequestFromChat: (requestId: string, position?: number) => void;
  /** Прочитанное изменилось: кабинет обновляет метки непрочитанного. */
  onChanged: () => void;
}

export const CommunicationSection: React.FC<CommunicationSectionProps> = ({
  onOpenRequestFromChat,
  ...rest
}) => <Messenger {...rest} onOpenRequest={onOpenRequestFromChat} />;
