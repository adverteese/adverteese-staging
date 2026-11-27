/* eslint-disable @typescript-eslint/no-unused-vars, @typescript-eslint/no-explicit-any */


export interface UserPreferences {
  user_id?: string;
  notifications: {
    email: boolean;
    push: boolean;
    marketing: boolean;
    security: boolean;
  };
  privacy: {
    profileVisible: boolean;
    showEmail: boolean;
    allowMessages: boolean;
  };
}

export type ExportResponse = ArrayBuffer;

export type ExportStatus = 'idle' | 'preparing' | 'packaging' | 'complete' | 'error';
