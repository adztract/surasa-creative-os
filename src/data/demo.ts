import type { Task, WorkItem } from '../types';

export const demoTasks: Task[] = [
  { id: 'd1', title: 'Finalize Pearly Feeds Ice Coffee label', status: 'todo', priority: 'high' },
  { id: 'd2', title: 'Prepare December promotion ad creatives', status: 'todo', priority: 'high' },
  { id: 'd3', title: 'Develop Year-End event key visual', status: 'todo', priority: 'high' },
  { id: 'd4', title: 'Prepare Instagram captions and schedule', status: 'todo', priority: 'medium' },
  { id: 'd5', title: 'Review catalogue cover feedback', status: 'todo', priority: 'medium' },
  { id: 'd6', title: 'Prepare tomorrow’s work plan', status: 'todo', priority: 'low' }
];

export const demoInbox: WorkItem[] = [
  { id: 'w1', title: 'New product promotional banner', source: 'management', work_type: 'graphic_design', status: 'inbox', priority: 'high', description: 'New management request' },
  { id: 'w2', title: 'Packaging refresh concept', source: 'self_initiated', work_type: 'packaging', status: 'planned', priority: 'medium', description: 'Self-initiated improvement idea' },
  { id: 'w3', title: 'Year-End invitation revision', source: 'management', work_type: 'event', status: 'revision', priority: 'medium', description: 'Management feedback received' }
];
