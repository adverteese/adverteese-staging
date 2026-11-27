import React, { useState, useEffect } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Volume2, AlertTriangle, CheckCircle, Mic } from 'lucide-react';
import { toast } from 'sonner';
import logger from '@/lib/logger';

interface VoiceSetupProps {
  onSetupComplete?: () => void;
}

interface ExtendedWindow extends Window {
  webkitAudioContext?: typeof AudioContext;
}

export const VoiceSetup: React.FC<VoiceSetupProps> = ({ onSetupComplete }) => {
  const [micPermission, setMicPermission] = useState<'granted' | 'denied' | 'prompt' | null>(null);
  const [audioSupported, setAudioSupported] = useState(false);
  const [isTestingMic, setIsTestingMic] = useState(false);

  useEffect(() => {
    checkAudioSupport();
    checkMicPermission();
  }, []);

  const checkAudioSupport = () => {
    const hasGetUserMedia = !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia);
    const hasAudioContext = !!(
      window.AudioContext || (window as ExtendedWindow).webkitAudioContext
    );
    setAudioSupported(hasGetUserMedia && hasAudioContext);
  };

  const checkMicPermission = async () => {
    try {
      const permissions = await navigator.permissions.query({
        name: 'microphone' as PermissionName,
      });
      setMicPermission(permissions.state);

      permissions.onchange = () => {
        setMicPermission(permissions.state);
      };
    } catch {
      logger.warn('Permission API not supported');
      setMicPermission('prompt');
    }
  };

  const requestMicPermission = async () => {
    try {
      setIsTestingMic(true);
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          sampleRate: 24000,
          channelCount: 1,
          echoCancellation: true,
          noiseSuppression: true,
        },
      });

      // Stop the stream immediately after getting permission
      stream.getTracks().forEach((track) => track.stop());

      setMicPermission('granted');
      toast.success('Microphone access granted!');

      if (onSetupComplete) {
        onSetupComplete();
      }
    } catch (error) {
      logger.error('Error requesting microphone permission', error);
      setMicPermission('denied');
      toast.error('Microphone access denied. Voice features will not work.');
    } finally {
      setIsTestingMic(false);
    }
  };

  const testVoiceFeatures = async () => {
    try {
      setIsTestingMic(true);

      // Test audio playback
      const audioContext = new AudioContext();
      const oscillator = audioContext.createOscillator();
      const gainNode = audioContext.createGain();

      oscillator.connect(gainNode);
      gainNode.connect(audioContext.destination);

      oscillator.frequency.value = 440; // A4 note
      gainNode.gain.value = 0.1;

      oscillator.start();
      setTimeout(() => {
        oscillator.stop();
        audioContext.close();
      }, 200);

      toast.success('Audio test successful!');
    } catch (error) {
      logger.error('Audio test failed', error);
      toast.error('Audio test failed. Check your audio settings.');
    } finally {
      setIsTestingMic(false);
    }
  };

  const getStatusColor = (status: string) => {
    switch (status) {
      case 'granted':
        return 'bg-green-100 text-green-800 border-green-200';
      case 'denied':
        return 'bg-red-100 text-red-800 border-red-200';
      case 'prompt':
        return 'bg-yellow-100 text-yellow-800 border-yellow-200';
      default:
        return 'bg-gray-100 text-gray-800 border-gray-200';
    }
  };

  return (
    <Card className="w-full max-w-md mx-auto">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Volume2 className="h-5 w-5" />
          Voice Setup
        </CardTitle>
      </CardHeader>

      <CardContent className="space-y-4">
        {/* Audio Support Check */}
        <div className="flex items-center justify-between p-3 border rounded-lg">
          <div className="flex items-center gap-2">
            <Volume2 className="h-4 w-4" />
            <span className="text-sm">Audio Support</span>
          </div>
          <Badge variant={audioSupported ? 'default' : 'destructive'}>
            {audioSupported ? (
              <>
                <CheckCircle className="h-3 w-3 mr-1" />
                Supported
              </>
            ) : (
              <>
                <AlertTriangle className="h-3 w-3 mr-1" />
                Not Supported
              </>
            )}
          </Badge>
        </div>

        {/* Microphone Permission */}
        <div className="flex items-center justify-between p-3 border rounded-lg">
          <div className="flex items-center gap-2">
            <Mic className="h-4 w-4" />
            <span className="text-sm">Microphone</span>
          </div>
          <Badge className={getStatusColor(micPermission || 'unknown')}>
            {micPermission === 'granted' && (
              <>
                <CheckCircle className="h-3 w-3 mr-1" />
                Granted
              </>
            )}
            {micPermission === 'denied' && (
              <>
                <AlertTriangle className="h-3 w-3 mr-1" />
                Denied
              </>
            )}
            {micPermission === 'prompt' && (
              <>
                <AlertTriangle className="h-3 w-3 mr-1" />
                Permission Needed
              </>
            )}
            {!micPermission && 'Unknown'}
          </Badge>
        </div>

        {/* Actions */}
        <div className="space-y-2">
          {micPermission !== 'granted' && (
            <Button
              className="w-full"
              onClick={requestMicPermission}
              disabled={!audioSupported || isTestingMic}
            >
              <Mic className="h-4 w-4 mr-2" />
              {isTestingMic ? 'Testing...' : 'Enable Microphone'}
            </Button>
          )}

          {micPermission === 'granted' && (
            <Button
              variant="outline"
              className="w-full"
              onClick={testVoiceFeatures}
              disabled={isTestingMic}
            >
              <Volume2 className="h-4 w-4 mr-2" />
              {isTestingMic ? 'Testing...' : 'Test Audio'}
            </Button>
          )}
        </div>

        {/* Alerts */}
        {!audioSupported && (
          <Alert>
            <AlertTriangle className="h-4 w-4" />
            <AlertDescription>
              Your browser doesn't support the required audio features. Voice chat will not work.
            </AlertDescription>
          </Alert>
        )}

        {micPermission === 'denied' && (
          <Alert>
            <AlertTriangle className="h-4 w-4" />
            <AlertDescription>
              Microphone access is required for voice features. Please enable it in your browser
              settings.
            </AlertDescription>
          </Alert>
        )}

        {micPermission === 'granted' && audioSupported && (
          <Alert>
            <CheckCircle className="h-4 w-4" />
            <AlertDescription>
              Voice features are ready! You can now use voice chat.
            </AlertDescription>
          </Alert>
        )}
      </CardContent>
    </Card>
  );
};
