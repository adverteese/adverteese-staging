// @ts-nocheck
import React, { useState, useEffect } from 'react';
import { Button } from '@/components/ui/button';
import { useToast } from '@/hooks/use-toast';
import { supabase } from '@/integrations/supabase/client';
import { Play, Pause, Volume2, VolumeX } from 'lucide-react';
import { sanitizeText } from '@/utils/htmlSanitizer';

interface TextToSpeechProps {
  text: string;
  voice?: string;
  className?: string;
}

const TextToSpeech: React.FC<TextToSpeechProps> = ({
  text,
  voice = '9BWtsMINqrJLrRacOk9x', // Aria voice
  className = '',
}) => {
  const [isPlaying, setIsPlaying] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [audio, setAudio] = useState<HTMLAudioElement | null>(null);
  const [isMuted, setIsMuted] = useState(false);
  const { toast } = useToast();

  useEffect(() => {
    return () => {
      if (audio) {
        audio.pause();
        audio.src = '';
      }
    };
  }, [audio]);

  const handleTextToSpeech = async () => {
    if (isPlaying && audio) {
      audio.pause();
      setIsPlaying(false);
      return;
    }

    if (audio && !audio.ended) {
      audio.play();
      setIsPlaying(true);
      return;
    }

    // Validate text length before sending
    if (text.length > 10000) {
      toast({
        title: 'Content too long',
        description: 'Please try with shorter content (max 10,000 characters)',
        variant: 'destructive',
      });
      return;
    }

    try {
      setIsLoading(true);

      // Clean the text before sending to avoid HTML issues
      const cleanText = sanitizeText(text);

      const { data, error } = await supabase.functions.invoke('text-to-speech', {
        body: {
          text: cleanText,
          voice_id: voice,
          model_id: 'eleven_turbo_v2_5',
        },
      });

      if (error) throw error;

      if (data?.audio_url) {
        const newAudio = new Audio(data.audio_url);

        newAudio.addEventListener('loadstart', () => setIsLoading(true));
        newAudio.addEventListener('canplay', () => setIsLoading(false));
        newAudio.addEventListener('play', () => setIsPlaying(true));
        newAudio.addEventListener('pause', () => setIsPlaying(false));
        newAudio.addEventListener('ended', () => {
          setIsPlaying(false);
          setAudio(null);
        });
        newAudio.addEventListener('error', (e) => {
          console.error('Audio error:', e);
          setIsPlaying(false);
          setIsLoading(false);
          toast({
            title: 'Audio Error',
            description: 'Failed to play audio',
            variant: 'destructive',
          });
        });

        newAudio.volume = isMuted ? 0 : 0.8;
        setAudio(newAudio);

        await newAudio.play();
      }
    } catch (error) {
      console.error('Text-to-speech error:', error);

      // Provide more specific error messages
      let errorMessage = 'Failed to generate speech';
      if (error?.message?.includes('call stack')) {
        errorMessage = 'Content too large for processing. Please try with shorter text.';
      } else if (error?.message?.includes('413')) {
        errorMessage = 'Generated audio is too large. Please try with shorter content.';
      } else if (error?.message?.includes('API key')) {
        errorMessage = 'ElevenLabs API key issue. Please check your configuration.';
      }

      toast({
        title: 'Text-to-Speech Error',
        description: errorMessage,
        variant: 'destructive',
      });
    } finally {
      setIsLoading(false);
    }
  };

  const toggleMute = () => {
    if (audio) {
      const newMuted = !isMuted;
      audio.volume = newMuted ? 0 : 0.8;
      setIsMuted(newMuted);
    }
  };

  if (!text.trim()) return null;

  return (
    <div className={`flex items-center gap-2 ${className}`}>
      <Button
        variant="outline"
        size="sm"
        onClick={handleTextToSpeech}
        disabled={isLoading}
        className="flex items-center gap-2"
      >
        {isLoading ? (
          <div className="animate-spin h-4 w-4 border-2 border-primary border-t-transparent rounded-full" />
        ) : isPlaying ? (
          <Pause className="h-4 w-4" />
        ) : (
          <Play className="h-4 w-4" />
        )}
        {isLoading ? 'Loading...' : isPlaying ? 'Pause' : 'Listen'}
      </Button>

      {audio && (
        <Button variant="ghost" size="sm" onClick={toggleMute} className="p-2">
          {isMuted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
        </Button>
      )}
    </div>
  );
};

export default TextToSpeech;
