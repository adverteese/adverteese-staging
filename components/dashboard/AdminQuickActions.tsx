import React from 'react';
import { Link } from '@/lib/navigation';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import {
  Users,
  Target,
  FileText,
  Settings,
  Shield,
  BarChart3,
  CreditCard,
  AlertTriangle,
  Plus,
  Eye,
  MessageSquare,
  Database,
  Megaphone,
} from 'lucide-react';

interface AdminQuickActionsProps {
  pendingAds: number;
  unreadMessages: number;
  systemAlerts: number;
  visibleLinks?: string[];
}

export const AdminQuickActions: React.FC<AdminQuickActionsProps> = ({
  pendingAds = 0,
  unreadMessages = 0,
  systemAlerts = 0,
  visibleLinks,
}) => {
  const actions = [
    {
      title: 'User Management',
      description: 'Manage users, roles, and permissions',
      icon: <Users className="w-5 h-5" />,
      href: '/admin/users',
      color: 'bg-blue-50 border-blue-200 hover:bg-blue-100',
      iconColor: 'text-blue-600',
    },
    {
      title: 'Ad Management',
      description: 'Review and approve ads',
      icon: <Target className="w-5 h-5" />,
      href: '/admin/ads',
      color: 'bg-green-50 border-green-200 hover:bg-green-100',
      iconColor: 'text-green-600',
      badge: pendingAds > 0 ? pendingAds : undefined,
      badgeColor: 'bg-red-500',
    },
    {
      title: 'Create Ad',
      description: 'Create a new ad campaign',
      icon: <Megaphone className="w-5 h-5" />,
      href: '/ads/create',
      color: 'bg-indigo-50 border-indigo-200 hover:bg-indigo-100',
      iconColor: 'text-indigo-600',
    },
    {
      title: 'Blog Management',
      description: 'Manage blog posts and content',
      icon: <FileText className="w-5 h-5" />,
      href: '/admin/blog',
      color: 'bg-purple-50 border-purple-200 hover:bg-purple-100',
      iconColor: 'text-purple-600',
    },
    {
      title: 'Analytics',
      description: 'View detailed analytics and reports',
      icon: <BarChart3 className="w-5 h-5" />,
      href: '/admin/analytics',
      color: 'bg-orange-50 border-orange-200 hover:bg-orange-100',
      iconColor: 'text-orange-600',
    },
    {
      title: 'Subscriptions',
      description: 'Manage subscription plans and billing',
      icon: <CreditCard className="w-5 h-5" />,
      href: '/admin/subscriptions',
      color: 'bg-pink-50 border-pink-200 hover:bg-pink-100',
      iconColor: 'text-pink-600',
    },
    {
      title: 'Messages',
      description: 'View user messages and support requests',
      icon: <MessageSquare className="w-5 h-5" />,
      href: '/messages',
      color: 'bg-cyan-50 border-cyan-200 hover:bg-cyan-100',
      iconColor: 'text-cyan-600',
      badge: unreadMessages > 0 ? unreadMessages : undefined,
      badgeColor: 'bg-blue-500',
    },
    {
      title: 'System Health',
      description: 'Monitor system performance and health',
      icon: <Database className="w-5 h-5" />,
      href: '/admin/system-health',
      color: 'bg-teal-50 border-teal-200 hover:bg-teal-100',
      iconColor: 'text-teal-600',
      badge: systemAlerts > 0 ? systemAlerts : undefined,
      badgeColor: 'bg-yellow-500',
    },
    {
      title: 'Settings',
      description: 'Configure system settings and integrations',
      icon: <Settings className="w-5 h-5" />,
      href: '/admin/settings',
      color: 'bg-gray-50 border-gray-200 hover:bg-gray-100',
      iconColor: 'text-gray-600',
    },
  ];

  const linkFilter = visibleLinks?.length ? new Set(visibleLinks) : null;
  const filteredActions = linkFilter ? actions.filter((action) => linkFilter.has(action.href)) : actions;
  if (!filteredActions.length) {
    return null;
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Shield className="h-5 w-5" />
          Admin Quick Actions
        </CardTitle>
      </CardHeader>
      <CardContent>
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-2 lg:grid-cols-4 gap-3">
          {filteredActions.map((action) => (
            <Link key={action.title} to={action.href} className="block w-full">
              <div className={`relative p-4 rounded-lg border transition-colors ${action.color}`}>
                <div className="flex items-start justify-between mb-2">
                  <div className={`p-2 rounded-md bg-white/50 ${action.iconColor}`}>
                    {action.icon}
                  </div>
                  {action.badge && (
                    <Badge className={`${action.badgeColor} text-white text-xs`}>
                      {action.badge}
                    </Badge>
                  )}
                </div>
                <h3 className="font-medium text-sm text-gray-900 mb-1">{action.title}</h3>
                <p className="text-xs text-gray-600 leading-relaxed">{action.description}</p>
              </div>
            </Link>
          ))}
        </div>

        {/* Emergency Actions */}
        <div className="mt-6 pt-4 border-t border-border">
          <h4 className="text-sm font-medium text-muted-foreground mb-3">Emergency Actions</h4>
          <div className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              size="sm"
              className="text-red-600 border-red-200 hover:bg-red-50"
            >
              <AlertTriangle className="w-4 h-4 mr-2" />
              System Maintenance
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="text-yellow-600 border-yellow-200 hover:bg-yellow-50"
            >
              <Eye className="w-4 h-4 mr-2" />
              View Logs
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="text-blue-600 border-blue-200 hover:bg-blue-50"
            >
              <Plus className="w-4 h-4 mr-2" />
              Create Admin
            </Button>
          </div>
        </div>
      </CardContent>
    </Card>
  );
};

