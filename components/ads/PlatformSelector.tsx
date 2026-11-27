import { useState } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { MapPin, Users, DollarSign, TrendingUp } from 'lucide-react';

interface Platform {
  id: string;
  name: string;
  description: string;
  currency: string;
  symbol: string;
  flag: string;
  audience: string;
  features: string[];
  pricing: {
    basic: number;
    premium: number;
    enterprise: number;
  };
  popular?: boolean;
}

interface PlatformSelectorProps {
  onPlatformSelect: (platform: Platform) => void;
  selectedPlatform?: string;
}

export const PlatformSelector = ({ onPlatformSelect, selectedPlatform }: PlatformSelectorProps) => {
  const [tempSelected, setTempSelected] = useState(selectedPlatform || 'uk');

  const platforms: Platform[] = [
    {
      id: 'uk',
      name: 'UK & Europe',
      description: 'Target UK and European markets with premium positioning',
      currency: 'GBP',
      symbol: '£',
      flag: '🇬🇧',
      audience: '65M+ UK residents',
      features: [
        'Higher purchasing power audience',
        'Premium brand positioning',
        'English-speaking market',
        'Strong e-commerce adoption',
        'Stripe payment integration',
      ],
      pricing: {
        basic: 7.99,
        premium: 24.99,
        enterprise: 79.99,
      },
      popular: true,
    },
    {
      id: 'nigeria',
      name: 'Nigeria & Africa',
      description: 'Reach the largest African market with local optimization',
      currency: 'USD',
      symbol: '$',
      flag: '🇳🇬',
      audience: '200M+ Nigerians',
      features: [
        'Largest African economy',
        'Growing middle class',
        'Mobile-first audience',
        'Local payment methods',
        'Stripe integration',
      ],
      pricing: {
        basic: 4999,
        premium: 14999,
        enterprise: 49999,
      },
    },
  ];

  const handleSelect = (platform: Platform) => {
    setTempSelected(platform.id);
    onPlatformSelect(platform);
  };

  return (
    <div className="space-y-6">
      <div className="text-center space-y-2">
        <h3 className="text-2xl font-semibold">Choose Your Target Market</h3>
        <p className="text-muted-foreground">
          Select the platform that best matches your target audience and business goals
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {platforms.map((platform) => (
          <Card
            key={platform.id}
            className={`cursor-pointer transition-all duration-300 hover:shadow-lg ${
              tempSelected === platform.id
                ? 'ring-2 ring-primary bg-primary/5 shadow-lg'
                : 'hover:bg-muted/50'
            } ${platform.popular ? 'border-primary' : ''}`}
            onClick={() => handleSelect(platform)}
          >
            {platform.popular && (
              <div className="absolute -top-3 left-1/2 transform -translate-x-1/2">
                <Badge className="bg-primary text-primary-foreground px-3 py-1">Most Popular</Badge>
              </div>
            )}

            <CardHeader className="pb-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center space-x-3">
                  <span className="text-3xl">{platform.flag}</span>
                  <div>
                    <CardTitle className="text-xl">{platform.name}</CardTitle>
                    <CardDescription className="flex items-center space-x-2">
                      <Users className="w-4 h-4" />
                      <span>{platform.audience}</span>
                    </CardDescription>
                  </div>
                </div>
                {tempSelected === platform.id && <Badge variant="default">Selected</Badge>}
              </div>
              <p className="text-sm text-muted-foreground mt-2">{platform.description}</p>
            </CardHeader>

            <CardContent className="space-y-4">
              {/* Pricing Overview */}
              <div className="bg-muted/50 rounded-lg p-4 space-y-2">
                <div className="flex items-center justify-between text-sm">
                  <span className="text-muted-foreground">Basic Plan</span>
                  <span className="font-medium">
                    {platform.symbol}
                    {platform.pricing.basic.toLocaleString()}
                  </span>
                </div>
                <div className="flex items-center justify-between text-sm">
                  <span className="text-muted-foreground">Premium Plan</span>
                  <span className="font-medium">
                    {platform.symbol}
                    {platform.pricing.premium.toLocaleString()}
                  </span>
                </div>
                <div className="flex items-center justify-between text-sm">
                  <span className="text-muted-foreground">Enterprise Plan</span>
                  <span className="font-medium">
                    {platform.symbol}
                    {platform.pricing.enterprise.toLocaleString()}
                  </span>
                </div>
              </div>

              {/* Features */}
              <div className="space-y-2">
                <h4 className="font-medium text-sm">Platform Benefits:</h4>
                <div className="space-y-1">
                  {platform.features.slice(0, 3).map((feature, index) => (
                    <div key={index} className="flex items-center space-x-2 text-sm">
                      <TrendingUp className="w-3 h-3 text-primary flex-shrink-0" />
                      <span className="text-muted-foreground">{feature}</span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Platform Details */}
              <div className="flex items-center justify-between text-xs text-muted-foreground pt-2 border-t">
                <div className="flex items-center space-x-1">
                  <MapPin className="w-3 h-3" />
                  <span>Currency: {platform.currency}</span>
                </div>
                <div className="flex items-center space-x-1">
                  <DollarSign className="w-3 h-3" />
                  <span>Gateway: Stripe</span>
                </div>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      <div className="text-center space-y-4">
        <Button size="lg" className="min-w-[250px]">
          Continue with {platforms.find((p) => p.id === tempSelected)?.name}
        </Button>

        <div className="text-xs text-muted-foreground space-y-1">
          <p>You can change your target platform anytime in settings</p>
          <p>Each platform is optimized for its specific market and currency</p>
        </div>
      </div>
    </div>
  );
};
