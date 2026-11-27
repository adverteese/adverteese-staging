import React, { useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import SimpleVoiceChat from '@/components/voice/SimpleVoiceChat';
import {
  MessageCircle,
  Headphones,
  Sparkles,
  TrendingUp,
  Target,
  Lightbulb,
  X,
  Minimize2,
  Maximize2,
} from 'lucide-react';

interface VoiceAssistantContext {
  page?: 'dashboard' | 'analytics' | 'create-ad';
  [key: string]: unknown;
}

interface FloatingVoiceAssistantProps {
  userId?: string;
  context?: VoiceAssistantContext;
}

const FloatingVoiceAssistant: React.FC<FloatingVoiceAssistantProps> = ({ userId, context }) => {
  const [isOpen, setIsOpen] = useState(false);
  const [isMinimized, setIsMinimized] = useState(false);

  const getContextualWelcome = () => {
    switch (context?.page) {
      case 'dashboard':
        return "I'm your voice-enabled closed-loop AI marketing assistant. Speak or type and we'll work through generate -> deploy -> measure -> learn -> regenerate together. What should we tackle first?";
      case 'analytics':
        return "📊 I can help you understand your analytics through voice or text. Try asking me 'What's my best performing ad?' or 'How can I improve my click rate?'";
      case 'create-ad':
        return '🎯 Ready to create amazing ads? I can help generate copy, suggest audiences, and predict performance. Just ask me what you need!';
      default:
        return "Hello! I'm your voice-enabled closed-loop AI assistant. I can guide creative generation, deployment, measurement, and regeneration across every channel. Want to start with voice or text?";
    }
  };

  const getQuickActions = () => {
    const actions = [];

    switch (context?.page) {
      case 'dashboard':
        actions.push(
          {
            icon: TrendingUp,
            label: 'Analyze Performance',
            prompt: 'Analyze my current ad performance',
          },
          {
            icon: Sparkles,
            label: 'Optimization Tips',
            prompt: 'Give me optimization suggestions',
          },
        );
        break;
      case 'analytics':
        actions.push(
          {
            icon: Target,
            label: 'Top Performers',
            prompt: 'Show me my top performing ads',
          },
          {
            icon: Lightbulb,
            label: 'Insights',
            prompt: 'What insights can you provide from my data?',
          },
        );
        break;
      case 'create-ad':
        actions.push(
          {
            icon: Sparkles,
            label: 'Generate Copy',
            prompt: 'Help me create compelling ad copy',
          },
          {
            icon: Target,
            label: 'Audience Ideas',
            prompt: 'Suggest target audiences for my ad',
          },
        );
        break;
    }

    return actions;
  };

  if (!isOpen) {
    return (
      <div className="fixed bottom-6 right-6 z-50">
        <Button
          onClick={() => setIsOpen(true)}
          className="h-16 w-16 rounded-full shadow-lg bg-gradient-to-r from-primary to-primary/80 hover:from-primary/90 hover:to-primary/70 border-2 border-white"
          size="icon"
        >
          <div className="relative">
            <Headphones className="h-7 w-7" />
            <div className="absolute -top-1 -right-1 w-3 h-3 bg-green-500 rounded-full animate-pulse" />
          </div>
        </Button>
      </div>
    );
  }

  return (
    <div
      className={`fixed bottom-6 right-6 z-50 transition-all duration-300 ${
        isMinimized ? 'w-80 h-16' : 'w-[28rem] h-[600px]'
      }`}
    >
      <Card className="h-full shadow-2xl border-2 border-primary/20">
        <CardHeader className="pb-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <div className="relative">
                <Headphones className="h-6 w-6 text-primary" />
                <div className="absolute -top-1 -right-1 w-2 h-2 bg-green-500 rounded-full animate-pulse" />
              </div>
              <div>
                <CardTitle className="text-lg">Voice AI Assistant</CardTitle>
                <Badge variant="secondary" className="text-xs">
                  <Sparkles className="h-3 w-3 mr-1" />
                  Voice + Text Ready
                </Badge>
              </div>
            </div>
            <div className="flex gap-1">
              <Button
                variant="ghost"
                size="icon"
                className="h-8 w-8"
                onClick={() => setIsMinimized(!isMinimized)}
              >
                {isMinimized ? (
                  <Maximize2 className="h-4 w-4" />
                ) : (
                  <Minimize2 className="h-4 w-4" />
                )}
              </Button>
              <Button
                variant="ghost"
                size="icon"
                className="h-8 w-8"
                onClick={() => setIsOpen(false)}
              >
                <X className="h-4 w-4" />
              </Button>
            </div>
          </div>
        </CardHeader>

        {!isMinimized && (
          <CardContent className="flex flex-col h-full pb-3">
            <Tabs defaultValue="voice" className="flex-1 flex flex-col">
              <TabsList className="grid w-full grid-cols-2">
                <TabsTrigger value="voice" className="flex items-center gap-2">
                  <Headphones className="h-4 w-4" />
                  Voice Chat
                </TabsTrigger>
                <TabsTrigger value="quick" className="flex items-center gap-2">
                  <MessageCircle className="h-4 w-4" />
                  Quick Help
                </TabsTrigger>
              </TabsList>

              <TabsContent value="voice" className="flex-1 mt-3">
                <SimpleVoiceChat userId={userId} context={context} />
              </TabsContent>

              <TabsContent value="quick" className="flex-1 mt-3">
                <div className="space-y-4">
                  <div className="p-4 bg-muted/50 rounded-lg">
                    <p className="text-sm">{getContextualWelcome()}</p>
                  </div>

                  <div className="space-y-2">
                    <h4 className="text-sm font-medium">Quick Actions:</h4>
                    {getQuickActions().map((action, index) => (
                      <Button
                        key={index}
                        variant="outline"
                        size="sm"
                        className="w-full justify-start"
                        onClick={() => {
                          // Switch to voice tab and send the prompt
                          // This could be enhanced to actually send the message
                        }}
                      >
                        <action.icon className="h-4 w-4 mr-2" />
                        {action.label}
                      </Button>
                    ))}
                  </div>

                  <div className="p-3 bg-blue-50 dark:bg-blue-900/20 rounded-lg">
                    <div className="flex items-center gap-2 mb-2">
                      <Headphones className="h-4 w-4 text-blue-600" />
                      <span className="text-sm font-medium text-blue-900 dark:text-blue-100">
                        Voice Features
                      </span>
                    </div>
                    <ul className="text-xs text-blue-700 dark:text-blue-200 space-y-1">
                      <li>• Real-time voice conversations</li>
                      <li>• Smart function calling</li>
                      <li>• Performance analysis</li>
                      <li>• Ad optimization suggestions</li>
                    </ul>
                  </div>
                </div>
              </TabsContent>
            </Tabs>
          </CardContent>
        )}
      </Card>
    </div>
  );
};

export default FloatingVoiceAssistant;
