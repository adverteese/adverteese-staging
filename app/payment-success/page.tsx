'use client';

import { useSearchParams, Link } from '@/lib/navigation';
import { Suspense } from 'react';
import Navigation from '@/components/ui/navigation';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { CheckCircle, ArrowRight } from 'lucide-react';

const PaymentSuccessContent = () => {
  const [searchParams] = useSearchParams();
  const sessionId = searchParams.get('session_id');

  return (
    <div className="min-h-screen bg-background">
      <Navigation />

      <div className="container mx-auto px-4 py-20">
        <div className="max-w-md mx-auto">
          <Card className="text-center">
            <CardHeader>
              <div className="mx-auto w-16 h-16 bg-green-100 rounded-full flex items-center justify-center mb-4">
                <CheckCircle className="w-8 h-8 text-green-600" />
              </div>
              <CardTitle className="text-2xl text-green-600">Payment Successful!</CardTitle>
            </CardHeader>

            <CardContent className="space-y-6">
              <p className="text-muted-foreground">
                Thank you for your purchase! Your subscription has been activated and you can now
                access all the features of your plan.
              </p>

              {sessionId && (
                <div className="text-sm text-muted-foreground">
                  <p>Transaction ID: {sessionId}</p>
                </div>
              )}

              <div className="space-y-3">
                <Button asChild className="w-full">
                  <Link to="/dashboard">
                    Go to Dashboard
                    <ArrowRight className="ml-2 h-4 w-4" />
                  </Link>
                </Button>

                <Button asChild variant="outline" className="w-full">
                  <Link to="/ads/create">Create Your First Ad</Link>
                </Button>
              </div>

              <p className="text-xs text-muted-foreground">
                You will receive a confirmation email shortly with your receipt and subscription
                details.
              </p>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
};

const PaymentSuccess = () => (
  <Suspense fallback={null}>
    <PaymentSuccessContent />
  </Suspense>
);

export default PaymentSuccess;

