export interface SpeechSettings {
  sttEngine?: 'local' | 'cloud' | 'auto' | string;
  sttModel?: string;
  voiceEngine?: 'local' | 'cloud' | 'auto' | string;
  apiBaseUrl?: string;
  apiKey?: string;
  localWhisperModelPath?: string;
}

export type TaskGroup = 'inbox' | 'today' | 'upcoming' | 'done' | string;

export interface TaskDateRef {
  id?: string;
  title?: string;
  dueDate?: string;
  dueTime?: string;
  dueLabel?: string;
  startDate?: string;
  group?: TaskGroup;
  done?: boolean;
  completed?: boolean;
  createdAt?: number | string;
  updatedAt?: number | string;
}

export type TaskItem = TaskDateRef;
