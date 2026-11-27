import Image from 'next/image';
import { useLocation, Link } from '@/lib/navigation';
import { useAuth } from '@/hooks/useAuth';
import { useSubscriptionStatus } from '@/hooks/useSubscriptionStatus';
import {
  Sidebar,
  SidebarContent,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarHeader,
  SidebarFooter,
  useSidebar,
} from '@/components/ui/sidebar';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Separator } from '@/components/ui/separator';
import {
  LayoutDashboard,
  Target,
  Plus,
  Settings,
  Users,
  BarChart3,
  FileText,
  CreditCard,
  Shield,
  HelpCircle,
  LogOut,
  User,
  MessageSquare,
  BookOpen,
  Briefcase,
  Activity,
  LineChart,
  Mail,
  SlidersHorizontal,
  Wallet2,
  Sparkles,
  Coins,
  LifeBuoy,
} from 'lucide-react';
import { hasAgentAccess } from '@/utils/subscriptionAccess';

const SUB_ADMIN_ALLOWED_ADMIN_ROUTES = new Set([
  '/admin/dashboard',
  '/admin/platform-analytics',
  '/admin/content',
  '/admin/blog',
]);

const mainMenuItems = [
  {
    title: 'Dashboard',
    url: '/dashboard',
    icon: LayoutDashboard,
    group: 'main',
  },
];

const adMenuItems = [
  { title: 'My Ads', url: '/ads/manage', icon: Target, group: 'ads' },
  { title: 'Create Ad', url: '/ads/create', icon: Plus, group: 'ads' },
];

const agentMenuItems = [{ title: 'AI Generate', url: '/ai-generate', icon: Sparkles, group: 'agent' }];

const communicationMenuItems = [
  {
    title: 'Messages',
    url: '/messages',
    icon: MessageSquare,
    group: 'communication',
  },
];

const insightsMenuItems = [
  { title: 'Analytics', url: '/analytics', icon: BarChart3, group: 'insights' },
  { title: 'Billing', url: '/billing', icon: CreditCard, group: 'insights' },
  { title: 'AI Credits', url: '/credits', icon: Coins, group: 'insights' },
  { title: 'Balance', url: '/balance', icon: Wallet2, group: 'insights' },
];

const accountMenuItems = [
  { title: 'Profile', url: '/profile', icon: User, group: 'account' },
  { title: 'Settings', url: '/settings', icon: Settings, group: 'account' },
  { title: 'Help', url: '/help', icon: HelpCircle, group: 'account' },
  { title: 'Support', url: '/support', icon: LifeBuoy, group: 'account' },
];

const adminOverviewItems = [
  {
    title: 'Admin Dashboard',
    url: '/admin/dashboard',
    icon: Shield,
    group: 'admin-overview',
  },
];

const adminInsightsItems = [
  {
    title: 'Platform Analytics',
    url: '/admin/platform-analytics',
    icon: BarChart3,
    group: 'admin-insights',
  },
  {
    title: 'Advanced Analytics',
    url: '/admin/analytics',
    icon: LineChart,
    group: 'admin-insights',
  },
];

const adminEngagementItems = [
  {
    title: 'Subscription Plans',
    url: '/admin/subscription-plans',
    icon: CreditCard,
    group: 'admin-engagement',
  },
  {
    title: 'Newsletter Subscribers',
    url: '/admin/subscribers',
    icon: Mail,
    group: 'admin-engagement',
  },
  {
    title: 'Testimonials',
    url: '/admin/testimonials',
    icon: MessageSquare,
    group: 'admin-engagement',
  },
  {
    title: 'Support Tickets',
    url: '/admin/support-tickets',
    icon: LifeBuoy,
    group: 'admin-engagement',
  },
];

const adminManagementItems = [
  {
    title: 'User Management',
    url: '/admin/users',
    icon: Users,
    group: 'admin-management',
  },
  {
    title: 'Ad Management',
    url: '/admin/ads',
    icon: Target,
    group: 'admin-management',
  },
  {
    title: 'Subscriptions',
    url: '/admin/subscriptions',
    icon: CreditCard,
    group: 'admin-management',
  },
];

const adminContentItems = [
  {
    title: 'Content Management',
    url: '/admin/content',
    icon: FileText,
    group: 'admin-content',
  },
  {
    title: 'Blog Management',
    url: '/admin/blog',
    icon: BookOpen,
    group: 'admin-content',
  },
  {
    title: 'Job Management',
    url: '/admin/jobs',
    icon: Briefcase,
    group: 'admin-content',
  },
];

const adminSystemItems = [
  {
    title: 'Platform Settings',
    url: '/admin/platform-settings',
    icon: SlidersHorizontal,
    group: 'admin-system',
  },
  {
    title: 'System Health',
    url: '/admin/system-health',
    icon: Activity,
    group: 'admin-system',
  },
  {
    title: 'System Settings',
    url: '/admin/settings',
    icon: Settings,
    group: 'admin-system',
  },
];

export function DashboardSidebar() {
  const { state } = useSidebar();
  const location = useLocation();
  const { user, userProfile, signOut } = useAuth();
  const { subscriptionStatus } = useSubscriptionStatus();
  const currentPath = location.pathname;
  const collapsed = state === 'collapsed';

  const isSubAdmin = userProfile?.role === 'sub_admin';
  const isAdmin = userProfile?.role === 'admin' || isSubAdmin;
  const hasAgenticAccess = hasAgentAccess(subscriptionStatus.plan?.tier);

  const isActive = (path: string) => currentPath === path;
  const getNavCls = (isActive: boolean) =>
    isActive
      ? 'bg-sidebar-accent text-sidebar-accent-foreground font-medium'
      : 'hover:bg-sidebar-accent/50 text-sidebar-foreground';

  const handleSignOut = async () => {
    await signOut();
  };

  const filterAdminItems = <T extends { url: string }>(items: T[]): T[] => {
    if (!isSubAdmin) return items;
    return items.filter((item) => SUB_ADMIN_ALLOWED_ADMIN_ROUTES.has(item.url));
  };

  const filteredAdminOverviewItems = filterAdminItems(adminOverviewItems);
  const filteredAdminInsightsItems = filterAdminItems(adminInsightsItems);
  const filteredAdminEngagementItems = filterAdminItems(adminEngagementItems);
  const filteredAdminManagementItems = filterAdminItems(adminManagementItems);
  const filteredAdminContentItems = filterAdminItems(adminContentItems);
  const filteredAdminSystemItems = filterAdminItems(adminSystemItems);
  const adminMenuGroups = [
    { key: 'overview', label: 'Admin Overview', items: filteredAdminOverviewItems },
    { key: 'analytics', label: 'Analytics & Insights', items: filteredAdminInsightsItems },
    { key: 'engagement', label: 'Engagement & Revenue', items: filteredAdminEngagementItems },
    { key: 'management', label: 'Management', items: filteredAdminManagementItems },
    { key: 'content', label: 'Content Management', items: filteredAdminContentItems },
    { key: 'system', label: 'System Administration', items: filteredAdminSystemItems },
  ];

  return (
    <Sidebar className={collapsed ? 'w-16' : 'w-64'} collapsible="icon">
      <SidebarHeader className="p-4 border-b border-sidebar-border">
        {!collapsed ? (
          <Link
            to="/"
            className="flex items-center space-x-3 text-sidebar-foreground no-underline hover:text-sidebar-foreground"
          >
            <Image unoptimized width={1200} height={800}
              src="/38b5c07a-2e3f-4ddd-9440-206215846ee2.png"
              alt="Adverteese Logo"
              className="w-8 h-8 object-contain"
            />
            <div>
              <h2 className="font-semibold text-sidebar-foreground">Adverteese</h2>
              <p className="text-xs text-sidebar-foreground/60">Dashboard</p>
            </div>
          </Link>
        ) : (
          <Link to="/" className="flex w-full justify-center">
            <Image unoptimized width={1200} height={800}
              src="/38b5c07a-2e3f-4ddd-9440-206215846ee2.png"
              alt="Adverteese Logo"
              className="w-8 h-8 object-contain"
            />
          </Link>
        )}
      </SidebarHeader>

      <SidebarContent className="p-2">
        {/* User Profile Section */}
        <SidebarGroup>
          <SidebarGroupContent>
            <div
              className={`flex items-center p-2 mb-4 bg-sidebar-accent/30 rounded-lg ${collapsed ? 'justify-center' : 'space-x-3'}`}
            >
              <Avatar className="w-8 h-8">
                <AvatarImage src={userProfile?.avatar_url} />
                <AvatarFallback className="bg-primary text-primary-foreground text-xs">
                  {userProfile?.first_name?.[0]}
                  {userProfile?.last_name?.[0]}
                </AvatarFallback>
              </Avatar>
              {!collapsed && (
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium text-sidebar-foreground truncate">
                    {userProfile?.first_name} {userProfile?.last_name}
                  </p>
                  <div className="flex items-center space-x-2">
                    <p className="text-xs text-sidebar-foreground/60 truncate">{user?.email}</p>
                    {isAdmin && (
                      <Badge variant="secondary" className="text-xs px-1 py-0">
                        {isSubAdmin ? 'Sub Admin' : 'Admin'}
                      </Badge>
                    )}
                  </div>
                </div>
              )}
            </div>
          </SidebarGroupContent>
        </SidebarGroup>

        {/* Main Navigation */}
        <SidebarGroup>
          <SidebarGroupContent>
            <SidebarMenu>
              {mainMenuItems.map((item) => {
                const active = isActive(item.url);
                return (
                  <SidebarMenuItem key={item.title}>
                    <SidebarMenuButton asChild className={getNavCls(active)}>
                      <Link to={item.url} className="flex items-center space-x-3 w-full">
                        <item.icon className="w-4 h-4 flex-shrink-0" />
                        {!collapsed && <span className="truncate">{item.title}</span>}
                      </Link>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                );
              })}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>

        {/* Advertising */}
        <SidebarGroup>
          {!collapsed && (
            <SidebarGroupLabel className="text-sidebar-foreground/60 text-xs font-semibold uppercase tracking-wider">
              Advertising
            </SidebarGroupLabel>
          )}
          <SidebarGroupContent>
            <SidebarMenu>
              {adMenuItems.map((item) => {
                const active = isActive(item.url);
                return (
                  <SidebarMenuItem key={item.title}>
                    <SidebarMenuButton asChild className={getNavCls(active)}>
                      <Link to={item.url} className="flex items-center space-x-3 w-full">
                        <item.icon className="w-4 h-4 flex-shrink-0" />
                        {!collapsed && <span className="truncate">{item.title}</span>}
                      </Link>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                );
              })}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>

        {/* Generative AI */}
        {hasAgenticAccess && (
          <SidebarGroup>
            {!collapsed && (
              <SidebarGroupLabel className="text-sidebar-foreground/60 text-xs font-semibold uppercase tracking-wider">
                Generative AI
              </SidebarGroupLabel>
            )}
            <SidebarGroupContent>
              <SidebarMenu>
                {agentMenuItems.map((item) => {
                  const active = isActive(item.url);
                  return (
                    <SidebarMenuItem key={item.title}>
                      <SidebarMenuButton asChild className={getNavCls(active)}>
                        <Link to={item.url} className="flex items-center space-x-3 w-full">
                          <item.icon className="w-4 h-4 flex-shrink-0" />
                          {!collapsed && <span className="truncate">{item.title}</span>}
                        </Link>
                      </SidebarMenuButton>
                    </SidebarMenuItem>
                  );
                })}
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        )}

        {/* Communication */}
        <SidebarGroup>
          {!collapsed && (
            <SidebarGroupLabel className="text-sidebar-foreground/60 text-xs font-semibold uppercase tracking-wider">
              Communication
            </SidebarGroupLabel>
          )}
          <SidebarGroupContent>
            <SidebarMenu>
              {communicationMenuItems.map((item) => {
                const active = isActive(item.url);
                return (
                  <SidebarMenuItem key={item.title}>
                    <SidebarMenuButton asChild className={getNavCls(active)}>
                      <Link to={item.url} className="flex items-center space-x-3 w-full">
                        <item.icon className="w-4 h-4 flex-shrink-0" />
                        {!collapsed && <span className="truncate">{item.title}</span>}
                      </Link>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                );
              })}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>

        {/* Admin Sections */}
        {isAdmin && (
          <>
            <Separator className="my-2" />
            {adminMenuGroups.map(
              ({ key, label, items }) =>
                !!items.length && (
                  <SidebarGroup key={key}>
                    {!collapsed && (
                      <SidebarGroupLabel className="text-sidebar-foreground/60 text-xs font-semibold uppercase tracking-wider">
                        {label}
                      </SidebarGroupLabel>
                    )}
                    <SidebarGroupContent>
                      <SidebarMenu>
                        {items.map((item) => {
                          const active = isActive(item.url);
                          return (
                            <SidebarMenuItem key={item.title}>
                              <SidebarMenuButton asChild className={getNavCls(active)}>
                                <Link to={item.url} className="flex items-center space-x-3 w-full">
                                  <item.icon className="w-4 h-4 flex-shrink-0" />
                                  {!collapsed && <span className="truncate">{item.title}</span>}
                                </Link>
                              </SidebarMenuButton>
                            </SidebarMenuItem>
                          );
                        })}
                      </SidebarMenu>
                    </SidebarGroupContent>
                  </SidebarGroup>
                ),
            )}
          </>
        )}
        {/* Insights & Billing */}
        <SidebarGroup>
          {!collapsed && (
            <SidebarGroupLabel className="text-sidebar-foreground/60 text-xs font-semibold uppercase tracking-wider">
              Insights & Billing
            </SidebarGroupLabel>
          )}
          <SidebarGroupContent>
            <SidebarMenu>
              {insightsMenuItems.map((item) => {
                const active = isActive(item.url);
                return (
                  <SidebarMenuItem key={item.title}>
                    <SidebarMenuButton asChild className={getNavCls(active)}>
                      <Link to={item.url} className="flex items-center space-x-3 w-full">
                        <item.icon className="w-4 h-4 flex-shrink-0" />
                        {!collapsed && <span className="truncate">{item.title}</span>}
                      </Link>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                );
              })}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>

        {/* Account Settings */}
        <SidebarGroup>
          {!collapsed && (
            <SidebarGroupLabel className="text-sidebar-foreground/60 text-xs font-semibold uppercase tracking-wider">
              Account
            </SidebarGroupLabel>
          )}
          <SidebarGroupContent>
            <SidebarMenu>
              {accountMenuItems.map((item) => {
                const active = isActive(item.url);
                return (
                  <SidebarMenuItem key={item.title}>
                    <SidebarMenuButton asChild className={getNavCls(active)}>
                      <Link to={item.url} className="flex items-center space-x-3 w-full">
                        <item.icon className="w-4 h-4 flex-shrink-0" />
                        {!collapsed && <span className="truncate">{item.title}</span>}
                      </Link>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                );
              })}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>

      <SidebarFooter className="p-2 border-t border-sidebar-border">
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton
              onClick={handleSignOut}
              className="text-destructive hover:bg-destructive/10 w-full"
            >
              <LogOut className="w-4 h-4 flex-shrink-0" />
              {!collapsed && <span>Sign Out</span>}
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarFooter>
    </Sidebar>
  );
}


