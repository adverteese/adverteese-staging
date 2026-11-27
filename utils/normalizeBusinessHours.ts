export type BusinessHour = { open: string; close: string; closed: boolean };
export type BusinessHourInput = {
  open?: string;
  close?: string;
  closed?: boolean;
};
export type AbbrevDay = 'mon' | 'tue' | 'wed' | 'thu' | 'fri' | 'sat' | 'sun';
export type FullDay =
  | 'monday'
  | 'tuesday'
  | 'wednesday'
  | 'thursday'
  | 'friday'
  | 'saturday'
  | 'sunday';

const DAY_MAP: Record<AbbrevDay, FullDay> = {
  mon: 'monday',
  tue: 'tuesday',
  wed: 'wednesday',
  thu: 'thursday',
  fri: 'friday',
  sat: 'saturday',
  sun: 'sunday',
};

export type BusinessHours = Partial<Record<AbbrevDay | FullDay, BusinessHourInput>>;
export type NormalizedBusinessHours = Partial<Record<FullDay, BusinessHour>>;

export function normalizeBusinessHours(hours: BusinessHours): NormalizedBusinessHours {
  const normalized: NormalizedBusinessHours = {};
  if (!hours) return normalized;
  for (const [key, value] of Object.entries(hours)) {
    const lowerKey = key.toLowerCase() as AbbrevDay | FullDay;
    const fullKey = (DAY_MAP as Record<string, FullDay>)[lowerKey] || (lowerKey as FullDay);
    const open = value?.open ?? '';
    const close = value?.close ?? '';
    normalized[fullKey] = {
      open,
      close,
      closed: value?.closed ?? (!open && !close),
    };
  }
  return normalized;
}
