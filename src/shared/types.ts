// Shared types — 프론트에서도 import해서 사용
export type ActionItemType = 'my_task' | 'follow_up';
export type ActionItemStatus = 'pending' | 'in_progress' | 'done';

export interface MeetingResponse {
  id: string;
  title: string;
  color?: string;
  isArchived: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface MeetingNoteResponse {
  id: string;
  meetingId: string;
  date: string; // YYYY-MM-DD
  content: string;
  actionItems?: ActionItemResponse[];
  createdAt: string;
  updatedAt: string;
}

export interface ActionItemResponse {
  id: string;
  title: string;
  description?: string | null;
  type: ActionItemType;
  status: ActionItemStatus;
  dueDate?: string | null;
  reminderAt?: string | null;
  assigneeName?: string | null;
  meetingNoteId?: string | null;
  meetingTitle?: string | null;
  meetingColor?: string | null;
  noteDate?: string | null;
  completedAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface DashboardResponse {
  overdue: ActionItemResponse[];
  today: ActionItemResponse[];
  thisWeek: ActionItemResponse[];
  meetingSummary: {
    meetingId: string;
    title: string;
    color?: string | null;
    pendingCount: number;
  }[];
}

export interface ErrorResponse {
  error: {
    code: string;
    message: string;
    statusCode: number;
  };
}

// Request types
export interface CreateMeetingRequest {
  title: string;
  color?: string;
}

export interface UpdateMeetingRequest {
  title?: string;
  color?: string;
  isArchived?: boolean;
}

export interface UpsertMeetingNoteRequest {
  content: string;
}

export interface CreateActionItemRequest {
  title: string;
  description?: string;
  type: ActionItemType;
  meetingNoteId?: string;
  dueDate?: string;
  reminderAt?: string;
  assigneeName?: string;
}

export interface UpdateActionItemRequest {
  title?: string;
  description?: string;
  type?: ActionItemType;
  status?: ActionItemStatus;
  dueDate?: string | null;
  reminderAt?: string | null;
  assigneeName?: string | null;
}

export interface ActionItemsQuery {
  status?: ActionItemStatus;
  type?: ActionItemType;
  meetingId?: string;
  dueBefore?: string;
  dueAfter?: string;
  sortBy?: 'due_date' | 'created_at' | 'status';
  order?: 'asc' | 'desc';
}
