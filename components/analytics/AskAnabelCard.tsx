'use client';

import { InfoTip } from '@/components/ui/info-tip';
import { useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { supabase } from '@/integrations/supabase/client';
import { useSubscriptionStatus } from '@/hooks/useSubscriptionStatus';
import { isPremiumPlanTier } from '@/utils/premium';

const EXAMPLES = [
  'How did my last ad do?',
  'Which of my ads got the most clicks?',
  'Should I use video or images?',
];

// Ask in everyday words how past ads did. Answers come only from this
// person's own ad records.
export default function AskAnabelCard({ userId }: { userId?: string }) {
  const [question, setQuestion] = useState('');
  const [answer, setAnswer] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const { subscriptionStatus, loading: planLoading } = useSubscriptionStatus();
  const isPremium =
    subscriptionStatus.isActive && isPremiumPlanTier(subscriptionStatus.plan?.tier);

  if (!userId || planLoading) return null;

  if (!isPremium) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Ask Anabel about your ads<InfoTip term="askAnabel" /></CardTitle>
        </CardHeader>
        <CardContent>
          <p className="text-sm text-muted-foreground">
            On Premium plans you can ask Anabel questions about how your ads did, in everyday
            words, and get a short answer based on your own results.
          </p>
        </CardContent>
      </Card>
    );
  }

  const ask = async (text: string) => {
    const trimmed = text.trim();
    if (!trimmed || loading) return;
    setLoading(true);
    setError(null);
    setAnswer(null);
    try {
      const { data, error: invokeError } = await supabase.functions.invoke(
        'openai-campaign-agent',
        { body: { action: 'ask_about_campaign', question: trimmed } },
      );
      if (invokeError) throw invokeError;
      if (typeof data?.answer === 'string') {
        setAnswer(data.answer);
      } else {
        setError(typeof data?.error === 'string' ? data.error : 'Something went wrong. Please try again.');
      }
    } catch {
      setError('I could not answer just now. Please try again in a moment.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>Ask Anabel about your ads<InfoTip term="askAnabel" /></CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        <form
          className="flex flex-col gap-2 sm:flex-row"
          onSubmit={(event) => {
            event.preventDefault();
            void ask(question);
          }}
        >
          <Input
            id="ask-anabel-question"
            value={question}
            maxLength={500}
            onChange={(event) => setQuestion(event.target.value)}
            placeholder="For example: how did my last ad do?"
            aria-label="Your question about your ads"
          />
          <Button type="submit" disabled={loading || question.trim().length === 0}>
            {loading ? 'Thinking…' : 'Ask'}
          </Button>
        </form>
        <div className="flex flex-wrap gap-2">
          {EXAMPLES.map((example) => (
            <Button
              key={example}
              type="button"
              size="sm"
              variant="outline"
              disabled={loading}
              onClick={() => {
                setQuestion(example);
                void ask(example);
              }}
            >
              {example}
            </Button>
          ))}
        </div>
        {answer && (
          <p className="rounded-md bg-muted p-3 text-sm whitespace-pre-wrap" role="status">
            {answer}
          </p>
        )}
        {error && (
          <p className="text-sm text-destructive" role="alert">
            {error}
          </p>
        )}
        <p className="text-xs text-muted-foreground">
          Answers use only your own ads and their results.
        </p>
      </CardContent>
    </Card>
  );
}
