import React from 'react';
import { AlertCircle, RefreshCw, Wifi, WifiOff } from 'lucide-react';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Alert, AlertDescription } from '@/components/ui/alert';

interface ErrorStateProps {
  type?: 'network' | 'data' | 'permission' | 'general';
  title?: string;
  message?: string;
  onRetry?: () => void;
  showRetry?: boolean;
  className?: string;
}

export const ErrorState: React.FC<ErrorStateProps> = ({
  type = 'general',
  title,
  message,
  onRetry,
  showRetry = true,
  className = '',
}) => {
  const getErrorConfig = () => {
    switch (type) {
      case 'network':
        return {
          icon: <WifiOff className="h-12 w-12 text-red-500" />,
          title: title || 'Connection Error',
          message:
            message ||
            'Unable to connect to the server. Please check your internet connection and try again.',
          suggestion: 'Check your internet connection',
        };
      case 'data':
        return {
          icon: <AlertCircle className="h-12 w-12 text-yellow-500" />,
          title: title || 'Data Loading Error',
          message:
            message || 'Unable to load data. There might be a temporary issue with our services.',
          suggestion: 'Try refreshing the page',
        };
      case 'permission':
        return {
          icon: <AlertCircle className="h-12 w-12 text-orange-500" />,
          title: title || 'Access Denied',
          message: message || "You don't have permission to view this content.",
          suggestion: 'Contact your administrator for access',
        };
      default:
        return {
          icon: <AlertCircle className="h-12 w-12 text-red-500" />,
          title: title || 'Something went wrong',
          message: message || 'An unexpected error occurred. Please try again.',
          suggestion: 'If the problem persists, contact support',
        };
    }
  };

  const config = getErrorConfig();

  return (
    <Card className={`border-destructive/20 ${className}`}>
      <CardContent className="p-8">
        <div className="text-center space-y-4">
          <div className="flex justify-center">{config.icon}</div>

          <div className="space-y-2">
            <h3 className="text-lg font-semibold text-foreground">{config.title}</h3>
            <p className="text-muted-foreground max-w-md mx-auto">{config.message}</p>
          </div>

          {showRetry && onRetry && (
            <div className="flex justify-center pt-4">
              <Button onClick={onRetry} variant="outline" className="gap-2">
                <RefreshCw className="h-4 w-4" />
                Try Again
              </Button>
            </div>
          )}

          <Alert className="max-w-md mx-auto text-left">
            <AlertCircle className="h-4 w-4" />
            <AlertDescription className="text-sm">
              <strong>Tip:</strong> {config.suggestion}
            </AlertDescription>
          </Alert>
        </div>
      </CardContent>
    </Card>
  );
};

// Specific error components for common use cases
export const NetworkError: React.FC<Omit<ErrorStateProps, 'type'>> = (props) => (
  <ErrorState type="network" {...props} />
);

export const DataError: React.FC<Omit<ErrorStateProps, 'type'>> = (props) => (
  <ErrorState type="data" {...props} />
);

export const PermissionError: React.FC<Omit<ErrorStateProps, 'type'>> = (props) => (
  <ErrorState type="permission" {...props} />
);

// Connection status indicator
interface ConnectionStatusProps {
  isConnected: boolean;
  className?: string;
}

export const ConnectionStatus: React.FC<ConnectionStatusProps> = ({
  isConnected,
  className = '',
}) => (
  <div className={`flex items-center gap-2 ${className}`}>
    {isConnected ? (
      <>
        <Wifi className="h-4 w-4 text-green-500" />
        <span className="text-sm text-green-600">Connected</span>
      </>
    ) : (
      <>
        <WifiOff className="h-4 w-4 text-red-500" />
        <span className="text-sm text-red-600">Disconnected</span>
      </>
    )}
  </div>
);

export default ErrorState;
