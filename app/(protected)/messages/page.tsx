'use client';

import { useState, useEffect, useCallback } from 'react';
import { useAuth } from '@/hooks/useAuth';
import { supabase } from '@/integrations/supabase/client';
import { DashboardLayout } from '@/components/dashboard/EnhancedDashboardLayout';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Textarea } from '@/components/ui/textarea';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogTrigger,
} from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { Mail, MailOpen, Reply, Trash2, Eye, MessageSquare } from 'lucide-react';
import { formatDistanceToNow } from 'date-fns';
import { toast } from 'sonner';
import type { AppProtectedMessagesPageNotificationMetadata as NotificationMetadata, AppProtectedMessagesPageMessage as Message } from '@/types/pages/protected-messages';


const Messages = () => {
  const { user } = useAuth();
  const [messages, setMessages] = useState<Message[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedMessage, setSelectedMessage] = useState<Message | null>(null);
  const [replyContent, setReplyContent] = useState('');
  const [replyLoading, setReplyLoading] = useState(false);

  const fetchMessages = useCallback(async () => {
    try {
      const { data: messagesData, error } = await supabase
        .from('messages')
        .select(
          '*, ads(title,unique_slug), sender_profile:profiles!sender_id(first_name,last_name,email)',
        )
        .eq('recipient_id', user?.id || '')
        .order('created_at', { ascending: false });

      if (error) throw error;

      const guestMessages = (messagesData || []).filter((msg) => !msg.sender_id);
      let metadataMap: Record<string, NotificationMetadata> = {};

      if (guestMessages.length > 0) {
        const guestIds = guestMessages.map((msg) => msg.id);
        const { data: notificationsData, error: notificationsError } = await supabase
          .from('notifications')
          .select('metadata')
          .eq('user_id', user?.id || '')
          .eq('type', 'message')
          .in('metadata->>messageId', guestIds);

        if (notificationsError) throw notificationsError;

        metadataMap = Object.fromEntries(
          (notificationsData || []).map((n) => [
            (n.metadata as NotificationMetadata).messageId,
            n.metadata as NotificationMetadata,
          ]),
        );
      }

      const processedMessages = (messagesData || []).map((message) => {
        if (message.sender_id) {
          return message;
        }

        const metadata = metadataMap[message.id];
        return {
          ...message,
          guest_info: {
            name: metadata?.senderName || 'Guest User',
            email: metadata?.senderEmail || 'Email not provided',
            phone: metadata?.senderPhone,
          },
        };
      });

      setMessages(processedMessages as Message[]);
    } catch (error) {
      console.error('Error fetching messages:', error);
      toast.error('Failed to load messages');
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    if (user) {
      fetchMessages();

      // Set up real-time subscription for new messages
      const channel = supabase
        .channel('messages-changes')
        .on(
          'postgres_changes',
          {
            event: 'INSERT',
            schema: 'public',
            table: 'messages',
            filter: `recipient_id=eq.${user.id}`,
          },
          () => {
            // Refresh messages when new ones arrive
            fetchMessages();
            toast.info('New message received');
          },
        )
        .subscribe();

      return () => {
        supabase.removeChannel(channel);
      };
    }
  }, [user, fetchMessages]);

  const markAsRead = async (messageId: string) => {
    try {
      const { error } = await supabase
        .from('messages')
        .update({ is_read: true })
        .eq('id', messageId);

      if (error) throw error;

      setMessages((prev) =>
        prev.map((msg) => (msg.id === messageId ? { ...msg, is_read: true } : msg)),
      );
    } catch (error) {
      console.error('Error marking message as read:', error);
    }
  };

  const deleteMessage = async (messageId: string) => {
    try {
      const { error } = await supabase.from('messages').delete().eq('id', messageId);

      if (error) throw error;

      setMessages((prev) => prev.filter((msg) => msg.id !== messageId));
      toast.success('Message deleted');
    } catch (error) {
      console.error('Error deleting message:', error);
      toast.error('Failed to delete message');
    }
  };

  const sendReply = async () => {
    if (!selectedMessage || !replyContent.trim()) return;

    setReplyLoading(true);
    try {
      // Only allow replies to messages from registered users (those with sender_id)
      if (!selectedMessage.sender_id) {
        toast.error(
          'Cannot reply to guest messages. Please contact them directly via their provided email.',
        );
        return;
      }

      const { error } = await supabase.from('messages').insert([
        {
          sender_id: user?.id,
          recipient_id: selectedMessage.sender_id,
          ad_id: selectedMessage.ad_id,
          subject: `Re: ${selectedMessage.subject}`,
          content: replyContent,
        },
      ]);

      if (error) throw error;

      toast.success('Reply sent successfully');
      setReplyContent('');
      setSelectedMessage(null);
    } catch (error) {
      console.error('Error sending reply:', error);
      toast.error('Failed to send reply');
    } finally {
      setReplyLoading(false);
    }
  };

  const unreadCount = messages.filter((msg) => !msg.is_read).length;

  if (loading) {
    return (
      <DashboardLayout title="Messages">
        <div className="flex items-center justify-center min-h-[60vh]">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary"></div>
        </div>
      </DashboardLayout>
    );
  }

  return (
    <DashboardLayout
      title="Messages"
      subtitle={`${messages.length} total messages, ${unreadCount} unread`}
    >
      <div className="space-y-6">
        {/* Summary Cards */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <Card>
            <CardContent className="p-6">
              <div className="flex items-center space-x-2">
                <Mail className="w-5 h-5 text-primary" />
                <div>
                  <p className="text-sm text-muted-foreground">Total Messages</p>
                  <p className="text-2xl font-bold">{messages.length}</p>
                </div>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="p-6">
              <div className="flex items-center space-x-2">
                <MailOpen className="w-5 h-5 text-green-600" />
                <div>
                  <p className="text-sm text-muted-foreground">Unread</p>
                  <p className="text-2xl font-bold text-green-600">{unreadCount}</p>
                </div>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="p-6">
              <div className="flex items-center space-x-2">
                <MessageSquare className="w-5 h-5 text-blue-600" />
                <div>
                  <p className="text-sm text-muted-foreground">Read</p>
                  <p className="text-2xl font-bold text-blue-600">
                    {messages.length - unreadCount}
                  </p>
                </div>
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Messages List */}
        <Card>
          <CardHeader>
            <CardTitle>All Messages</CardTitle>
          </CardHeader>
          <CardContent>
            {messages.length > 0 ? (
              <div className="space-y-4">
                {messages.map((message) => (
                  <div
                    key={message.id}
                    className={`p-4 border rounded-lg transition-colors hover:bg-muted/50 ${
                      !message.is_read ? 'bg-primary/5 border-primary/20' : ''
                    }`}
                  >
                    <div className="flex items-start justify-between">
                      <div className="flex-1 space-y-2">
                        <div className="flex items-center space-x-2">
                          <h4 className="font-medium">{message.subject}</h4>
                          {!message.is_read && (
                            <Badge
                              variant="secondary"
                              className="bg-primary text-primary-foreground"
                            >
                              New
                            </Badge>
                          )}
                        </div>

                        {/* Sender Info */}
                        <div className="text-sm text-muted-foreground">
                          {message.sender_id ? (
                            <span>
                              From:{' '}
                              <span className="font-medium">
                                {message.sender_profile?.first_name}{' '}
                                {message.sender_profile?.last_name}
                              </span>{' '}
                              ({message.sender_profile?.email})
                            </span>
                          ) : (
                            <span>
                              From:{' '}
                              <span className="font-medium">
                                {message.guest_info?.name || 'Guest User'}
                              </span>{' '}
                              ({message.guest_info?.email || 'Email not provided'})
                              {message.guest_info?.phone && (
                                <span> • Phone: {message.guest_info.phone}</span>
                              )}
                            </span>
                          )}
                        </div>

                        <p className="text-sm text-muted-foreground">
                          Regarding:{' '}
                          <span className="font-medium">{message.ads?.title || 'Unknown Ad'}</span>
                        </p>
                        <p className="text-sm text-muted-foreground line-clamp-2">
                          {message.content}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          {formatDistanceToNow(new Date(message.created_at), {
                            addSuffix: true,
                          })}
                        </p>
                      </div>

                      <div className="flex items-center space-x-2 ml-4">
                        <Dialog>
                          <DialogTrigger asChild>
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => {
                                setSelectedMessage(message);
                                if (!message.is_read) {
                                  markAsRead(message.id);
                                }
                              }}
                            >
                              <Eye className="w-4 h-4" />
                            </Button>
                          </DialogTrigger>
                          <DialogContent className="max-w-2xl">
                            <DialogHeader>
                              <DialogTitle>{message.subject}</DialogTitle>
                              <DialogDescription>
                                Review the message details and reply to the sender.
                              </DialogDescription>
                            </DialogHeader>
                            <div className="space-y-4">
                              <div>
                                {/* Message Details */}
                                <div className="mb-4 p-3 bg-muted/50 rounded-lg">
                                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2 text-sm">
                                    <div>
                                      <span className="font-medium">From: </span>
                                      {message.sender_id ? (
                                        <span>
                                          {message.sender_profile?.first_name}{' '}
                                          {message.sender_profile?.last_name}
                                        </span>
                                      ) : (
                                        <span>{message.guest_info?.name || 'Guest User'}</span>
                                      )}
                                    </div>
                                    <div>
                                      <span className="font-medium">Email: </span>
                                      {message.sender_id
                                        ? message.sender_profile?.email
                                        : message.guest_info?.email || 'Email not provided'}
                                    </div>
                                    {message.guest_info?.phone && (
                                      <div>
                                        <span className="font-medium">Phone: </span>
                                        {message.guest_info.phone}
                                      </div>
                                    )}
                                    <div>
                                      <span className="font-medium">Regarding: </span>
                                      {message.ads?.title || 'Unknown Ad'}
                                    </div>
                                  </div>
                                </div>

                                <p className="text-sm text-muted-foreground mb-4">
                                  Received{' '}
                                  {formatDistanceToNow(new Date(message.created_at), {
                                    addSuffix: true,
                                  })}
                                </p>
                                <div className="p-4 bg-muted rounded-lg">
                                  <p className="whitespace-pre-wrap">{message.content}</p>
                                </div>
                              </div>

                              <div className="space-y-2">
                                <Label htmlFor="reply">Send Reply</Label>
                                <Textarea
                                  id="reply"
                                  placeholder="Type your reply..."
                                  value={replyContent}
                                  onChange={(e) => setReplyContent(e.target.value)}
                                  rows={4}
                                />
                                <div className="flex space-x-2">
                                  {selectedMessage?.sender_id ? (
                                    <Button
                                      onClick={sendReply}
                                      disabled={!replyContent.trim() || replyLoading}
                                      size="sm"
                                    >
                                      <Reply className="w-4 h-4 mr-2" />
                                      {replyLoading ? 'Sending...' : 'Send Reply'}
                                    </Button>
                                  ) : (
                                    <p className="text-sm text-muted-foreground">
                                      This is a guest message. Contact{' '}
                                      {selectedMessage?.guest_info?.name || 'the sender'} directly
                                      at {selectedMessage?.guest_info?.email || 'their email'}.
                                    </p>
                                  )}
                                </div>
                              </div>
                            </div>
                          </DialogContent>
                        </Dialog>

                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => deleteMessage(message.id)}
                          className="text-destructive hover:text-destructive"
                        >
                          <Trash2 className="w-4 h-4" />
                        </Button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="text-center py-8">
                <Mail className="w-12 h-12 text-muted-foreground mx-auto mb-4" />
                <h3 className="font-medium mb-2">No messages yet</h3>
                <p className="text-muted-foreground">
                  Messages from people interested in your ads will appear here
                </p>
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </DashboardLayout>
  );
};

export default Messages;
