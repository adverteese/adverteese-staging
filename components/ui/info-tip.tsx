'use client';

import * as React from 'react';
import { Info } from 'lucide-react';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import { INFO_TIPS, type InfoTipKey } from '@/utils/infoTips';

/**
 * A small (i) that explains a term in plain words when hovered, focused
 * or tapped. Use <InfoTip term="tracking" /> next to any confusing label.
 */
export function InfoTip({ term, className }: { term: InfoTipKey; className?: string }) {
  const text = INFO_TIPS[term];
  return (
    <TooltipProvider delayDuration={100}>
      <Tooltip>
        <TooltipTrigger asChild>
          <button
            type="button"
            aria-label={`What does this mean? ${text}`}
            className={`ml-1.5 inline-flex align-middle text-muted-foreground hover:text-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-full ${className ?? ''}`}
          >
            <Info className="h-4 w-4" aria-hidden="true" />
          </button>
        </TooltipTrigger>
        <TooltipContent className="max-w-xs">{text}</TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}
