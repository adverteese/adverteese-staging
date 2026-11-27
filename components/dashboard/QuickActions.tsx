import { Link } from '@/lib/navigation';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Plus, Target, BarChart3, Settings, Users, FileText, CreditCard, Eye } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';

const userActions = [
  {
    title: 'Create New Ad',
    description: 'Start a new advertising campaign',
    icon: Plus,
    href: '/ads/create',
    variant: 'default' as const,
  },
  {
    title: 'View Analytics',
    description: 'Check your performance metrics',
    icon: BarChart3,
    href: '/analytics',
    variant: 'outline' as const,
  },
  {
    title: 'Manage Ads',
    description: 'Edit and optimize existing ads',
    icon: Target,
    href: '/ads/manage',
    variant: 'outline' as const,
  },
  {
    title: 'Billing',
    description: 'Manage your subscription',
    icon: CreditCard,
    href: '/billing',
    variant: 'outline' as const,
  },
];

const adminActions = [
  {
    title: 'User Management',
    description: 'Manage platform users',
    icon: Users,
    href: '/admin/users',
    variant: 'secondary' as const,
  },
  {
    title: 'Ad Moderation',
    description: 'Review pending ads',
    icon: Eye,
    href: '/admin/ads',
    variant: 'secondary' as const,
  },
  {
    title: 'Content Management',
    description: 'Manage site content',
    icon: FileText,
    href: '/admin/content',
    variant: 'secondary' as const,
  },
  {
    title: 'System Settings',
    description: 'Configure platform settings',
    icon: Settings,
    href: '/admin/settings',
    variant: 'secondary' as const,
  },
];

export function QuickActions() {
  const { userProfile } = useAuth();
  const isAdmin = userProfile?.role === 'admin' || userProfile?.role === 'sub_admin';

  const actions = isAdmin ? [...userActions, ...adminActions] : userActions;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center space-x-2">
          <Target className="w-5 h-5" />
          <span>Quick Actions</span>
        </CardTitle>
      </CardHeader>
      <CardContent>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {actions.map((action) => (
            <Button
              key={action.href}
              asChild
              variant={action.variant}
              className="h-auto p-4 flex flex-col items-start space-y-2 text-left hover:shadow-card-hover transition-all duration-200"
            >
              <Link to={action.href} className="w-full">
                <action.icon className="w-5 h-5 text-primary mb-2" />
                <div className="space-y-1">
                  <p className="font-medium text-sm text-foreground">{action.title}</p>
                  <p className="text-xs text-muted-foreground">{action.description}</p>
                </div>
              </Link>
            </Button>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}

