'use client';

import { useEffect, useState } from 'react';
import { Checkbox } from '@/components/ui/checkbox';
import { InfoTip } from '@/components/ui/info-tip';
import { supabase } from '@/integrations/supabase/client';
import { useSubscriptionStatus } from '@/hooks/useSubscriptionStatus';
import { isPremiumPlanTier } from '@/utils/premium';

interface Lesson {
  id: string;
  lesson: string;
}

interface LessonPickerProps {
  userId?: string;
  /** Lessons that are un-ticked for the ad being made. */
  excludedIds: string[];
  onChange: (excludedIds: string[]) => void;
}

// Lets a Premium business choose, for the ad it is making right now, which of
// its saved lessons Anabel should use. Un-ticking only affects this one ad.
export default function LessonPicker({ userId, excludedIds, onChange }: LessonPickerProps) {
  const { subscriptionStatus, loading } = useSubscriptionStatus();
  const isPremium =
    subscriptionStatus.isActive && isPremiumPlanTier(subscriptionStatus.plan?.tier);
  const [lessons, setLessons] = useState<Lesson[]>([]);

  useEffect(() => {
    if (!userId || !isPremium) return;
    let cancelled = false;
    (async () => {
      const { data } = await supabase
        .from('learning_lessons')
        .select('id, lesson')
        .eq('user_id', userId)
        .eq('is_active', true)
        .eq('use_in_ads', true)
        .order('updated_at', { ascending: false })
        .limit(10);
      if (!cancelled) setLessons((data ?? []) as Lesson[]);
    })();
    return () => {
      cancelled = true;
    };
  }, [userId, isPremium]);

  if (!userId || loading || !isPremium || lessons.length === 0) return null;

  const toggle = (id: string, use: boolean) => {
    const next = use ? excludedIds.filter((x) => x !== id) : [...new Set([...excludedIds, id])];
    onChange(next);
  };

  return (
    <div className="mb-3 rounded-md border bg-muted/30 p-3">
      <p className="mb-2 text-sm font-medium">
        What Anabel should remember for this ad
        <InfoTip term="lessonPicker" />
      </p>
      <ul className="space-y-1.5">
        {lessons.map((item) => {
          const used = !excludedIds.includes(item.id);
          return (
            <li key={item.id} className="flex items-start gap-2 text-sm">
              <Checkbox
                id={`lesson-${item.id}`}
                checked={used}
                onCheckedChange={(value) => toggle(item.id, value === true)}
              />
              <label htmlFor={`lesson-${item.id}`} className="cursor-pointer">
                {item.lesson}
              </label>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
