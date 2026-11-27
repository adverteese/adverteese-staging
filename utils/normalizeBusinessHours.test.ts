import { describe, it, expect } from 'vitest';
import { normalizeBusinessHours, BusinessHour, AbbrevDay, FullDay } from './normalizeBusinessHours';

const sampleHour: BusinessHour = { open: '09:00', close: '17:00', closed: false };

describe('normalizeBusinessHours', () => {
  it('converts abbreviated day keys to full names', () => {
    const input: Record<AbbrevDay, BusinessHour> = {
      mon: sampleHour,
      tue: sampleHour,
      wed: sampleHour,
      thu: sampleHour,
      fri: sampleHour,
      sat: sampleHour,
      sun: sampleHour,
    };
    const result = normalizeBusinessHours(input);
    const expectedKeys: FullDay[] = [
      'monday',
      'tuesday',
      'wednesday',
      'thursday',
      'friday',
      'saturday',
      'sunday',
    ];
    expect(Object.keys(result)).toEqual(expectedKeys);
    expectedKeys.forEach((day) => {
      expect(result[day]).toEqual(sampleHour);
    });
  });

  it('leaves full day names unchanged', () => {
    const input: Record<FullDay, BusinessHour> = {
      monday: sampleHour,
      tuesday: sampleHour,
    };
    const result = normalizeBusinessHours(input);
    expect(result).toEqual(input);
  });

  it('marks days without open and close times as closed', () => {
    const result = normalizeBusinessHours({
      mon: { open: '', close: '' },
    });
    expect(result.monday).toEqual({ open: '', close: '', closed: true });
  });
});
