/* eslint-disable @typescript-eslint/no-unused-vars, @typescript-eslint/no-explicit-any */


export interface Job {
  id: string;
  title: string;
  description?: string;
  location?: string;
  employment_type: string;
  status: 'open' | 'closed';
  created_at: string;
}

export interface JobPayload {
  title: string;
  description?: string;
  location?: string;
  employment_type: string;
  status: 'open' | 'closed';
}
