import type { ElementType } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Zap, Crown, Building, Gift } from 'lucide-react';

interface PlanTemplate {
  name: string;
  description: string;
  tier: 'free' | 'basic' | 'premium' | 'enterprise';
  price: number;
  price_yearly: number | null;
  supports_yearly: boolean;
  currency: string;
  ad_limit: number;
  max_platforms: number;
  ai_generation_credits: number;
  ai_generation_credits_yearly: number;
  ai_credit_cycle: 'monthly' | 'yearly';
  ai_generation_enabled: boolean;
  advanced_features_enabled: boolean;
  is_active: boolean;
  allowed_platforms: string[];
  features: string[];
  icon: ElementType;
  color: string;
}

const planTemplates: PlanTemplate[] = [
  {
    name: 'Starter',
    description:
      'Perfect for individuals getting started with ad creation — platform publishing not included',
    tier: 'free',
    price: 0,
    price_yearly: null,
    supports_yearly: false,
    currency: 'USD',
    ad_limit: 3,
    max_platforms: 0,
    ai_generation_credits: 0,
    ai_generation_credits_yearly: 0,
    ai_credit_cycle: 'monthly',
    ai_generation_enabled: false,
    advanced_features_enabled: false,
    is_active: true,
    allowed_platforms: [],
    features: ['Basic ad creation', 'Standard templates', 'Email support'],
    icon: Gift,
    color: 'bg-green-100 text-green-700',
  },
  {
    name: 'Professional',
    description: 'Ideal for small businesses and freelancers',
    tier: 'basic',
    price: 29,
    price_yearly: 299,
    supports_yearly: true,
    currency: 'USD',
    ad_limit: -1,
    max_platforms: -1,
    ai_generation_credits: 200,
    ai_generation_credits_yearly: 2400,
    ai_credit_cycle: 'monthly',
    ai_generation_enabled: true,
    advanced_features_enabled: false,
    is_active: true,
    allowed_platforms: [
      'google_ads',
      'facebook_ads',
      'instagram_ads',
      'tiktok_ads',
      'youtube_ads',
    ],
    features: ['AI ad generation', 'Multiple platforms', 'Priority support', 'Advanced analytics'],
    icon: Zap,
    color: 'bg-blue-100 text-blue-700',
  },
  {
    name: 'Business',
    description: 'For growing businesses with advanced needs',
    tier: 'premium',
    price: 99,
    price_yearly: 999,
    supports_yearly: true,
    currency: 'USD',
    ad_limit: -1,
    max_platforms: -1,
    ai_generation_credits: 600,
    ai_generation_credits_yearly: 7200,
    ai_credit_cycle: 'monthly',
    ai_generation_enabled: true,
    advanced_features_enabled: true,
    is_active: true,
    allowed_platforms: [
      'google_ads',
      'facebook_ads',
      'instagram_ads',
      'tiktok_ads',
      'youtube_ads',
    ],
    features: ['All AI features', 'All platforms', 'Advanced targeting', 'Custom branding'],
    icon: Crown,
    color: 'bg-purple-100 text-purple-700',
  },
  {
    name: 'Enterprise',
    description: 'Custom solution for large organizations',
    tier: 'enterprise',
    price: 299,
    price_yearly: 3299,
    supports_yearly: true,
    currency: 'USD',
    ad_limit: -1,
    max_platforms: -1,
    ai_generation_credits: 2000,
    ai_generation_credits_yearly: 24000,
    ai_credit_cycle: 'monthly',
    ai_generation_enabled: true,
    advanced_features_enabled: true,
    is_active: true,
    allowed_platforms: [
      'google_ads',
      'facebook_ads',
      'instagram_ads',
      'tiktok_ads',
      'youtube_ads',
    ],
    features: ['Unlimited AI generation', 'Dedicated support', 'Advanced reporting'],
    icon: Building,
    color: 'bg-orange-100 text-orange-700',
  },
];

interface PlanTemplatesProps {
  onSelectTemplate: (template: Omit<PlanTemplate, 'icon' | 'color'>) => void;
}

export default function PlanTemplates({ onSelectTemplate }: PlanTemplatesProps) {
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        {planTemplates.map((template) => {
          const IconComponent = template.icon;
          return (
            <Card key={template.name} className="cursor-pointer hover:shadow-lg transition-shadow">
              <CardHeader className="pb-3">
                <div className="flex items-center justify-between">
                  <div className={`p-2 rounded-lg ${template.color}`}>
                    <IconComponent className="h-5 w-5" />
                  </div>
                  <Badge variant={template.tier === 'free' ? 'secondary' : 'default'}>
                    {template.tier}
                  </Badge>
                </div>
                <CardTitle className="text-lg">{template.name}</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <p className="text-sm text-muted-foreground">{template.description}</p>
                <div className="space-y-2">
                  <div className="flex justify-between text-sm">
                    <span>Price:</span>
                    <span className="font-medium">
                      {template.price === 0 ? 'Free' : `$${template.price}/month`}
                    </span>
                  </div>
                  <div className="flex justify-between text-sm">
                    <span>Ad Limit:</span>
                    <span>
                      {template.tier === 'free' ? `${template.ad_limit} ads` : 'Unlimited ads'}
                    </span>
                  </div>
                  <div className="flex justify-between text-sm">
                    <span>Platforms:</span>
                    <span>
                      {template.tier === 'free' ? 'No external publishing' : 'All platforms'}
                    </span>
                  </div>
                </div>
                <div className="space-y-2">
                  <h5 className="text-sm font-medium">Key Features:</h5>
                  <ul className="text-xs text-muted-foreground space-y-1">
                    {template.features.slice(0, 3).map((feature, index) => (
                      <li key={index}>• {feature}</li>
                    ))}
                    {template.features.length > 3 && (
                      <li>• +{template.features.length - 3} more</li>
                    )}
                  </ul>
                </div>
                <Button
                  className="w-full"
                  variant="outline"
                  onClick={() =>
                    onSelectTemplate({
                      name: template.name,
                      description: template.description,
                      tier: template.tier,
                      price: template.price,
                      price_yearly: template.price_yearly,
                      supports_yearly: template.supports_yearly,
                      currency: template.currency,
                      ad_limit: template.ad_limit,
                      max_platforms: template.max_platforms,
                      ai_generation_credits: template.ai_generation_credits,
                      ai_generation_credits_yearly: template.ai_generation_credits_yearly,
                      ai_credit_cycle: template.ai_credit_cycle,
                      ai_generation_enabled: template.ai_generation_enabled,
                      advanced_features_enabled: template.advanced_features_enabled,
                      is_active: template.is_active,
                      allowed_platforms: template.allowed_platforms,
                      features: template.features,
                    })
                  }
                >
                  Use Template
                </Button>
              </CardContent>
            </Card>
          );
        })}
      </div>
    </div>
  );
}
