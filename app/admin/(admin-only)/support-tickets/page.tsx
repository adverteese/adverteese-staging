'use client';

import { useCallback, useEffect, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { DashboardLayout } from '@/components/dashboard/EnhancedDashboardLayout';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { useToast } from '@/hooks/use-toast';

interface Ticket {
  id: string;
  user_id: string;
  contact_email: string;
  subject: string;
  description: string;
  category: string;
  priority: string;
  status: string;
  created_at: string;
}

const STATUS_OPTIONS = [
  { value: 'open', label: 'Open' },
  { value: 'in_progress', label: 'In Progress' },
  { value: 'resolved', label: 'Resolved' },
  { value: 'closed', label: 'Closed' },
];

const ticketRef = (id: string) => `T-${id.slice(0, 8).toUpperCase()}`;

export default function AdminSupportTicketsPage() {
  const { toast } = useToast();
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<string>('active');
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [savingId, setSavingId] = useState<string | null>(null);

  const loadTickets = useCallback(async () => {
    setLoading(true);
    const { data, error } = await supabase
      .from('support_tickets')
      .select(
        'id, user_id, contact_email, subject, description, category, priority, status, created_at',
      )
      .order('created_at', { ascending: false })
      .limit(200);
    if (error) {
      toast({
        title: 'Could not load tickets',
        description: error.message,
        variant: 'destructive',
      });
    } else {
      setTickets(data ?? []);
    }
    setLoading(false);
  }, [toast]);

  useEffect(() => {
    void loadTickets();
  }, [loadTickets]);

  const updateStatus = async (ticket: Ticket, status: string) => {
    setSavingId(ticket.id);
    const previous = ticket.status;
    setTickets((current) => current.map((t) => (t.id === ticket.id ? { ...t, status } : t)));
    const { error } = await supabase.from('support_tickets').update({ status }).eq('id', ticket.id);
    if (error) {
      setTickets((current) =>
        current.map((t) => (t.id === ticket.id ? { ...t, status: previous } : t)),
      );
      toast({
        title: 'Could not update the ticket',
        description: error.message,
        variant: 'destructive',
      });
    } else {
      toast({ title: `${ticketRef(ticket.id)} marked ${status.replace('_', ' ')}` });
    }
    setSavingId(null);
  };

  const visible = tickets.filter((t) =>
    filter === 'all'
      ? true
      : filter === 'active'
        ? t.status === 'open' || t.status === 'in_progress'
        : t.status === filter,
  );

  return (
    <DashboardLayout
      title="Support Tickets"
      subtitle="Requests from clients. Reply by email, then update the status here."
    >
      <div className="space-y-4">
        <div className="flex items-center gap-3">
          <Select value={filter} onValueChange={setFilter}>
            <SelectTrigger className="w-48">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="active">Open &amp; in progress</SelectItem>
              <SelectItem value="all">All tickets</SelectItem>
              {STATUS_OPTIONS.map((o) => (
                <SelectItem key={o.value} value={o.value}>
                  {o.label} only
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Button variant="outline" size="sm" onClick={() => void loadTickets()} disabled={loading}>
            Refresh
          </Button>
        </div>

        <Card>
          <CardContent className="divide-y p-0">
            {visible.map((ticket) => (
              <div key={ticket.id} className="space-y-3 p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <button
                    type="button"
                    className="min-w-0 flex-1 text-left"
                    onClick={() => setExpandedId(expandedId === ticket.id ? null : ticket.id)}
                  >
                    <p className="font-medium">{ticket.subject}</p>
                    <p className="text-sm text-muted-foreground">
                      {ticketRef(ticket.id)} • {ticket.contact_email} •{' '}
                      {new Date(ticket.created_at).toLocaleString()}
                    </p>
                  </button>
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant="outline">{ticket.category}</Badge>
                    <Badge
                      variant={
                        ticket.priority === 'high' || ticket.priority === 'urgent'
                          ? 'destructive'
                          : 'secondary'
                      }
                    >
                      {ticket.priority}
                    </Badge>
                    <Select
                      value={ticket.status}
                      onValueChange={(value) => void updateStatus(ticket, value)}
                      disabled={savingId === ticket.id}
                    >
                      <SelectTrigger className="w-36">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {STATUS_OPTIONS.map((o) => (
                          <SelectItem key={o.value} value={o.value}>
                            {o.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>
                {expandedId === ticket.id && (
                  <div className="space-y-2 rounded-md bg-muted/50 p-3 text-sm">
                    <p className="whitespace-pre-wrap">{ticket.description}</p>
                    <Button asChild size="sm" variant="outline">
                      <a
                        href={`mailto:${ticket.contact_email}?subject=${encodeURIComponent(
                          `Re: ${ticket.subject} (${ticketRef(ticket.id)})`,
                        )}`}
                      >
                        Reply by email
                      </a>
                    </Button>
                  </div>
                )}
              </div>
            ))}
            {!loading && visible.length === 0 && (
              <p className="py-8 text-center text-muted-foreground">No tickets here.</p>
            )}
          </CardContent>
        </Card>
      </div>
    </DashboardLayout>
  );
}
