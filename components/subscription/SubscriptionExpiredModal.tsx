// How it works: Presents a dismissible modal that informs users their paid plan expired and
// clarifies that premium capabilities are unavailable until renewal. The modal keeps dashboards
// functional while encouraging upgrades through billing and pricing shortcuts.
// How to run: Render when the subscription status reports expiration and control the `open`
// prop from the calling component. Requires the shared dialog and button components.
// Assumptions: Billing is accessible at /billing and pricing at /pricing, and React Router is
// available for navigation links.
// Limits: Does not automatically refresh subscription data or enforce billing actions; callers
// must close the modal explicitly when the expiration is acknowledged.
import { ShieldAlert, Wallet, ArrowRight } from 'lucide-react';
import { Link } from '@/lib/navigation';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogClose,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';

interface SubscriptionExpiredModalProps {
  open: boolean;
  onDismiss: () => void;
  planName?: string | null;
  expiredAt?: string | null;
}

const SubscriptionExpiredModal: React.FC<SubscriptionExpiredModalProps> = ({
  open,
  onDismiss,
  planName,
  expiredAt,
}) => {
  const expiredDateLabel = expiredAt ? new Date(expiredAt).toLocaleDateString() : null;

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) {
          onDismiss();
        }
      }}
    >
      <DialogContent data-testid="subscription-expired-modal">
        <DialogHeader className="space-y-3">
          <div className="flex items-center gap-2">
            <ShieldAlert className="h-6 w-6 text-destructive" aria-hidden="true" />
            <DialogTitle className="text-lg font-semibold">Subscription expired</DialogTitle>
          </div>
          <DialogDescription className="text-left text-sm flex">
            {planName ? `${planName} access has ended.` : 'Your paid access has ended.'}
            {expiredDateLabel ? ` Expired on ${expiredDateLabel}.` : ''} You now have access to the
            free plan only. Renew to regain AI generation, publishing, analytics, and other premium
            workflows.
          </DialogDescription>
        </DialogHeader>
        <div className="rounded-md bg-muted/70 p-4 text-sm text-muted-foreground flex">
          Continue using the dashboard with free-tier limits. Paid features stay disabled until your
          subscription is active again.
        </div>
        <div className="text-xs text-muted-foreground">
            Premium automations, AI tools, and advanced analytics are temporarily unavailable.
          </div>
        <DialogFooter className="flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <Button asChild size="sm" variant="outline">
              <Link to="/pricing" className="inline-flex items-center gap-2">
                View plans
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </Button>
            <Button asChild size="sm">
              <Link to="/billing" className="inline-flex items-center gap-2">
                <Wallet className="h-4 w-4" aria-hidden="true" />
                Manage billing
              </Link>
            </Button>
            <DialogClose asChild>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={onDismiss}
                data-testid="subscription-expired-dismiss"
              >
                Continue without premium
              </Button>
            </DialogClose>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

export default SubscriptionExpiredModal;

