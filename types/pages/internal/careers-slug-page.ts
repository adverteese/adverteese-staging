/* eslint-disable @typescript-eslint/no-unused-vars, @typescript-eslint/no-explicit-any */


export interface JobOpening {
  id: string;
  title: string;
  slug: string;
  department?: string | null;
  location?: string | null;
  description?: string | null;
  short_description?: string | null;
}
