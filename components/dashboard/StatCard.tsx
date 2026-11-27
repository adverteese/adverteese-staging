import { ReactNode } from 'react';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { cn } from '@/lib/utils';

interface StatCardProps {
  title: string;
  value: string | number;
  change?: {
    value: number;
    isPositive: boolean;
  };
  icon: ReactNode;
  subtitle?: string;
  className?: string;
  trend?: 'up' | 'down' | 'neutral';
}

export function StatCard({
  title,
  value,
  change,
  icon,
  subtitle,
  className,
  trend = 'neutral',
}: StatCardProps) {
  const trendColor = {
    up: 'text-green-600',
    down: 'text-red-600',
    neutral: 'text-muted-foreground',
  };

  return (
    <Card
      className={cn(
        'relative overflow-hidden group hover:shadow-card-hover transition-all duration-300',
        className,
      )}
    >
      <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
        <div className="space-y-1">
          <p className="text-sm font-medium text-muted-foreground">{title}</p>
          <div className="text-2xl font-bold text-foreground">{value}</div>
        </div>
        <div className="w-10 h-10 bg-primary/10 rounded-lg flex items-center justify-center text-primary group-hover:bg-primary/20 transition-colors">
          {icon}
        </div>
      </CardHeader>
      <CardContent>
        <div className="flex items-center justify-between">
          {change && (
            <div
              className={cn(
                'flex items-center text-xs',
                change.isPositive ? 'text-green-600' : 'text-red-600',
              )}
            >
              <span className="font-medium">
                {change.isPositive ? '+' : ''}
                {change.value}%
              </span>
              <span className="text-muted-foreground ml-1">vs last month</span>
            </div>
          )}
          {subtitle && <p className={cn('text-xs', trendColor[trend])}>{subtitle}</p>}
        </div>
      </CardContent>

      {/* Decorative gradient */}
      <div className="absolute top-0 right-0 w-20 h-20 bg-gradient-to-br from-primary/10 to-transparent rounded-bl-full opacity-50"></div>
    </Card>
  );
}
