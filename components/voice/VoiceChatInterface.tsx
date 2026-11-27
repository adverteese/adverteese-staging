import React, { useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Input } from '@/components/ui/input';
import { Separator } from '@/components/ui/separator';
import { useVoiceChat } from '@/hooks/useVoiceChat';
import {
  Mic,
  MicOff,
  Send,
  Volume2,
  Trash2,
  Loader2,
  AlertCircle,
  Headphones,
  MessageSquare,
} from 'lucide-react';

interface VoiceChatContext {
  [key: string]: unknown;
}

interface VoiceChatInterfaceProps {
  userId?: string;
  context?: VoiceChatContext;
  className?: string;
}

const VoiceChatInterface: React.FC<VoiceChatInterfaceProps> = ({
  userId,
  context,
  className = '',
}) => {
  const [textInput, setTextInput] = useState('');
  const [isMinimized, setIsMinimized] = useState(false);

  const {
    messages,
    isConnected,
    isRecording,
    isPlaying,
    error,
    startRecording,
    stopRecording,
    sendTextMessage,
    clearMessages,
  } = useVoiceChat({ userId, context });

  const handleSendText = () => {
    if (textInput.trim()) {
      sendTextMessage(textInput.trim());
      setTextInput('');
    }
  };

  const handleKeyPress = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSendText();
    }
  };

  const formatTime = (date: Date) => {
    return date.toLocaleTimeString('en-US', {
      hour12: false,
      hour: '2-digit',
      minute: '2-digit',
    });
  };

  return (
    <Card className={`w-full max-w-2xl ${className}`}>
      <CardHeader className="pb-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="flex items-center gap-2">
              <Headphones className="h-5 w-5 text-primary" />
              <CardTitle className="text-lg">Voice AI Assistant</CardTitle>
            </div>
            <div className="flex items-center gap-2">
              <div
                className={`w-2 h-2 rounded-full ${
                  isConnected ? 'bg-green-500' : 'bg-red-500'
                } animate-pulse`}
              />
              <span className="text-xs text-muted-foreground">
                {isConnected ? 'Connected' : 'Disconnected'}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-1">
            {isPlaying && (
              <Badge variant="secondary" className="text-xs">
                <Volume2 className="h-3 w-3 mr-1" />
                Playing
              </Badge>
            )}
            {isRecording && (
              <Badge variant="destructive" className="text-xs">
                <Mic className="h-3 w-3 mr-1" />
                Recording
              </Badge>
            )}
            <Button variant="ghost" size="sm" onClick={() => setIsMinimized(!isMinimized)}>
              {isMinimized ? '▲' : '▼'}
            </Button>
          </div>
        </div>

        {error && (
          <div className="flex items-center gap-2 p-3 bg-destructive/10 border border-destructive/20 rounded-lg">
            <AlertCircle className="h-4 w-4 text-destructive" />
            <span className="text-sm text-destructive">{error}</span>
          </div>
        )}
      </CardHeader>

      {!isMinimized && (
        <CardContent>
          {/* Messages */}
          <ScrollArea className="h-80 mb-4 pr-4">
            <div className="space-y-4">
              {messages.length === 0 ? (
                <div className="text-center py-8 text-muted-foreground">
                  <Headphones className="h-12 w-12 mx-auto mb-3 opacity-50" />
                  <p className="text-sm">Start a voice conversation or type a message</p>
                  <p className="text-xs mt-1">
                    Click the microphone to speak or use the text input below
                  </p>
                </div>
              ) : (
                messages.map((message) => (
                  <div
                    key={message.id}
                    className={`flex ${message.type === 'user' ? 'justify-end' : 'justify-start'}`}
                  >
                    <div
                      className={`max-w-[80%] rounded-lg p-3 ${
                        message.type === 'user' ? 'bg-primary text-primary-foreground' : 'bg-muted'
                      }`}
                    >
                      <div className="flex items-center gap-2 mb-1">
                        {message.isAudio ? (
                          <Volume2 className="h-3 w-3" />
                        ) : (
                          <MessageSquare className="h-3 w-3" />
                        )}
                        <span className="text-xs opacity-70">{formatTime(message.timestamp)}</span>
                      </div>
                      <p className="text-sm whitespace-pre-wrap break-words">{message.content}</p>
                    </div>
                  </div>
                ))
              )}
            </div>
          </ScrollArea>

          <Separator className="mb-4" />

          {/* Controls */}
          <div className="space-y-3">
            {/* Voice Controls */}
            <div className="flex items-center justify-center gap-3">
              <Button
                size="lg"
                variant={isRecording ? 'destructive' : 'default'}
                className="h-12 w-12 rounded-full"
                onClick={isRecording ? stopRecording : startRecording}
                disabled={!isConnected}
              >
                {isRecording ? <MicOff className="h-5 w-5" /> : <Mic className="h-5 w-5" />}
              </Button>

              <div className="text-center">
                <p className="text-xs text-muted-foreground">
                  {isRecording ? 'Click to stop recording' : 'Click to start talking'}
                </p>
                {isRecording && (
                  <div className="flex items-center justify-center gap-1 mt-1">
                    <div className="w-1 h-1 bg-red-500 rounded-full animate-pulse" />
                    <div className="w-1 h-1 bg-red-500 rounded-full animate-pulse delay-100" />
                    <div className="w-1 h-1 bg-red-500 rounded-full animate-pulse delay-200" />
                  </div>
                )}
              </div>

              <Button
                size="sm"
                variant="outline"
                onClick={clearMessages}
                disabled={messages.length === 0}
              >
                <Trash2 className="h-4 w-4" />
              </Button>
            </div>

            {/* Text Input */}
            <div className="flex gap-2">
              <Input
                placeholder="Or type your message..."
                value={textInput}
                onChange={(e) => setTextInput(e.target.value)}
                onKeyPress={handleKeyPress}
                disabled={!isConnected}
                className="flex-1"
              />
              <Button
                onClick={handleSendText}
                disabled={!textInput.trim() || !isConnected}
                size="icon"
              >
                <Send className="h-4 w-4" />
              </Button>
            </div>

            {/* Status Info */}
            <div className="text-xs text-muted-foreground text-center">
              {!isConnected ? (
                <span className="flex items-center justify-center gap-1">
                  <Loader2 className="h-3 w-3 animate-spin" />
                  Connecting to AI assistant...
                </span>
              ) : (
                <span>🎙️ Voice-enabled AI assistant ready • Powered by OpenAI Realtime API</span>
              )}
            </div>
          </div>
        </CardContent>
      )}
    </Card>
  );
};

export default VoiceChatInterface;
