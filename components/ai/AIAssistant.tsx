// @ts-nocheck
import React, { useState, useEffect, useRef, useCallback } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Badge } from '@/components/ui/badge';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import {
  MessageCircle,
  Send,
  X,
  Minimize2,
  Lightbulb,
  TrendingUp,
  Target,
  Zap,
  ThumbsUp,
  ThumbsDown,
  Loader2,
  Trash,
} from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { useToast } from '@/components/ui/use-toast';

interface MessageActionItem {
  type: string;
  label: string;
  action?: () => void;
  data?: {
    action: string;
    params?: Record<string, unknown>;
  };
}

interface AgentActionResult {
  name: string;
  success: boolean;
  summary: string;
  error?: string;
}

interface Message {
  id: string;
  content: string;
  role: 'user' | 'assistant';
  timestamp: Date;
  suggestions?: string[];
  actionItems?: MessageActionItem[];
  agentActions?: AgentActionResult[];
}

interface AIAssistantProps {
  context?: {
    page?: string;
    adId?: string;
    userId?: string;
  };
}

// Utility to truncate long strings for session titles. If the string exceeds
// the maxLength, it trims and appends an ellipsis.
function truncateText(text: string, maxLength: number): string {
  if (text.length <= maxLength) return text;
  return text.slice(0, maxLength).trim() + '…';
}

const formatAgentActionName = (value: string) =>
  value
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/\b\w/g, (char) => char.toUpperCase())
    .trim();

type MessageMetadataRecord = {
  suggestions?: unknown;
  actionItems?: unknown;
  agentActions?: unknown;
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const parseStringList = (value: unknown): string[] | undefined => {
  if (!Array.isArray(value)) return undefined;
  const entries = value
    .map((entry) => (typeof entry === 'string' ? entry.trim() : ''))
    .filter((entry) => entry.length > 0);
  return entries.length > 0 ? entries : undefined;
};

const parseActionItems = (value: unknown): MessageActionItem[] | undefined => {
  if (!Array.isArray(value)) return undefined;
  const entries: MessageActionItem[] = [];
  for (const entry of value) {
    if (!isRecord(entry)) continue;
    const record = entry as Record<string, unknown>;
    const rawData = record.data;
    const data =
      isRecord(rawData) && typeof rawData.action === 'string'
        ? {
            action: rawData.action,
            params: isRecord(rawData.params) ? (rawData.params as Record<string, unknown>) : undefined,
          }
        : undefined;
    const label =
      (typeof record.label === 'string' ? record.label.trim() : '') || data?.action || 'View Insight';
    entries.push({
      type: typeof record.type === 'string' ? record.type : 'insight',
      label,
      data,
    });
  }
  return entries.length > 0 ? entries : undefined;
};

const parseAgentActions = (value: unknown): AgentActionResult[] | undefined => {
  if (!Array.isArray(value)) return undefined;
  const entries: AgentActionResult[] = [];
  for (const entry of value) {
    if (!isRecord(entry)) continue;
    const record = entry as Record<string, unknown>;
    const summary = typeof record.summary === 'string' ? record.summary : '';
    if (!summary) continue;
    entries.push({
      name: typeof record.name === 'string' ? record.name : 'agent_action',
      success: Boolean(record.success),
      summary,
      error: typeof record.error === 'string' ? record.error : undefined,
    });
  }
  return entries.length > 0 ? entries : undefined;
};

const AIAssistant: React.FC<AIAssistantProps> = ({ context }) => {
  const assistantName = 'Anabel';
  const assistantInitials = assistantName.slice(0, 2).toUpperCase();
  const [isOpen, setIsOpen] = useState(false);
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);

  // Manage which view is visible: 'chat' for the current conversation or
  // 'history' to browse past sessions. Defaults to chat.
  const [activeTab, setActiveTab] = useState<'chat' | 'history'>('chat');
  // List of past sessions fetched from Supabase for the logged‑in user. Each
  // entry contains the session id, optional page context and created_at. The
  // UI derives a display title from this data.
  const [sessionList, setSessionList] = useState<
    { id: string; page_context: string | null; created_at: string; title?: string }[]
  >([]);
  const [isHistoryLoading, setIsHistoryLoading] = useState(false);
  const { toast } = useToast();
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const messagesRef = useRef<Message[]>([]);
  const hasInitializedRef = useRef(false);
  const lastContextPageRef = useRef<string | undefined>(context?.page);

  // Store per‑message feedback to enable simple thumbs up/down. This
  // empowers users to express whether a response was helpful or not.
  const [feedback, setFeedback] = useState<Record<string, 'positive' | 'negative'>>({});

  // Track the current active session id. When loading a past conversation
  // from history, this is set to that session so subsequent messages are
  // persisted to the same session in Supabase. When starting a new chat,
  // this is reset to null and a new session will be created on the next
  // request.
  const [currentSessionId, setCurrentSessionId] = useState<string | null>(null);

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  useEffect(() => {
    messagesRef.current = messages;
    scrollToBottom();
  }, [messages]);

  // Fetch all past conversation sessions for the current user from Supabase.
  // Sessions are ordered with the most recent first. Each entry contains
  // session id, created_at timestamp and optional page_context.
  const fetchSessions = useCallback(async () => {
    if (!context?.userId) return;
    try {
      setIsHistoryLoading(true);
      const { data, error } = await supabase
        .from('ai_assistant_sessions')
        .select('id, created_at, page_context')
        .eq('user_id', context.userId)
        .order('created_at', { ascending: false })
        .limit(20);
      if (error) {
        console.error('Failed to load conversation history', error);
        toast({ title: 'Error loading history', description: error.message ?? '', variant: 'destructive' });
        return;
      }
      const sessions = (data ?? []) as { id: string; created_at: string; page_context: string | null }[];
      // For each session, derive a title. If a page context exists, we
      // capitalize it. Otherwise, fetch the first message snippet for this
      // session to serve as a title. This allows users to recognise
      // conversations even when no page context is saved. We limit the
      // snippet length to 40 characters.
      const enrichedSessions: {
        id: string;
        created_at: string;
        page_context: string | null;
        title: string;
      }[] = [];
      for (const session of sessions) {
        let title: string = '';
        if (session.page_context && session.page_context.trim().length > 0) {
          const trimmed = session.page_context.trim();
          title = `${trimmed.charAt(0).toUpperCase()}${trimmed.slice(1)}`;
        } else {
          // Fetch the earliest message for this session to use as a title
          // snippet. We only call the database when the user has a userId.
          const { data: msgData, error: msgError } = await supabase
            .from('ai_assistant_messages')
            .select('content')
            .eq('session_id', session.id)
            .order('created_at', { ascending: true })
            .limit(1);
          if (msgError) {
            console.error('Failed to load first message for session', session.id, msgError);
            title = 'Conversation';
          } else if (msgData && msgData[0] && typeof msgData[0].content === 'string') {
            title = truncateText(msgData[0].content, 40);
          } else {
            title = 'Conversation';
          }
        }
        enrichedSessions.push({ ...session, title });
      }
      setSessionList(enrichedSessions);
    } catch (err: unknown) {
      console.error('Error fetching history sessions', err);
    } finally {
      setIsHistoryLoading(false);
    }
  }, [context?.userId, toast]);

  // When the History tab is active, load conversation sessions for the current
  // user. This runs whenever the assistant is open and the history view
  // becomes active.
  useEffect(() => {
    if (isOpen && activeTab === 'history') {
      fetchSessions();
    }
  }, [isOpen, activeTab, fetchSessions]);
  const getContextualWelcome = useCallback(() => {
    switch (context?.page) {
      case 'dashboard':
        return `Welcome back! I'm ${assistantName}, your closed-loop AI marketing assistant. I can surface generate -> deploy -> measure -> learn -> regenerate insights so your campaigns keep compounding. Where should we focus first?`;
      case 'analytics':
        return `Reviewing analytics? I'm ${assistantName}. Let's interpret the measure -> learn stages together so we can translate CTR, CPC, ROAS, engagement, and view-time into clear next actions.`;
      case 'create-ad':
        return `Launching something new? I'm ${assistantName}, and I'll help the closed-loop system generate variants, align targeting, and prep the feedback loop so each iteration outperforms the last.`;
      case 'pricing':
        return `Exploring plans? I'm ${assistantName}. I can outline how each tier unlocks more of the closed-loop AI advertising workflow so you can pick the right fit.`;
      default:
        return `Hello! I'm ${assistantName}, your closed-loop AI advertising assistant. I connect creative generation, deployment, measurement, and regeneration so we can keep improving your campaigns together. How can I help today?`;
    }
  }, [assistantName, context]);

  const getContextualSuggestions = useCallback(() => {
    switch (context?.page) {
      case 'dashboard':
        return [
          'Analyze my top performing ads',
          'Suggest optimizations for my campaigns',
          'Help me understand my analytics',
          'Create a new high-converting ad',
        ];
      case 'analytics':
        return [
          'Explain my performance trends',
          'Identify my best performing content',
          'Suggest improvements for low performers',
          'Predict future performance',
        ];
      case 'create-ad':
        return [
          'Generate ad copy for my business',
          'Suggest target audiences',
          'Predict ad performance',
          'Create multiple ad variations',
        ];
      default:
        return [
          'How can I improve my ad performance?',
          "What's the best time to post my ads?",
          'Help me write better ad copy',
          'Analyze my competition',
        ];
    }
  }, [context]);

  // Removed hard-coded fallback generator. If an error occurs during the API
  // request, a generic error message is displayed instead.

  const initializeConversation = useCallback(
    async (userMessage: Message) => {
      const history = [...messagesRef.current, userMessage].slice(-5);

      setMessages((prev) => [...prev, userMessage]);
      setInput('');
      setIsLoading(true);

      try {
        const response = await supabase.functions.invoke('ai-assistant', {
          body: {
            message: userMessage.content,
            context: {
              ...context,
              conversationHistory: history,
              // Pass the current session id so the backend can persist to the
              // same session when resuming a conversation. When null, the
              // server will create a new session.
              sessionId: currentSessionId ?? undefined,
            },
          },
        });

        if (response.error) throw response.error;

        const rawData = (response.data ?? {}) as Record<string, unknown>;
        const responseContent =
          typeof rawData.response === 'string' && rawData.response.trim().length > 0
            ? rawData.response
            : "I wasn't able to generate a detailed response just yet. Please try again.";

        const suggestionsArray = parseStringList(rawData.suggestions) ?? [];
        const actionItemsArray = (parseActionItems(rawData.actionItems) ?? []).slice(0, 3);
        const agentActionsArray = parseAgentActions(rawData.agentActions) ?? [];

        const assistantMessage: Message = {
          id: (Date.now() + 1).toString(),
          content: responseContent,
          role: 'assistant',
          timestamp: new Date(),
          suggestions: suggestionsArray.length > 0 ? suggestionsArray : undefined,
          actionItems: actionItemsArray.length > 0 ? actionItemsArray : undefined,
          agentActions: agentActionsArray.length > 0 ? agentActionsArray : undefined,
        };

        setMessages((prev) => [...prev, assistantMessage]);
      } catch (error) {
        console.error('AI Assistant error:', error);

        // Display a generic error message to the user when the AI assistant fails
        // to respond. We no longer rely on hard-coded fallback content.
        const assistantMessage: Message = {
          id: (Date.now() + 1).toString(),
          content:
            "I'm sorry, I encountered an error processing your request. Please try again soon.",
          role: 'assistant',
          timestamp: new Date(),
        };
        setMessages((prev) => [...prev, assistantMessage]);
        toast({
          title: 'Anabel is unavailable',
          description: 'Anabel could not process your request at this time.',
          variant: 'destructive',
        });
      } finally {
        setIsLoading(false);
      }
    },
    [context, toast, currentSessionId],
  );

  const handleSubmit = useCallback(
    async (e?: React.FormEvent, customInput?: string) => {
      e?.preventDefault();
      const messageContent = customInput || input.trim();

      if (!messageContent || isLoading) return;

      const userMessage: Message = {
        id: Date.now().toString(),
        content: messageContent,
        role: 'user',
        timestamp: new Date(),
      };

      await initializeConversation(userMessage);
    },
    [input, isLoading, initializeConversation],
  );

  // Micro‑feedback handler. Records a positive or negative rating for a
  // specific message. This could be extended to persist feedback.
  const handleFeedback = (id: string, value: 'positive' | 'negative') => {
    setFeedback((prev) => ({ ...prev, [id]: value }));
    // TODO: send feedback to backend
  };

  // Cancel the current request. When invoked during loading, this adds an
  // assistant message acknowledging the cancellation and clears loading.
  const handleCancel = () => {
    const cancelMsg: Message = {
      id: (Date.now() + 1).toString(),
      content: "Okay, I've cancelled that request. Feel free to ask me anything else!",
      role: 'assistant',
      timestamp: new Date(),
    };
    setMessages((prev) => [...prev, cancelMsg]);
    setIsLoading(false);
  };

  const handleClose = useCallback(() => {
    setIsOpen(false);
    setActiveTab('chat');
  }, []);

  const handleMinimize = useCallback(() => {
    handleClose();
  }, [handleClose]);
  // Load a specific session's messages and resume the conversation. This
  // retrieves all messages tied to the given session id from Supabase,
  // reconstructs them into Message objects with suggestions and agent actions
  // metadata and then populates the chat. When loaded, the assistant will
  // switch to the chat tab and expand the window.
  const handleSessionClick = useCallback(
    async (sessionId: string) => {
      try {
        const { data, error } = await supabase
          .from('ai_assistant_messages')
          .select('id, role, content, metadata, created_at')
          .eq('session_id', sessionId)
          .order('created_at', { ascending: true });
        if (error) {
          console.error('Failed to load messages for session', sessionId, error);
          toast({ title: 'Error loading conversation', description: error.message ?? '', variant: 'destructive' });
          return;
        }
        const msgs: Message[] = [];
        for (const row of data ?? []) {
          if (!isRecord(row)) continue;
          const meta = ((row.metadata as MessageMetadataRecord | null) ?? {}) as MessageMetadataRecord;
          const roleValue = row.role;
          const role: 'user' | 'assistant' = roleValue === 'user' || roleValue === 'assistant' ? roleValue : 'assistant';
          if (typeof row.content !== 'string') continue;
          const idValue = row.id;
          const id =
            typeof idValue === 'string'
              ? idValue
              : typeof idValue === 'number'
                ? String(idValue)
                : `session-${sessionId}-${msgs.length}`;
          const createdAt = typeof row.created_at === 'string' ? row.created_at : new Date().toISOString();
          const suggestions = parseStringList(meta.suggestions);
          const actionItems = parseActionItems(meta.actionItems);
          const agentActions = parseAgentActions(meta.agentActions);
          msgs.push({
            id,
            content: row.content,
            role,
            timestamp: new Date(createdAt),
            suggestions,
            actionItems,
            agentActions,
          });
        }
        // Display the session messages and open the chat view
        setMessages(msgs);
        setIsOpen(true);
        setActiveTab('chat');
        // Set the current session id so future requests continue this conversation
        setCurrentSessionId(sessionId);
      } catch (err: unknown) {
        console.error('Error loading session', err);
      }
    },
    [toast],
  );

  const handleSuggestionClick = useCallback(
    (suggestion: string) => {
      setInput(suggestion);
      handleSubmit(null, suggestion);
    },
    [handleSubmit],
  );

  const getContextualActions = useCallback((): MessageActionItem[] => {
    const actions: MessageActionItem[] = [];

    if (context?.page === 'create-ad') {
      actions.push({
        type: 'generate',
        label: 'Generate AI Ad Copy',
        action: () => handleSuggestionClick('Generate ad copy for my business'),
      });
    }

    if (context?.page === 'analytics' || context?.page === 'dashboard') {
      actions.push({
        type: 'analyze',
        label: 'Analyze Performance',
        action: () => handleSuggestionClick('Analyze my ad performance'),
      });
    }

    return actions;
  }, [context, handleSuggestionClick]);

  const buildWelcomeMessage = useCallback((): Message => {
    return {
      id: Date.now().toString(),
      content: getContextualWelcome(),
      role: 'assistant',
      timestamp: new Date(),
      suggestions: getContextualSuggestions(),
      actionItems: getContextualActions(),
    };
  }, [getContextualWelcome, getContextualSuggestions, getContextualActions]);

  const resetToWelcome = useCallback(() => {
    const welcomeMessage = buildWelcomeMessage();
    setMessages([welcomeMessage]);
    setFeedback({});
    setCurrentSessionId(null);
    hasInitializedRef.current = true;
    lastContextPageRef.current = context?.page;
  }, [buildWelcomeMessage, context?.page]);

  // Delete a specific conversation session by id and reset the UI when needed.
  const handleDeleteSession = useCallback(
    async (sessionId: string, event?: React.MouseEvent) => {
      // Prevent the click from also triggering the session load handler
      event?.stopPropagation();
      if (!context?.userId) {
        toast({ title: 'Unable to delete', description: 'You must be logged in to delete sessions.', variant: 'destructive' });
        return;
      }
      try {
        // Delete all messages for this session
        const { error: msgError } = await supabase
          .from('ai_assistant_messages')
          .delete()
          .eq('session_id', sessionId)
          .eq('user_id', context.userId);
        if (msgError) {
          console.error('Failed to delete session messages', msgError);
          toast({ title: 'Error deleting messages', description: msgError.message ?? '', variant: 'destructive' });
          return;
        }
        // Delete the session record itself
        const { error: sessionError } = await supabase
          .from('ai_assistant_sessions')
          .delete()
          .eq('id', sessionId)
          .eq('user_id', context.userId);
        if (sessionError) {
          console.error('Failed to delete session', sessionError);
          toast({ title: 'Error deleting conversation', description: sessionError.message ?? '', variant: 'destructive' });
          return;
        }
        // Remove from local session list
        setSessionList((prev) => prev.filter((s) => s.id !== sessionId));
        // If this session is currently active, clear the chat and reset
        if (currentSessionId === sessionId) {
          resetToWelcome();
        }
        toast({ title: 'Conversation deleted', description: 'The chat history has been removed.', variant: 'default' });
      } catch (err: unknown) {
        console.error('Error deleting session', err);
        toast({
          title: 'Error deleting conversation',
          description: err instanceof Error ? err.message : 'Unknown error',
          variant: 'destructive',
        });
      }
    },
    [context?.userId, currentSessionId, resetToWelcome, toast],
  );

  useEffect(() => {
    const contextPageChanged = lastContextPageRef.current !== context?.page;

    if (!isOpen) {
      hasInitializedRef.current = false;
      if (contextPageChanged) {
        lastContextPageRef.current = context?.page;
      }
      return;
    }

    if (!hasInitializedRef.current || contextPageChanged) {
      resetToWelcome();
    }
  }, [isOpen, context?.page, resetToWelcome]);

  if (!context?.userId) {
    return null;
  }

  if (!isOpen) {
    return (
      <Button
        onClick={() => setIsOpen(true)}
        className="fixed bottom-6 right-6 h-14 w-14 rounded-full shadow-lg z-50 bg-primary hover:bg-primary/90"
        size="icon"
        aria-label={`Open ${assistantName}`}
      >
        <MessageCircle className="h-6 w-6" />
      </Button>
    );
  }

  return (
    <div className="fixed bottom-0 left-0 right-0 z-50 w-full h-[80vh] max-h-[calc(100vh-2rem)] overflow-y-hidden p-4 transition-all duration-300 sm:h-[600px] sm:max-h-[calc(100vh-3rem)] sm:p-6 lg:top-0 lg:bottom-0 lg:left-auto lg:right-0 lg:h-screen lg:max-h-none lg:w-[36rem] lg:max-w-[45vw] lg:overflow-visible xl:w-[40rem] xl:max-w-[40vw] 2xl:w-[44rem] 2xl:max-w-[36vw]">
      <Card className="flex h-full flex-col overflow-hidden shadow-xl border-2">
        <CardHeader className="pb-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Avatar className="h-8 w-8">
                <AvatarFallback className="bg-primary text-primary-foreground">
                  {assistantInitials}
                </AvatarFallback>
              </Avatar>
              <div>
                <CardTitle className="text-sm">{assistantName}</CardTitle>
                <Badge variant="secondary" className="text-xs">
                  <Zap className="h-3 w-3 mr-1" />
                  Online
                </Badge>
              </div>
            </div>
            <div className="flex items-center gap-2">
              {/* Tabs to switch between Chat and History views */}
              <Button
                variant="ghost"
                size="sm"
                className={
                  activeTab === 'chat'
                    ? 'h-7 px-2 border-b-2 border-primary text-primary'
                    : 'h-7 px-2 text-muted-foreground hover:text-primary'
                }
                onClick={() => setActiveTab('chat')}
              >
                Chat
              </Button>
              <Button
                variant="ghost"
                size="sm"
                className={
                  activeTab === 'history'
                    ? 'h-7 px-2 border-b-2 border-primary text-primary'
                    : 'h-7 px-2 text-muted-foreground hover:text-primary'
                }
                onClick={() => setActiveTab('history')}
              >
                History
              </Button>
              <Button
                variant="ghost"
                size="icon"
                className="h-8 w-8"
                onClick={handleMinimize}
              >
                <Minimize2 className="h-4 w-4" />
              </Button>
              <Button
                variant="ghost"
                size="icon"
                className="h-8 w-8"
                onClick={handleClose}
              >
                <X className="h-4 w-4" />
              </Button>
            </div>
          </div>
        </CardHeader>

        <CardContent className="flex h-full flex-col pb-3 overflow-hidden">
            {activeTab === 'chat' ? (
              <div className="mt-3 flex flex-1 min-h-0 flex-col">
                <ScrollArea className="flex-1 pr-4">
                  <div className="space-y-4">
                    {messages.map((message) => (
                      <div
                        key={message.id}
                        className={`flex ${message.role === 'user' ? 'justify-end' : 'justify-start'}`}
                      >
                        <div
                          className={`max-w-[88%] rounded-lg p-3 lg:max-w-[92%] ${
                            message.role === 'user' ? 'bg-primary text-primary-foreground' : 'bg-muted'
                          }`}
                        >
                          <p className="text-sm whitespace-pre-wrap break-words">{message.content}</p>

                          {message.suggestions && (
                            <div className="mt-2 space-y-1">
                              {message.suggestions.map((suggestion, index) => (
                                <Button
                                  key={index}
                                  variant="ghost"
                                  size="sm"
                                  className="h-auto p-1 text-xs hover:bg-background/20 justify-start"
                                  onClick={() => handleSuggestionClick(suggestion)}
                                >
                                  <Lightbulb className="h-3 w-3 mr-1" />
                                  {suggestion}
                                </Button>
                              ))}
                            </div>
                          )}

                          {message.actionItems && (
                            <div className="mt-2 flex flex-wrap gap-1">
                              {message.actionItems.map((action, index) => (
                                <Button
                                  key={index}
                                  variant="secondary"
                                  size="sm"
                                  className="h-6 text-xs"
                                  disabled={!action.action && !action.label && !action.data?.action}
                                  onClick={() => {
                                    if (action.action) {
                                      action.action();
                                      return;
                                    }
                                    const fallback = action.label || action.data?.action?.replace(/_/g, ' ');
                                    if (fallback) {
                                      handleSuggestionClick(fallback);
                                    }
                                  }}
                                >
                                  {action.type === 'generate' && <TrendingUp className="h-3 w-3 mr-1" />}
                                  {action.type === 'analyze' && <Target className="h-3 w-3 mr-1" />}
                                  {action.type === 'deploy' && <Send className="h-3 w-3 mr-1" />}
                                  {action.type !== 'generate' && action.type !== 'analyze' && action.type !== 'deploy' && <Lightbulb className="h-3 w-3 mr-1" />}
                                  {action.label}
                                </Button>
                              ))}
                            </div>
                          )}

                          {message.agentActions && message.agentActions.length > 0 && (
                            <div className="mt-3 space-y-2">
                              {message.agentActions.map((action, index) => (
                                <div
                                  key={index}
                                  className={`rounded-md border p-2 text-xs leading-relaxed ${
                                    action.success ? 'border-emerald-500/40 text-emerald-700 dark:text-emerald-300' : 'border-amber-500/40 text-amber-700 dark:text-amber-300'
                                  }`}
                                >
                                  <p className="font-medium">
                                    {formatAgentActionName(action.name)} {action.success ? '✓' : '⚠️'}
                                  </p>
                                  <p className="mt-1">{action.summary}</p>
                                  {action.error && !action.success && (
                                    <p className="mt-1 text-muted-foreground">{action.error}</p>
                                  )}
                                </div>
                              ))}
                            </div>
                          )}

                          {/* Micro‑feedback controls for assistant messages. These buttons
                              allow the user to quickly rate the helpfulness of the response. */}
                          {message.role === 'assistant' && (
                            <div className="mt-3 flex items-center gap-3 text-muted-foreground text-xs">
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                onClick={() => handleFeedback(message.id, 'positive')}
                                title="Helpful"
                                className={
                                  feedback[message.id] === 'positive'
                                    ? 'flex items-center gap-1 text-emerald-600 font-medium'
                                    : 'flex items-center gap-1 hover:text-emerald-600'
                                }
                              >
                                <ThumbsUp className="h-4 w-4" />
                                <span>Helpful</span>
                              </Button>
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                onClick={() => handleFeedback(message.id, 'negative')}
                                title="Not helpful"
                                className={
                                  feedback[message.id] === 'negative'
                                    ? 'flex items-center gap-1 text-rose-600 font-medium'
                                    : 'flex items-center gap-1 hover:text-rose-600'
                                }
                              >
                                <ThumbsDown className="h-4 w-4" />
                                <span>Not helpful</span>
                              </Button>
                            </div>
                          )}
                        </div>
                      </div>
                    ))}
                    {isLoading && (
                      <div className="flex justify-start">
                        <div className="bg-muted rounded-lg p-3">
                          <p className="text-xs mb-1 text-muted-foreground">{assistantName} is thinking…</p>
                          <div className="flex space-x-1">
                            <div className="w-2 h-2 bg-muted-foreground rounded-full animate-bounce" />
                            <div className="w-2 h-2 bg-muted-foreground rounded-full animate-bounce delay-100" />
                            <div className="w-2 h-2 bg-muted-foreground rounded-full animate-bounce delay-200" />
                          </div>
                        </div>
                      </div>
                    )}
                    <div ref={messagesEndRef} />
                  </div>
                </ScrollArea>

                <form onSubmit={handleSubmit} className="flex gap-2 mt-3">
                  <Input
                    value={input}
                    onChange={(e) => setInput(e.target.value)}
                    placeholder="Ask me anything…"
                    className="flex-1"
                    disabled={isLoading}
                  />
                  {isLoading ? (
                    <div className="flex items-center gap-2">
                      <Button type="button" variant="outline" onClick={handleCancel} className="h-10">
                        Cancel
                      </Button>
                      <Button type="submit" size="icon" disabled className="h-10 w-10">
                        <Loader2 className="h-4 w-4 animate-spin" />
                      </Button>
                    </div>
                  ) : (
                    <Button type="submit" size="icon" disabled={!input.trim()} className="h-10 w-10">
                      <Send className="h-4 w-4" />
                    </Button>
                  )}
                </form>
              </div>
            ) : (
              <div className="mt-3 flex-1 overflow-y-auto pr-4">
                {isHistoryLoading ? (
                  <p className="text-sm text-muted-foreground">Loading conversations…</p>
                ) : sessionList.length === 0 ? (
                  <p className="text-sm text-muted-foreground">No past conversations yet.</p>
                ) : (
                  <div className="space-y-4">
                    {sessionList.map((session) => {
                      // Use the precomputed title. If unavailable, fall back to
                      // "Conversation". Format the creation date nicely.
                      const title = session.title && session.title.trim().length > 0
                        ? session.title
                        : 'Conversation';
                      const date = new Date(session.created_at);
                      const formatted = date.toLocaleString();
                      return (
                        <div
                          key={session.id}
                          className="border rounded-lg p-3 bg-muted/50 hover:bg-muted/70"
                        >
                          <div className="flex justify-between items-start gap-2">
                            <div
                              className="flex-1 cursor-pointer"
                              onClick={() => handleSessionClick(session.id)}
                            >
                              <p className="font-medium text-sm">{title}</p>
                              <p className="text-xs text-muted-foreground">{formatted}</p>
                            </div>
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              className="h-6 w-6 text-muted-foreground hover:text-destructive"
                              onClick={(e) => handleDeleteSession(session.id, e)}
                            >
                              <Trash className="h-4 w-4" />
                            </Button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
        </CardContent>
      </Card>
    </div>
  );
};

export default AIAssistant;
