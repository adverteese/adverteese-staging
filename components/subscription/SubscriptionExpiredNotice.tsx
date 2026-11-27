// How it works: Displays a full-screen notice when a user's subscription has expired, guiding them to renew.
// How to run: Render within a router context; used by ProtectedRoute when gating access for expired users.
// Assumptions: Tailwind CSS styles and React Router Link component are available in the hosting app.
// Limits: Presents guidance only; it does not trigger billing flows or subscription refresh actions automatically.
import { ShieldAlert, Wallet } from 'lucide-react';
import { Link } from '@/lib/navigation';
import { Button } from '@/components/ui/button';

interface SubscriptionExpiredNoticeProps {
  planName?: string;
  expiredAt?: string;
}

const SubscriptionExpiredNotice: React.FC<SubscriptionExpiredNoticeProps> = ({
  planName,
  expiredAt,
}) => {
  return (
    <div className="min-h-screen w-full bg-background flex flex-col items-center justify-center px-6 text-center gap-6">
      <div className="flex flex-col items-center gap-3 max-w-xl">
        <ShieldAlert className="h-16 w-16 text-destructive" aria-hidden="true" />
        <h1 className="text-3xl font-semibold tracking-tight">Your subscription has expired</h1>
        <p className="text-muted-foreground">
          {planName ? `Your ${planName} plan is no longer active.` : 'Your plan is no longer active.'}{' '}
          Renew now to restore access to campaign creation, analytics, and other premium services.
        </p>
        {expiredAt ? (
          <p className="text-sm text-muted-foreground">Expired on {new Date(expiredAt).toLocaleDateString()}</p>
        ) : null}
      </div>

      <div className="flex flex-col sm:flex-row gap-3">
        <Button asChild size="lg">
          <Link to="/billing" className="inline-flex items-center gap-2">
            <Wallet className="h-4 w-4" aria-hidden="true" />
            Manage billing
          </Link>
        </Button>
        <Button asChild variant="outline" size="lg">
          <Link to="/pricing">View subscription plans</Link>
        </Button>
      </div>

      <p className="text-xs text-muted-foreground max-w-md">
        Need help restoring access? Contact support and include your account email so we can assist quickly.
      </p>
    </div>
  );
};

export default SubscriptionExpiredNotice;

