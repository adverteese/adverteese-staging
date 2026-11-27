import React, { Component, ErrorInfo, ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from '@/components/ui/accordion';
import { AlertCircle, RefreshCw } from 'lucide-react';

interface Props {
  children: ReactNode;
  fallback?: ReactNode;
}

interface State {
  hasError: boolean;
  error?: Error;
  errorInfo?: ErrorInfo;
}

export class ErrorBoundary extends Component<Props, State> {
  constructor(props: Props) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('ErrorBoundary caught an error:', error, errorInfo);
    // keep errorInfo so we can show a component stack for easier debugging
    this.setState({ errorInfo });

    // Report authentication errors for potential session refresh
    if (
      error.message?.includes('refresh_token') ||
      error.message?.includes('JWT') ||
      error.message?.includes('session')
    ) {
      window.dispatchEvent(
        new CustomEvent('supabase-auth-error', {
          detail: { error },
        }),
      );
    }
  }

  render() {
    if (this.state.hasError) {
      if (this.props.fallback) {
        return this.props.fallback;
      }

      return (
        <Card className="max-w-md mx-auto mt-8">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-destructive">
              <AlertCircle className="w-5 h-5" />
              Something went wrong
            </CardTitle>
            <CardDescription>
              An unexpected error occurred. If this persists, please copy the details below and
              share them with support.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="text-sm text-muted-foreground">
              {this.state.error?.message || 'Unknown error occurred'}
            </div>
            {(this.state.error?.stack || this.state.errorInfo?.componentStack) && (
              <Accordion type="multiple" className="w-full">
                {this.state.error?.stack && (
                  <AccordionItem value="stack-trace">
                    <AccordionTrigger>Stack trace</AccordionTrigger>
                    <AccordionContent className="text-xs text-muted-foreground whitespace-pre-wrap break-all">
                      {this.state.error.stack}
                    </AccordionContent>
                  </AccordionItem>
                )}
                {this.state.errorInfo?.componentStack && (
                  <AccordionItem value="component-stack">
                    <AccordionTrigger>Component stack</AccordionTrigger>
                    <AccordionContent className="text-xs text-muted-foreground whitespace-pre-wrap break-all">
                      {this.state.errorInfo.componentStack}
                    </AccordionContent>
                  </AccordionItem>
                )}
              </Accordion>
            )}
            <div className="flex gap-2">
              <Button
                onClick={() => {
                  this.setState({ hasError: false });
                  window.location.reload();
                }}
                className="flex items-center gap-2"
              >
                <RefreshCw className="w-4 h-4" />
                Refresh Page
              </Button>
              <Button variant="outline" onClick={() => this.setState({ hasError: false })}>
                Try Again
              </Button>
              <Button
                variant="outline"
                onClick={() => {
                  const details = [
                    this.state.error?.message,
                    this.state.error?.stack,
                    this.state.errorInfo?.componentStack,
                  ]
                    .filter(Boolean)
                    .join('\n\n');
                  navigator.clipboard.writeText(details).catch(() => {
                    /* clipboard not available */
                  });
                }}
              >
                Copy Details
              </Button>
            </div>
          </CardContent>
        </Card>
      );
    }

    return this.props.children;
  }
}
