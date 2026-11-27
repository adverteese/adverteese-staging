import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Textarea } from '@/components/ui/textarea';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog';
import {
  REJECTION_REASONS,
  suggestedRejectionReasonIds,
} from '@/constants/adRejectionReasons';

interface RejectAdDialogProps {
  open: boolean;
  complianceFlags?: unknown;
  onOpenChange: (open: boolean) => void;
  onConfirm: (reason: string) => void;
}

/**
 * Shared rejection-reason picker used wherever an admin rejects an ad.
 * Pre-selects whichever standard reasons the automatic deterministic
 * checks already flagged for this ad, lets admin pick any others that
 * apply, and always leaves room for a free-text note for anything rare
 * the standard list doesn't cover. The combined text is what reaches the
 * client via the notification/email built for admin-ads' update_status
 * action.
 */
export function RejectAdDialog({
  open,
  complianceFlags,
  onOpenChange,
  onConfirm,
}: RejectAdDialogProps) {
  const [selectedReasonIds, setSelectedReasonIds] = useState<Set<string>>(new Set());
  const [customReasonText, setCustomReasonText] = useState('');

  useEffect(() => {
    if (open) {
      setSelectedReasonIds(new Set(suggestedRejectionReasonIds(complianceFlags)));
      setCustomReasonText('');
    }
  }, [open, complianceFlags]);

  const toggleReasonId = (id: string) => {
    setSelectedReasonIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  const handleConfirm = () => {
    const selectedLabels = REJECTION_REASONS.filter((reason) =>
      selectedReasonIds.has(reason.id),
    ).map((reason) => reason.label);
    const parts = [...selectedLabels, customReasonText.trim()].filter(Boolean);
    const finalReason = parts.length > 0
      ? parts.join('. ')
      : 'Content does not meet guidelines';
    onConfirm(finalReason);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Why is this ad being rejected?</DialogTitle>
        </DialogHeader>
        <div className="space-y-3">
          <p className="text-sm text-muted-foreground">
            Pick everything that applies — the client will see exactly what you
            select. Anything the automatic checks already flagged is
            pre-selected for you.
          </p>
          <div className="space-y-2">
            {REJECTION_REASONS.map((reason) => (
              <label
                key={reason.id}
                className="flex items-start gap-2 rounded-md border p-2 text-sm hover:bg-muted/50"
              >
                <Checkbox
                  checked={selectedReasonIds.has(reason.id)}
                  onCheckedChange={() => toggleReasonId(reason.id)}
                  className="mt-0.5"
                />
                <span>{reason.label}</span>
              </label>
            ))}
          </div>
          <div>
            <label className="mb-1 block text-sm font-medium text-foreground">
              Anything else? (optional)
            </label>
            <Textarea
              value={customReasonText}
              onChange={(event) => setCustomReasonText(event.target.value)}
              rows={3}
              placeholder="For rare or one-off issues not covered above..."
            />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button variant="destructive" onClick={handleConfirm}>
            Reject ad
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
