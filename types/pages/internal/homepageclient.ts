/* eslint-disable @typescript-eslint/no-unused-vars, @typescript-eslint/no-explicit-any */

type DB = any;
type URL = any;

export type HomeTestimonial = {
    id: string;
    name: string;
    role: string;
    company?: string;
    image?: string | null; // local path or external URL
    image_url?: string | null; // for DB rows
    results?: string | null;
  };
