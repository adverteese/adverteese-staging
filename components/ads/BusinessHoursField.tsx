import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';

export type Day =
  | 'monday'
  | 'tuesday'
  | 'wednesday'
  | 'thursday'
  | 'friday'
  | 'saturday'
  | 'sunday';

export interface BusinessHour {
  open: string;
  close: string;
  closed: boolean;
}

export type BusinessHours = Record<Day, BusinessHour>;

export const BUSINESS_HOUR_DAYS: Day[] = [
  'monday',
  'tuesday',
  'wednesday',
  'thursday',
  'friday',
  'saturday',
  'sunday',
];

interface BusinessHoursFieldProps {
  value: BusinessHours;
  onChange: (value: BusinessHours) => void;
}

export const BusinessHoursField = ({ value, onChange }: BusinessHoursFieldProps) => {
  const getDayHours = (day: Day): BusinessHour => ({
    open: value?.[day]?.open ?? '',
    close: value?.[day]?.close ?? '',
    closed: value?.[day]?.closed ?? false,
  });

  const handleChange = (day: Day, field: keyof BusinessHour, v: string | boolean) => {
    onChange({
      ...(value || ({} as BusinessHours)),
      [day]: {
        ...getDayHours(day),
        [field]: v,
      },
    });
  };

  return (
    <div className="space-y-3">
      {BUSINESS_HOUR_DAYS.map((day) => {
        const hours = getDayHours(day);
        return (
          <div key={day} className="flex items-center space-x-1 lg:space-x-4">
            <div className="w-20 text-sm font-medium capitalize">{day}</div>
            <Switch
              checked={!hours.closed}
              onCheckedChange={(checked) => handleChange(day, 'closed', !checked)}
            />
            {!hours.closed ? (
              <>
                <Input
                  type="time"
                  value={hours.open}
                  onChange={(e) => handleChange(day, 'open', e.target.value)}
                  className="w-32"
                />
                <span className="text-muted-foreground">to</span>
                <Input
                  type="time"
                  value={hours.close}
                  onChange={(e) => handleChange(day, 'close', e.target.value)}
                  className="w-32"
                />
              </>
            ) : (
              <span className="text-muted-foreground">Closed</span>
            )}
          </div>
        );
      })}
    </div>
  );
};

export default BusinessHoursField;
