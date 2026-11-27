import { Badge } from '@/components/ui/badge';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import { Shield, Star, Crown } from 'lucide-react';
import { cn } from '@/lib/utils';

interface SubscriptionBadgeProps {
  isActive: boolean;
  planTier?: string;
  planName?: string;
  className?: string;
  showTooltip?: boolean;
}

export const SubscriptionBadge = ({
  isActive,
  planTier,
  planName,
  className,
  showTooltip = true,
}: SubscriptionBadgeProps) => {
  const getBadgeProps = () => {
    if (!isActive || !planTier) {
      return {
        variant: 'outline' as const,
        className: cn('bg-muted text-muted-foreground border-muted', className),
        icon: null,
        text: 'Free Ad',
        tooltip: 'This is a free advertisement',
      };
    }

    if (planTier === 'admin') {
      return {
        variant: 'default' as const,
        className: cn(
          'bg-purple-100 text-purple-800 border-purple-200 dark:bg-purple-900 dark:text-purple-300',
          className,
        ),
        icon: <Crown className="w-3 h-3" />,
        text: 'Admin',
        tooltip: 'Posted by administrator',
      };
    }

    if (planTier === 'premium' || planTier === 'professional') {
      return {
        variant: 'default' as const,
        className: cn(
          'bg-amber-100 text-amber-800 border-amber-200 dark:bg-amber-900 dark:text-amber-300',
          className,
        ),
        icon: <Star className="w-3 h-3" />,
        text: 'Premium',
        tooltip: `Premium advertiser - ${planName || 'Professional plan'}`,
      };
    }

    // Default for active subscriptions
    return {
      variant: 'default' as const,
      className: cn(
        'bg-green-100 text-green-800 border-green-200 dark:bg-green-900 dark:text-green-300',
        className,
      ),
      icon: <Shield className="w-3 h-3" />,
      text: 'Paid',
      tooltip: `Paid advertiser - ${planName || 'Active subscription'}`,
    };
  };

  const badgeProps = getBadgeProps();

  const BadgeComponent = (
    <Badge variant={badgeProps.variant} className={badgeProps.className}>
      <div className="flex items-center gap-1">
        {badgeProps.icon}
        <span className="text-xs font-medium">{badgeProps.text}</span>
      </div>
    </Badge>
  );

  if (!showTooltip) {
    return BadgeComponent;
  }

  return (
    <TooltipProvider>
      <Tooltip>
        <TooltipTrigger asChild>{BadgeComponent}</TooltipTrigger>
        <TooltipContent>
          <p>{badgeProps.tooltip}</p>
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
};
