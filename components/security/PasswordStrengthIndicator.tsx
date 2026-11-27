import React from 'react';
import { Progress } from '@/components/ui/progress';
import { Shield, AlertTriangle, CheckCircle } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { PasswordStrength } from '@/hooks/usePasswordStrength';

interface PasswordStrengthIndicatorProps {
  strength: PasswordStrength;
  password: string;
  className?: string;
}

export const PasswordStrengthIndicator: React.FC<PasswordStrengthIndicatorProps> = ({
  strength,
  password,
  className,
}) => {
  if (!password) return null;

  const getStrengthColor = (score: number) => {
    switch (score) {
      case 0:
      case 1:
        return 'text-destructive';
      case 2:
        return 'text-orange-500';
      case 3:
        return 'text-yellow-500';
      case 4:
        return 'text-green-500';
      default:
        return 'text-muted-foreground';
    }
  };

  const getStrengthText = (score: number) => {
    switch (score) {
      case 0:
      case 1:
        return 'Weak';
      case 2:
        return 'Fair';
      case 3:
        return 'Good';
      case 4:
        return 'Strong';
      default:
        return 'Unknown';
    }
  };

  const getProgressColor = (score: number) => {
    switch (score) {
      case 0:
      case 1:
        return 'bg-destructive';
      case 2:
        return 'bg-orange-500';
      case 3:
        return 'bg-yellow-500';
      case 4:
        return 'bg-green-500';
      default:
        return 'bg-muted';
    }
  };

  return (
    <div className={cn('space-y-2', className)}>
      <div className="flex items-center gap-2">
        {strength.isStrong ? (
          <CheckCircle className="h-4 w-4 text-green-500" />
        ) : strength.score >= 2 ? (
          <Shield className="h-4 w-4 text-yellow-500" />
        ) : (
          <AlertTriangle className="h-4 w-4 text-destructive" />
        )}
        <span className={cn('text-sm font-medium', getStrengthColor(strength.score))}>
          Password strength: {getStrengthText(strength.score)}
        </span>
      </div>

      <div className="space-y-1">
        <Progress value={(strength.score / 4) * 100} className="h-2" />
        <div
          className={cn('h-2 rounded-full transition-all', getProgressColor(strength.score))}
          style={{ width: `${(strength.score / 4) * 100}%` }}
        />
      </div>

      {strength.feedback.length > 0 && (
        <div className="space-y-1">
          <p className="text-xs text-muted-foreground">Improve your password:</p>
          <ul className="text-xs text-muted-foreground space-y-0.5">
            {strength.feedback.map((item, index) => (
              <li key={index} className="flex items-center gap-1">
                <span className="w-1 h-1 bg-muted-foreground rounded-full" />
                {item}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
};
