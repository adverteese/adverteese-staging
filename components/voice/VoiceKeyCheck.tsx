import React, { useState, useEffect, useCallback } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Volume2, AlertTriangle, CheckCircle, Settings, Key } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { toast } from 'sonner';

interface VoiceKeyCheckProps {
  onKeyConfigured?: () => void;
}

export const VoiceKeyCheck: React.FC<VoiceKeyCheckProps> = ({ onKeyConfigured }) => {
  const [keyStatus, setKeyStatus] = useState<'checking' | 'configured' | 'missing' | 'error'>(
    'checking',
  );
  const [showSetup, setShowSetup] = useState(false);

  const checkApiKeyStatus = useCallback(async () => {
    try {
      // Test if the API key is configured by making a simple request
      const { error } = await supabase.functions.invoke('text-to-speech-elevenlabs', {
        body: {
          text: 'test',
          voice: 'Aria',
        },
      });

      if (error) {
        if (error.message?.includes('API key not configured')) {
          setKeyStatus('missing');
        } else {
          setKeyStatus('error');
        }
      } else {
        setKeyStatus('configured');
        if (onKeyConfigured) {
          onKeyConfigured();
        }
      }
    } catch (error) {
      console.error('Error checking API key status:', error);
      setKeyStatus('missing');
    }
  }, [onKeyConfigured]);

  useEffect(() => {
    checkApiKeyStatus();
  }, [checkApiKeyStatus]);

  const requestApiKey = () => {
    setShowSetup(true);
    toast.info('Please configure your ElevenLabs API key to enable voice features.');
  };

  if (keyStatus === 'checking') {
    return (
      <Card className="w-full max-w-md mx-auto">
        <CardContent className="flex items-center justify-center py-8">
          <div className="text-center">
            <Volume2 className="h-8 w-8 animate-pulse mx-auto mb-2 text-muted-foreground" />
            <p className="text-sm text-muted-foreground">Checking voice configuration...</p>
          </div>
        </CardContent>
      </Card>
    );
  }

  if (keyStatus === 'configured') {
    return (
      <Alert>
        <CheckCircle className="h-4 w-4" />
        <AlertDescription>
          Voice features are ready! ElevenLabs API is properly configured.
        </AlertDescription>
      </Alert>
    );
  }

  return (
    <Card className="w-full max-w-md mx-auto">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Key className="h-5 w-5" />
          Voice Setup Required
        </CardTitle>
      </CardHeader>

      <CardContent className="space-y-4">
        <Alert>
          <AlertTriangle className="h-4 w-4" />
          <AlertDescription>
            ElevenLabs API key is required for voice features. Please configure it to enable
            text-to-speech functionality.
          </AlertDescription>
        </Alert>

        <div className="space-y-2">
          <p className="text-sm text-muted-foreground">
            Voice features require an ElevenLabs API key to generate natural-sounding speech
            responses.
          </p>

          <div className="flex items-center gap-2">
            <Badge variant="outline">Free Tier Available</Badge>
            <Badge variant="outline">High Quality Voices</Badge>
          </div>
        </div>

        <div className="space-y-2">
          <Button className="w-full" onClick={requestApiKey} disabled={showSetup}>
            <Settings className="h-4 w-4 mr-2" />
            Configure ElevenLabs API Key
          </Button>

          {showSetup && (
            <div className="p-4 border rounded-lg bg-muted/50">
              <p className="text-sm mb-2">
                Please add your ElevenLabs API key in the Supabase project settings under Edge
                Function Secrets.
              </p>
              <p className="text-xs text-muted-foreground">
                Secret name: <code>ELEVENLABS_API_KEY</code>
              </p>
            </div>
          )}
        </div>

        <Button variant="outline" size="sm" onClick={checkApiKeyStatus} className="w-full">
          Check Again
        </Button>
      </CardContent>
    </Card>
  );
};
