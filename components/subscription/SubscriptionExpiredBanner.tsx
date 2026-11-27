// How it works: Provides a dismiss-free alert banner that notifies users about expired
// subscriptions while allowing the rest of the dashboard to remain interactive. The banner
// renders contextual renewal guidance and actions to restore paid functionality.
// How to run: Import inside gated layouts or wrappers (e.g., ProtectedRoute) and render when
// the subscription status reports expiration. Requires Tailwind styles and router Link support.
// Assumptions: Pricing and billing routes exist at /pricing and /billing respectively.
// Limits: Non-dismissible by design to keep the warning visible until the subscription is
// renewed. Does not trigger billing flows automatically or refresh subscription state.
import { ShieldAlert, Wallet, ArrowRight } from 'lucide-react';
import { Link } from '@/lib/navigation';

import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';

interface SubscriptionExpiredBannerProps {
  planName?: string | null;
  expiredAt?: string | null;
}

const SubscriptionExpiredBanner: React.FC<SubscriptionExpiredBannerProps> = ({
  planName,
  expiredAt,
}) => {
  const expiredDateLabel = expiredAt ? new Date(expiredAt).toLocaleDateString() : null;

  return (
    <Alert
      variant="destructive"
      className="flex flex-col gap-3 sm:flex-row sm:items-center sm:gap-6"
      data-testid="subscription-expired-banner"
    >
      <ShieldAlert className="h-5 w-5" aria-hidden="true" />
      <div className="flex-1 text-left">
        <AlertTitle className="text-base font-semibold">Subscription expired</AlertTitle>
        <AlertDescription className="text-sm text-destructive-foreground">
          {planName ? `${planName} access ended.` : 'Your paid access ended.'}{' '}
          Renew now to restore campaign delivery, publishing, analytics, and other premium tools.
          {expiredDateLabel ? ` Expired on ${expiredDateLabel}.` : ''}
        </AlertDescription>
      </div>
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <Button asChild size="sm" variant="secondary">
          <Link to="/billing" className="inline-flex items-center gap-2">
            <Wallet className="h-4 w-4" aria-hidden="true" />
            Manage billing
          </Link>
        </Button>
        <Button asChild size="sm" variant="outline">
          <Link to="/pricing" className="inline-flex items-center gap-1">
            View plans
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </Button>
      </div>
    </Alert>
  );
};

export default SubscriptionExpiredBanner;

