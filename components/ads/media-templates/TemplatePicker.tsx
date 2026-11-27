/**
 * How it works: Renders selectable cards for available media templates, grouped by kind.
 * The card layout leans on shadcn/ui Card components and dispatches selection updates.
 * How to run: Embedded within the Media Templates page.
 * Assumptions: Template metadata is static.
 * Limits: Currently lacks search/filtering—extend when catalog grows.
 */
import { memo } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { listTemplatesByKind } from './templateRegistry';
import type { MediaTemplateDefinition, MediaTemplateKind } from './types';

interface TemplatePickerProps {
  kind: MediaTemplateKind;
  activeTemplateId: string;
  onTemplateSelect: (template: MediaTemplateDefinition) => void;
}

export const TemplatePicker = memo(
  ({ kind, activeTemplateId, onTemplateSelect }: TemplatePickerProps) => {
    const templates = listTemplatesByKind(kind);
    return (
      <div className="grid gap-4">
        {templates.map((template) => {
          const isActive = template.id === activeTemplateId;
          return (
            <Card key={template.id} className={isActive ? 'border-2 border-primary shadow-lg' : ''}>
              <CardHeader>
                <CardTitle className="flex items-center justify-between text-base font-semibold">
                  <span>{template.name}</span>
                  <span className="text-xs uppercase text-muted-foreground">{template.format}</span>
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-3 text-sm text-muted-foreground">
                <p>{template.description}</p>
                <div className="flex items-center gap-2">
                  <div
                    className="h-8 w-8 rounded-full"
                    style={{
                      background: `linear-gradient(135deg, ${template.thumbnailGradient[0]}, ${template.thumbnailGradient[1]})`,
                    }}
                  />
                  <span>Accent: {template.accentColor}</span>
                </div>
                <Button
                  type="button"
                  variant={isActive ? 'default' : 'secondary'}
                  className="w-full"
                  onClick={() => onTemplateSelect(template)}
                >
                  {isActive ? 'Active Template' : 'Use Template'}
                </Button>
              </CardContent>
            </Card>
          );
        })}
      </div>
    );
  },
);

TemplatePicker.displayName = 'TemplatePicker';
