/* eslint-disable @typescript-eslint/no-unused-vars, @typescript-eslint/no-explicit-any */


export interface Ad {
  id: string;
  title: string;
  description: string | null;
}

export interface UserProfile {
  id: string;
  first_name: string | null;
  last_name: string | null;
  email: string;
}

export interface DeviceAnalytics {
  id: string;
  device_type: string;
  browser: string | null;
}
