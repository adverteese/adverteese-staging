'use client';

import { useEffect, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { Card, CardContent } from '@/components/ui/card';
import { DashboardLayout } from '@/components/dashboard/EnhancedDashboardLayout';
import {
  Table,
  TableHeader,
  TableRow,
  TableHead,
  TableBody,
  TableCell,
} from '@/components/ui/table';
import { Button } from '@/components/ui/button';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog';
import { useToast } from '@/hooks/use-toast';
import type { AppAdminAdminOnlySubscribersPageSubscriber as Subscriber } from '@/types/pages/admin-only';


export default function NewsletterSubscribers() {
  const [subscribers, setSubscribers] = useState<Subscriber[]>([]);
  const { toast } = useToast();

  useEffect(() => {
    const fetchSubscribers = async () => {
      const { data, error } = await supabase
        .from('newsletter_subscribers')
        .select('*')
        .order('subscribed_at', { ascending: false });
      if (error) {
        console.error('Error fetching newsletter subscribers:', error);
      } else if (data) {
        setSubscribers(data);
      }
    };
    fetchSubscribers();
  }, []);

  const handleDelete = async (id: string) => {
    const previous = subscribers;
    setSubscribers((current) => current.filter((s) => s.id !== id));
    const { error } = await supabase.from('newsletter_subscribers').delete().eq('id', id);
    if (error) {
      setSubscribers(previous);
      toast({
        title: 'Failed to delete subscriber',
        description: error.message,
        variant: 'destructive',
      });
    } else {
      toast({
        title: 'Subscriber deleted',
      });
    }
  };

  return (
    <DashboardLayout title="Newsletter Subscribers">
      <Card>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Email</TableHead>
                <TableHead>Subscribed At</TableHead>
                <TableHead>Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {subscribers.map((s) => (
                <TableRow key={s.id}>
                  <TableCell>{s.email}</TableCell>
                  <TableCell>{new Date(s.subscribed_at).toLocaleString()}</TableCell>
                  <TableCell>
                    <AlertDialog>
                      <AlertDialogTrigger asChild>
                        <Button variant="destructive" size="sm">
                          Delete
                        </Button>
                      </AlertDialogTrigger>
                      <AlertDialogContent>
                        <AlertDialogHeader>
                          <AlertDialogTitle>Delete Subscriber</AlertDialogTitle>
                          <AlertDialogDescription>
                            Are you sure you want to delete this subscriber? This action cannot be
                            undone.
                          </AlertDialogDescription>
                        </AlertDialogHeader>
                        <AlertDialogFooter>
                          <AlertDialogCancel>Cancel</AlertDialogCancel>
                          <AlertDialogAction
                            onClick={() => handleDelete(s.id)}
                            className="bg-red-600 hover:bg-red-700"
                          >
                            Delete
                          </AlertDialogAction>
                        </AlertDialogFooter>
                      </AlertDialogContent>
                    </AlertDialog>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          {subscribers.length === 0 && (
            <p className="text-center text-muted-foreground py-4">No subscribers found.</p>
          )}
        </CardContent>
      </Card>
    </DashboardLayout>
  );
}
