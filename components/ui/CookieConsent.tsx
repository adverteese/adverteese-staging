import { useState, useEffect } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { X, Cookie, Shield, BarChart3 } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';

interface CookieConsentProps {
  onAccept?: () => void;
  onDecline?: () => void;
}

export const CookieConsent = ({ onAccept, onDecline }: CookieConsentProps) => {
  const [isVisible, setIsVisible] = useState(false);
  const [showDetails, setShowDetails] = useState(false);

  useEffect(() => {
    // Check if user has already made a choice
    const cookieConsent = localStorage.getItem('cookie-consent');
    if (!cookieConsent) {
      // Small delay to let the page load
      setTimeout(() => setIsVisible(true), 2000);
    }
  }, []);

  const handleAccept = () => {
    localStorage.setItem('cookie-consent', 'accepted');
    localStorage.setItem('cookie-consent-date', new Date().toISOString());
    setIsVisible(false);
    onAccept?.();
  };

  const handleDecline = () => {
    localStorage.setItem('cookie-consent', 'declined');
    localStorage.setItem('cookie-consent-date', new Date().toISOString());
    setIsVisible(false);
    onDecline?.();
  };

  const handleClose = () => {
    // Treat close as decline
    handleDecline();
  };

  const cookieTypes = [
    {
      name: 'Essential Cookies',
      icon: Shield,
      description: 'Required for basic site functionality and security',
      required: true,
    },
    {
      name: 'Analytics Cookies',
      icon: BarChart3,
      description: 'Help us understand how visitors interact with our website',
      required: false,
    },
    {
      name: 'Marketing Cookies',
      icon: Cookie,
      description: 'Used to deliver personalized advertisements',
      required: false,
    },
  ];

  return (
    <AnimatePresence>
      {isVisible && (
        <motion.div
          initial={{ y: 100, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          exit={{ y: 100, opacity: 0 }}
          transition={{ duration: 0.3 }}
          className="fixed bottom-4 left-4 right-4 md:left-auto md:right-4 md:max-w-md z-50"
        >
          <Card className="shadow-2xl border-2">
            <CardContent className="p-6 space-y-4">
              <div className="flex items-start justify-between">
                <div className="flex items-center gap-2">
                  <Cookie className="w-5 h-5 text-primary" />
                  <h3 className="font-semibold">Cookie Settings</h3>
                </div>
                <Button variant="ghost" size="sm" onClick={handleClose} className="h-6 w-6 p-0">
                  <X className="w-4 h-4" />
                </Button>
              </div>

              <p className="text-sm text-muted-foreground">
                We use cookies to enhance your browsing experience, serve personalized ads, and
                analyze our traffic. By clicking "Accept All", you consent to our use of cookies.
              </p>

              {showDetails && (
                <motion.div
                  initial={{ height: 0, opacity: 0 }}
                  animate={{ height: 'auto', opacity: 1 }}
                  className="space-y-3 border-t pt-3"
                >
                  {cookieTypes.map((type) => (
                    <div key={type.name} className="flex items-start gap-3">
                      <type.icon className="w-4 h-4 text-primary mt-0.5" />
                      <div className="flex-1">
                        <div className="flex items-center justify-between">
                          <h4 className="text-sm font-medium">{type.name}</h4>
                          <span className="text-xs text-muted-foreground">
                            {type.required ? 'Required' : 'Optional'}
                          </span>
                        </div>
                        <p className="text-xs text-muted-foreground">{type.description}</p>
                      </div>
                    </div>
                  ))}
                </motion.div>
              )}

              <div className="flex flex-col sm:flex-row gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setShowDetails(!showDetails)}
                  className="order-2 sm:order-1"
                >
                  {showDetails ? 'Hide Details' : 'Cookie Details'}
                </Button>
                <div className="flex gap-2 order-1 sm:order-2">
                  <Button variant="outline" size="sm" onClick={handleDecline} className="flex-1">
                    Decline
                  </Button>
                  <Button size="sm" onClick={handleAccept} className="flex-1">
                    Accept All
                  </Button>
                </div>
              </div>

              <p className="text-xs text-muted-foreground">
                You can change your preferences at any time in our{' '}
                <a href="/privacy" className="text-primary hover:underline">
                  Privacy Policy
                </a>
              </p>
            </CardContent>
          </Card>
        </motion.div>
      )}
    </AnimatePresence>
  );
};

export default CookieConsent;
