export type WorkSource = 'management' | 'self_initiated';
export type WorkStatus = 'inbox' | 'brief_required' | 'planned' | 'ready' | 'in_progress' | 'internal_review' | 'pending_approval' | 'revision' | 'approved' | 'delivered' | 'completed' | 'archived';
export type Priority = 'high' | 'medium' | 'low';
export type WorkType = 'graphic_design' | 'campaign' | 'social_media' | 'paid_ads' | 'video' | 'event' | 'packaging' | 'print' | 'corporate';

export interface WorkItem {
  id: string;
  title: string;
  source: WorkSource;
  work_type: WorkType;
  description?: string | null;
  status: WorkStatus;
  priority: Priority;
  due_date?: string | null;
  created_at?: string;
}

export interface Task {
  id: string;
  title: string;
  status: 'todo' | 'in_progress' | 'done';
  priority: Priority;
  due_date?: string | null;
  work_item_id?: string | null;
  project_id?: string | null;
}
