import { CheckCircle, Clock, AlertCircle } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';

type TaskStatus = 'completed' | 'verified' | 'needs_attention';

interface Task {
  title: string;
  description: string;
  status: TaskStatus;
}

type BadgeVariant = 'default' | 'secondary' | 'destructive' | 'outline';

export const ImplementationSummary = () => {
  const completedTasks: Task[] = [
    {
      title: 'Profile Picture Upload RLS Policies',
      description:
        'Created proper RLS policies for the avatars storage bucket to allow users to upload their own avatars',
      status: 'completed',
    },
    {
      title: 'Cookie Consent Form',
      description:
        'Added a beautiful, animated cookie consent form with detailed cookie information and GDPR compliance',
      status: 'completed',
    },
    {
      title: 'Real-time Ad Click Tracking',
      description:
        'Enhanced CTA button clicks to update total click count immediately in the UI and database',
      status: 'completed',
    },
    {
      title: 'Real-time Ad View Tracking',
      description: 'Updated view count tracking to show immediate changes in the UI',
      status: 'completed',
    },
    {
      title: 'Ad Details User Name Display',
      description: "Ad details already show the advertiser's name from the profiles table",
      status: 'verified',
    },
    {
      title: 'Blog Author Name Display',
      description: 'Blog posts correctly display admin author names via EnhancedBlogList component',
      status: 'verified',
    },
    {
      title: 'Admin-Controlled Plan Duration',
      description:
        'Subscription plans management already includes max_duration_days field for admin control',
      status: 'verified',
    },
    {
      title: 'Ad Publication Control',
      description: "Ads are only published to platforms after admin approval (status: 'approved')",
      status: 'verified',
    },
    {
      title: 'Admin Subscription Exemption',
      description:
        'Admins can create ads without subscription requirements and get automatic approval',
      status: 'verified',
    },
    {
      title: 'Profile Data Loading',
      description:
        'User first name and last name are properly loaded from database via useAuth hook',
      status: 'needs_attention',
    },
  ];

  const getStatusIcon = (status: TaskStatus) => {
    switch (status) {
      case 'completed':
        return <CheckCircle className="w-4 h-4 text-green-500" />;
      case 'verified':
        return <CheckCircle className="w-4 h-4 text-blue-500" />;
      case 'needs_attention':
        return <AlertCircle className="w-4 h-4 text-yellow-500" />;
      default:
        return <Clock className="w-4 h-4 text-gray-500" />;
    }
  };

  const getStatusBadge = (status: TaskStatus) => {
    const variants: Record<TaskStatus, BadgeVariant> = {
      completed: 'default',
      verified: 'secondary',
      needs_attention: 'destructive',
    };

    const labels: Record<TaskStatus, string> = {
      completed: 'Completed',
      verified: 'Already Working',
      needs_attention: 'Needs Review',
    };

    return <Badge variant={variants[status]}>{labels[status]}</Badge>;
  };

  const completed = completedTasks.filter((t) => t.status === 'completed').length;
  const verified = completedTasks.filter((t) => t.status === 'verified').length;
  const total = completedTasks.length;

  return (
    <Card className="w-full max-w-4xl mx-auto">
      <CardHeader>
        <div className="flex items-center justify-between">
          <CardTitle className="text-xl">Implementation Plan Status</CardTitle>
          <div className="text-sm text-muted-foreground">
            {completed + verified}/{total} tasks complete
          </div>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-6">
          <div className="text-center p-4 bg-green-50 rounded-lg">
            <div className="text-2xl font-bold text-green-600">{completed}</div>
            <div className="text-sm text-green-700">New Implementations</div>
          </div>
          <div className="text-center p-4 bg-blue-50 rounded-lg">
            <div className="text-2xl font-bold text-blue-600">{verified}</div>
            <div className="text-sm text-blue-700">Already Working</div>
          </div>
          <div className="text-center p-4 bg-yellow-50 rounded-lg">
            <div className="text-2xl font-bold text-yellow-600">{total - completed - verified}</div>
            <div className="text-sm text-yellow-700">Need Review</div>
          </div>
        </div>

        <div className="space-y-3">
          {completedTasks.map((task, index) => (
            <div key={index} className="flex items-start gap-3 p-3 border rounded-lg">
              {getStatusIcon(task.status)}
              <div className="flex-1">
                <div className="flex items-center justify-between mb-1">
                  <h4 className="font-medium">{task.title}</h4>
                  {getStatusBadge(task.status)}
                </div>
                <p className="text-sm text-muted-foreground">{task.description}</p>
              </div>
            </div>
          ))}
        </div>

        <div className="mt-6 p-4 bg-primary/5 border border-primary/20 rounded-lg">
          <h4 className="font-medium text-primary mb-2">Summary</h4>
          <p className="text-sm text-muted-foreground">
            The implementation plan has been successfully executed with {completed} new features
            implemented and {verified} existing features verified to be working correctly. The
            system now includes improved profile picture management, cookie consent, real-time
            analytics updates, and proper admin controls for subscription management and ad
            publishing workflows.
          </p>
        </div>
      </CardContent>
    </Card>
  );
};

export default ImplementationSummary;
