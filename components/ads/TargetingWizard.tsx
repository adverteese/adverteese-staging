import { InfoTip } from '@/components/ui/info-tip';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { supabase } from '@/integrations/supabase/client';

interface TargetingSuggestion {
  audienceClusters: {
    interests: string[];
    lookalike: string[];
    demoGeo: string[];
  };
  keywordClusters: { keyword: string; matchType: string }[];
  placements: { include: string[]; exclude: string[] };
  utm: Record<string, string>;
  pixelChecklist: { event: string; params: string[] }[];
}

interface TargetingWizardProps {
  adId: string;
  platform: string;
  objective: string;
  angle: string;
  variant: string;
  onApply?: (suggestions: TargetingSuggestion) => void;
}

export default function TargetingWizard({
  adId,
  platform,
  objective,
  angle,
  variant,
  onApply,
}: TargetingWizardProps) {
  const [suggestions, setSuggestions] = useState<TargetingSuggestion | null>(null);
  const [loading, setLoading] = useState(false);

  const generate = async () => {
    setLoading(true);
    const { data, error } = await supabase.functions.invoke('generate-targeting', {
      body: { adId, platform, objective, angle, variant },
    });
    setLoading(false);
    if (!error) {
      setSuggestions(data as TargetingSuggestion);
    }
  };

  const apply = () => {
    if (suggestions && onApply) {
      onApply(suggestions);
    }
  };

  return (
    <div className="space-y-4">
      <Button onClick={generate} disabled={loading}>
        {loading ? 'Generating...' : 'Generate Targeting'}
      </Button>

      {suggestions && (
        <div className="space-y-2">
          <div>
            <h3 className="font-medium">Audience Clusters</h3>
            <pre className="whitespace-pre-wrap text-sm">
              {JSON.stringify(suggestions.audienceClusters, null, 2)}
            </pre>
          </div>
          <div>
            <h3 className="font-medium">Keyword Clusters</h3>
            <pre className="whitespace-pre-wrap text-sm">
              {JSON.stringify(suggestions.keywordClusters, null, 2)}
            </pre>
          </div>
          <div>
            <h3 className="font-medium">Placements<InfoTip term="placement" /></h3>
            <pre className="whitespace-pre-wrap text-sm">
              {JSON.stringify(suggestions.placements, null, 2)}
            </pre>
          </div>
          <div>
            <h3 className="font-medium">UTM Parameters<InfoTip term="utm" /></h3>
            <pre className="whitespace-pre-wrap text-sm">
              {JSON.stringify(suggestions.utm, null, 2)}
            </pre>
          </div>
          <div>
            <h3 className="font-medium">Pixel/Event Checklist<InfoTip term="pixel" /></h3>
            <pre className="whitespace-pre-wrap text-sm">
              {JSON.stringify(suggestions.pixelChecklist, null, 2)}
            </pre>
          </div>
          <Button onClick={apply}>Insert into Campaign</Button>
        </div>
      )}
    </div>
  );
}
