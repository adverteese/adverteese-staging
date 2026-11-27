import React, { useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Input } from '@/components/ui/input';
import { Mic, MicOff, Volume2, VolumeX, MessageCircle, Send } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';

interface Message {
  id: string;
  type: 'user' | 'assistant';
  content: string;
  timestamp: Date;
  isAudio?: boolean;
}

interface SimpleVoiceChatProps {
  userId?: string;
  context?: Record<string, unknown>;
}

const SimpleVoiceChat: React.FC<SimpleVoiceChatProps> = ({ userId, context }) => {
  const [messages, setMessages] = useState<Message[]>([
    {
      id: '1',
      type: 'assistant',
      content: 'Hello! You can speak to me or type your questions. How can I help you today?',
      timestamp: new Date(),
    },
  ]);
  const [isRecording, setIsRecording] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [inputText, setInputText] = useState('');
  const [isLoading, setIsLoading] = useState(false);

  const startRecording = async () => {
    try {
      await navigator.mediaDevices.getUserMedia({
        audio: {
          sampleRate: 24000,
          channelCount: 1,
          echoCancellation: true,
          noiseSuppression: true,
        },
      });

      setIsRecording(true);
      toast.success('Recording started - speak now!');

      // Simple recording simulation for now
      setTimeout(() => {
        stopRecording();
        handleVoiceMessage('Voice message recorded');
      }, 3000);
    } catch (error) {
      console.error('Error accessing microphone:', error);
      toast.error('Could not access microphone. Please check permissions.');
    }
  };

  const stopRecording = () => {
    setIsRecording(false);
    toast.info('Recording stopped');
  };

  const handleVoiceMessage = async (transcribedText: string) => {
    const userMessage: Message = {
      id: Date.now().toString(),
      type: 'user',
      content: transcribedText,
      timestamp: new Date(),
      isAudio: true,
    };

    setMessages((prev) => [...prev, userMessage]);
    await processMessage(transcribedText);
  };

  const handleTextMessage = async () => {
    if (!inputText.trim() || isLoading) return;

    const userMessage: Message = {
      id: Date.now().toString(),
      type: 'user',
      content: inputText.trim(),
      timestamp: new Date(),
      isAudio: false,
    };

    setMessages((prev) => [...prev, userMessage]);
    setInputText('');
    await processMessage(userMessage.content);
  };

  const processMessage = async (content: string) => {
    setIsLoading(true);

    try {
      const { data, error } = await supabase.functions.invoke('ai-assistant', {
        body: {
          message: content,
          context: {
            ...context,
            userId,
            voiceEnabled: true,
          },
        },
      });

      if (error) throw error;

      const assistantMessage: Message = {
        id: (Date.now() + 1).toString(),
        type: 'assistant',
        content: data.response || 'I apologize, but I encountered an error.',
        timestamp: new Date(),
      };

      setMessages((prev) => [...prev, assistantMessage]);

      // Generate and play audio response if not muted
      if (assistantMessage.content && !isMuted) {
        await generateAndPlayAudio(assistantMessage.content);
      }
    } catch (error) {
      console.error('Error processing message:', error);
      toast.error('Failed to process message');
    } finally {
      setIsLoading(false);
    }
  };

  const generateAndPlayAudio = async (text: string) => {
    try {
      setIsPlaying(true);

      // Generate audio using ElevenLabs
      const { data, error } = await supabase.functions.invoke('text-to-speech-elevenlabs', {
        body: {
          text: text,
          voice: 'Aria', // Default voice
          model: 'eleven_turbo_v2_5',
        },
      });

      if (error) throw error;

      if (data.audioContent) {
        await playAudioResponse(data.audioContent);
      }
    } catch (error) {
      console.error('Error generating audio:', error);
      toast.error('Could not generate audio response');
      setIsPlaying(false);
    }
  };

  const playAudioResponse = async (audioContent: string) => {
    try {
      // Convert base64 to audio and play
      const audioData = atob(audioContent);
      const audioArray = new Uint8Array(audioData.length);
      for (let i = 0; i < audioData.length; i++) {
        audioArray[i] = audioData.charCodeAt(i);
      }

      const audioBlob = new Blob([audioArray], { type: 'audio/mpeg' });
      const audioUrl = URL.createObjectURL(audioBlob);
      const audio = new Audio(audioUrl);

      audio.onended = () => {
        setIsPlaying(false);
        URL.revokeObjectURL(audioUrl);
      };

      audio.onerror = () => {
        console.error('Error playing audio');
        setIsPlaying(false);
        URL.revokeObjectURL(audioUrl);
      };

      await audio.play();
    } catch (error) {
      console.error('Error playing audio:', error);
      setIsPlaying(false);
    }
  };

  const handleKeyPress = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleTextMessage();
    }
  };

  return (
    <Card className="w-full h-[600px] flex flex-col">
      <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
        <CardTitle className="flex items-center gap-2">
          <MessageCircle className="h-5 w-5 text-primary" />
          Voice Assistant
        </CardTitle>
        <div className="flex items-center gap-2">
          <Badge variant={isRecording ? 'destructive' : 'secondary'}>
            {isRecording ? 'Recording' : 'Ready'}
          </Badge>
          <Button variant="ghost" size="sm" onClick={() => setIsMuted(!isMuted)}>
            {isMuted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
          </Button>
        </div>
      </CardHeader>

      <CardContent className="flex-1 flex flex-col p-4 space-y-4">
        {/* Messages */}
        <ScrollArea className="flex-1 pr-4">
          <div className="space-y-4">
            {messages.map((message) => (
              <div
                key={message.id}
                className={`flex ${message.type === 'user' ? 'justify-end' : 'justify-start'}`}
              >
                <div
                  className={`max-w-[75%] rounded-lg px-3 py-2 ${
                    message.type === 'user' ? 'bg-primary text-primary-foreground' : 'bg-muted'
                  }`}
                >
                  <div className="flex items-center gap-2 text-xs opacity-70 mb-1">
                    {message.isAudio && <Volume2 className="h-3 w-3" />}
                    {message.timestamp.toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </div>
                  <div className="text-sm">{message.content}</div>
                </div>
              </div>
            ))}
            {isLoading && (
              <div className="flex justify-start">
                <div className="bg-muted rounded-lg px-3 py-2">
                  <div className="text-sm">Thinking...</div>
                </div>
              </div>
            )}
          </div>
        </ScrollArea>

        {/* Voice Controls */}
        <div className="flex items-center justify-center gap-4 p-4 border rounded-lg">
          <Button
            variant={isRecording ? 'destructive' : 'default'}
            size="lg"
            onClick={isRecording ? stopRecording : startRecording}
            disabled={isLoading}
            className="rounded-full w-16 h-16"
          >
            {isRecording ? <MicOff className="h-6 w-6" /> : <Mic className="h-6 w-6" />}
          </Button>

          {isPlaying && (
            <Badge variant="secondary" className="animate-pulse">
              Playing response...
            </Badge>
          )}
        </div>

        {/* Text Input */}
        <div className="flex items-center space-x-2">
          <Input
            value={inputText}
            onChange={(e) => setInputText(e.target.value)}
            onKeyPress={handleKeyPress}
            placeholder="Or type your message here..."
            disabled={isLoading}
            className="flex-1"
          />
          <Button size="sm" onClick={handleTextMessage} disabled={!inputText.trim() || isLoading}>
            <Send className="h-4 w-4" />
          </Button>
        </div>
      </CardContent>
    </Card>
  );
};

export default SimpleVoiceChat;
