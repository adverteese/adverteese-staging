'use client';

import { useCallback, useEffect, useState } from 'react';
import { DashboardLayout } from '@/components/dashboard/EnhancedDashboardLayout';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Badge } from '@/components/ui/badge';
import { useToast } from '@/hooks/use-toast';
import { useAuth } from '@/hooks/useAuth';
import { supabase } from '@/integrations/supabase/client';
import { Mail, Send, FileText } from 'lucide-react';

interface TicketRow {
  id: string;
  subject: string;
  status: string;
  priority: string;
  created_at: string;
}

const formatTicketAge = (iso: string): string => {
  const diffMs = Date.now() - new Date(iso).getTime();
  const minutes = Math.floor(diffMs / 60000);
  if (!Number.isFinite(minutes) || minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes} minute${minutes === 1 ? '' : 's'} ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} hour${hours === 1 ? '' : 's'} ago`;
  const days = Math.floor(hours / 24);
  return `${days} day${days === 1 ? '' : 's'} ago`;
};

const STATUS_LABELS: Record<string, string> = {
  open: 'Open',
  in_progress: 'In Progress',
  resolved: 'Resolved',
  closed: 'Closed',
};

const Support = () => {
  const { toast } = useToast();
  const { user } = useAuth();
  const [loading, setLoading] = useState(false);
  const [tickets, setTickets] = useState<TicketRow[]>([]);
  const [ticketsLoading, setTicketsLoading] = useState(true);
  const [ticketForm, setTicketForm] = useState({
    subject: '',
    category: '',
    priority: '',
    description: '',
    email: '',
  });

  const loadTickets = useCallback(async () => {
    if (!user) {
      setTickets([]);
      setTicketsLoading(false);
      return;
    }
    const { data, error } = await supabase
      .from('support_tickets')
      .select('id, subject, status, priority, created_at')
      .order('created_at', { ascending: false })
      .limit(10);
    if (!error && data) setTickets(data);
    setTicketsLoading(false);
  }, [user]);

  useEffect(() => {
    void loadTickets();
  }, [loadTickets]);

  // Pre-fill the contact email from the signed-in account.
  useEffect(() => {
    if (user?.email) {
      setTicketForm((prev) => (prev.email ? prev : { ...prev, email: user.email ?? '' }));
    }
  }, [user]);

  const handleSubmitTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ticketForm.subject || !ticketForm.description || !ticketForm.email) {
      toast({
        title: 'Error',
        description: 'Please fill in all required fields',
        variant: 'destructive',
      });
      return;
    }

    setLoading(true);
    try {
      const { data, error } = await supabase.functions.invoke('create-support-ticket', {
        body: {
          subject: ticketForm.subject,
          description: ticketForm.description,
          email: ticketForm.email,
          category: ticketForm.category || 'other',
          priority: ticketForm.priority || 'medium',
        },
      });
      if (error || !data?.success) {
        throw new Error(data?.error || error?.message || 'Failed to create support ticket');
      }

      // The ticket is always saved. If our notification email to the team
      // failed, say so, so the client can also email us directly.
      toast(
        data.adminNotified === false
          ? {
              title: `Support ticket ${data.ticketRef ?? ''} saved`.trim(),
              description:
                "Your ticket is saved, but we couldn't send our team the alert email. Please also email admin@adverteese.com and quote your ticket number so it's seen quickly.",
            }
          : {
              title: `Support ticket ${data.ticketRef ?? ''} created`.trim(),
              description: "We'll get back to you within 24 hours.",
            },
      );

      setTicketForm({
        subject: '',
        category: '',
        priority: '',
        description: '',
        email: user?.email ?? '',
      });
      void loadTickets();
    } catch (err) {
      toast({
        title: 'Error',
        description: err instanceof Error ? err.message : 'Failed to create support ticket',
        variant: 'destructive',
      });
    } finally {
      setLoading(false);
    }
  };

  return (
    <DashboardLayout title="Support" subtitle="Get help with your account and technical issues">
      <div className="max-w-4xl mx-auto space-y-6">
        {/* How to reach us */}
        <Card>
          <CardContent className="flex flex-col gap-3 pt-6 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center space-x-3">
              <Mail className="w-5 h-5 text-primary" />
              <div>
                <p className="font-medium">Email &amp; support tickets</p>
                <p className="text-sm text-muted-foreground">
                  Create a ticket below, or email admin@adverteese.com. We reply within 24 hours.
                </p>
              </div>
            </div>
            <Button asChild variant="outline">
              <a href="#create-ticket">Create a ticket</a>
            </Button>
          </CardContent>
        </Card>

        {/* Create Support Ticket */}
        <Card id="create-ticket">
          <CardHeader>
            <CardTitle className="flex items-center space-x-2">
              <FileText className="w-5 h-5" />
              <span>Create Support Ticket</span>
            </CardTitle>
            <p className="text-sm text-muted-foreground">
              Describe your issue in detail and we'll help you resolve it
            </p>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSubmitTicket} className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label htmlFor="email">Email Address *</Label>
                  <Input
                    id="email"
                    type="email"
                    placeholder="your@email.com"
                    value={ticketForm.email}
                    onChange={(e) =>
                      setTicketForm((prev) => ({
                        ...prev,
                        email: e.target.value,
                      }))
                    }
                    required
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="category">Category</Label>
                  <Select
                    value={ticketForm.category}
                    onValueChange={(value) =>
                      setTicketForm((prev) => ({ ...prev, category: value }))
                    }
                  >
                    <SelectTrigger>
                      <SelectValue placeholder="Select category" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="technical">Technical Issue</SelectItem>
                      <SelectItem value="billing">Billing & Payments</SelectItem>
                      <SelectItem value="account">Account Management</SelectItem>
                      <SelectItem value="ads">Ad Related</SelectItem>
                      <SelectItem value="feature">Feature Request</SelectItem>
                      <SelectItem value="other">Other</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label htmlFor="subject">Subject *</Label>
                  <Input
                    id="subject"
                    placeholder="Brief description of your issue"
                    value={ticketForm.subject}
                    onChange={(e) =>
                      setTicketForm((prev) => ({
                        ...prev,
                        subject: e.target.value,
                      }))
                    }
                    required
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="priority">Priority</Label>
                  <Select
                    value={ticketForm.priority}
                    onValueChange={(value) =>
                      setTicketForm((prev) => ({ ...prev, priority: value }))
                    }
                  >
                    <SelectTrigger>
                      <SelectValue placeholder="Select priority" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="low">Low</SelectItem>
                      <SelectItem value="medium">Medium</SelectItem>
                      <SelectItem value="high">High</SelectItem>
                      <SelectItem value="urgent">Urgent</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <div className="space-y-2">
                <Label htmlFor="description">Description *</Label>
                <Textarea
                  id="description"
                  placeholder="Please provide a detailed description of your issue, including any error messages and steps to reproduce..."
                  rows={5}
                  value={ticketForm.description}
                  onChange={(e) =>
                    setTicketForm((prev) => ({
                      ...prev,
                      description: e.target.value,
                    }))
                  }
                  required
                />
              </div>

              <Button type="submit" disabled={loading} className="w-full">
                <Send className="w-4 h-4 mr-2" />
                {loading ? 'Creating Ticket...' : 'Create Support Ticket'}
              </Button>
            </form>
          </CardContent>
        </Card>

        {/* Recent Tickets */}
        <Card>
          <CardHeader>
            <CardTitle>Your Recent Tickets</CardTitle>
            <p className="text-sm text-muted-foreground">
              Track the status of your support requests
            </p>
          </CardHeader>
          <CardContent>
            <div className="space-y-3">
              {tickets.map((ticket) => (
                <div
                  key={ticket.id}
                  className="flex items-center justify-between p-3 border rounded-lg"
                >
                  <div className="flex items-center space-x-3">
                    <div
                      className={`w-3 h-3 rounded-full ${
                        ticket.status === 'resolved' || ticket.status === 'closed'
                          ? 'bg-green-500'
                          : ticket.status === 'in_progress'
                            ? 'bg-blue-500'
                            : 'bg-gray-400'
                      }`}
                    />
                    <div>
                      <p className="font-medium">{ticket.subject}</p>
                      <p className="text-sm text-muted-foreground">
                        T-{ticket.id.slice(0, 8).toUpperCase()} • Created{' '}
                        {formatTicketAge(ticket.created_at)}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center space-x-2">
                    <Badge
                      variant={
                        ticket.priority === 'high' || ticket.priority === 'urgent'
                          ? 'destructive'
                          : 'secondary'
                      }
                    >
                      {ticket.priority}
                    </Badge>
                    <Badge
                      variant={
                        ticket.status === 'resolved' || ticket.status === 'closed'
                          ? 'default'
                          : 'secondary'
                      }
                    >
                      {STATUS_LABELS[ticket.status] ?? ticket.status}
                    </Badge>
                  </div>
                </div>
              ))}
              {!ticketsLoading && tickets.length === 0 && (
                <p className="text-center text-muted-foreground py-8">No support tickets yet</p>
              )}
            </div>
          </CardContent>
        </Card>
      </div>
    </DashboardLayout>
  );
};

export default Support;
