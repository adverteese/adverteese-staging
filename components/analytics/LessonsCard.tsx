'use client';

import { InfoTip } from '@/components/ui/info-tip';
import { useEffect, useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Switch } from '@/components/ui/switch';
import { Label } from '@/components/ui/label';
import { supabase } from '@/integrations/supabase/client';
import { useSubscriptionStatus } from '@/hooks/useSubscriptionStatus';
import { toast } from 'sonner';
import { isPremiumPlanTier } from '@/utils/premium';

interface LessonsCardProps {
  userId?: string;
}

interface LessonItem {
  id: string;
  lesson: string;
  use_in_ads: boolean;
}


// What Anabel has learned from this person's own past ads. Each person chooses
// which lessons Anabel may use in their new ads. Premium plans only.
export default function LessonsCard({ userId }: LessonsCardProps) {
  const { subscriptionStatus, loading } = useSubscriptionStatus();
  const isPremium =
    subscriptionStatus.isActive && isPremiumPlanTier(subscriptionStatus.plan?.tier);

  const [lessons, setLessons] = useState<LessonItem[]>([]);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      if (!userId || !isPremium) return;
      const { data, error } = await supabase
        .from('learning_lessons')
        .select('id, lesson, use_in_ads')
        .eq('user_id', userId)
        .eq('is_active', true)
        .order('updated_at', { ascending: false })
        .limit(10);
      if (!cancelled) setLessons(error ? [] : (data ?? []));
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, [userId, isPremium]);

  const toggle = async (item: LessonItem, next: boolean) => {
    setLessons((prev) => prev.map((l) => (l.id === item.id ? { ...l, use_in_ads: next } : l)));
    const { error } = await supabase
      .from('learning_lessons')
      .update({ use_in_ads: next })
      .eq('id', item.id);
    if (error) {
      setLessons((prev) =>
        prev.map((l) => (l.id === item.id ? { ...l, use_in_ads: item.use_in_ads } : l)),
      );
      toast.error('Could not save that change. Please try again.');
    }
  };

  if (!userId || loading) return null;

  if (!isPremium) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>What Anabel learns from your ads<InfoTip term="lessons" /></CardTitle>
        </CardHeader>
        <CardContent>
          <p className="text-sm text-muted-foreground">
            On Premium plans, Anabel studies how your past ads performed, keeps a short list of
            what works for your business, and lets you choose which lessons she uses in your next
            ads.
          </p>
        </CardContent>
      </Card>
    );
  }

  if (lessons.length === 0) return null;

  return (
    <Card>
      <CardHeader>
        <CardTitle>What Anabel has learned about your ads<InfoTip term="lessons" /></CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <ul className="space-y-3">
          {lessons.map((item) => (
            <li key={item.id} className="flex items-start justify-between gap-4">
              <Label htmlFor={`lesson-${item.id}`} className="text-sm font-normal leading-snug">
                {item.lesson}
              </Label>
              <div className="flex shrink-0 items-center gap-2 text-xs text-muted-foreground">
                <Switch
                  id={`lesson-${item.id}`}
                  checked={item.use_in_ads}
                  onCheckedChange={(checked) => void toggle(item, checked)}
                  aria-label="Use this lesson in my new ads"
                />
                <span>{item.use_in_ads ? 'Using' : 'Off'}</span>
              </div>
            </li>
          ))}
        </ul>
        <p className="text-xs text-muted-foreground">
          These come only from your own ads and are updated weekly. They are tendencies, not
          guarantees. Anabel only uses the lessons switched on.
        </p>
      </CardContent>
    </Card>
  );
}
