'use client';

/**
 * How it works: Provides a polished image-based ad template composer with live preview.
 * Users tweak copy, brand color, and imagery while exporting production-ready creatives.
 * How to run: Visit /ads/media-templates after running `npm run dev`.
 * Assumptions: User is authenticated via the dashboard layout.
 * Limits: Exports rely on client rendering; very large images may degrade performance.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { DashboardLayout } from '@/components/dashboard/EnhancedDashboardLayout';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { toast } from 'sonner';
import { Download, Eye, EyeOff, RefreshCw, Save } from 'lucide-react';
import { toPng } from 'html-to-image';
import { TemplatePicker } from '@/components/ads/media-templates/TemplatePicker';
import { ImageTemplatePreview } from '@/components/ads/media-templates/ImageTemplatePreview';
import { useMediaTemplateState } from '@/components/ads/media-templates/useMediaTemplateState';
import { getTemplateById } from '@/components/ads/media-templates/templateRegistry';
import type {
  BackgroundFit,
  BackgroundPosition,
  MediaTemplateFormat,
} from '@/components/ads/media-templates/types';
import { getPreviewSizing } from '@/components/ads/media-templates/previewSizing';
import logger from '@/lib/logger';
import { AspectRatio } from '@/components/ui/aspect-ratio';
import { cn } from '@/lib/utils';

const MAX_FILE_BYTES = 4 * 1024 * 1024;

const formatLabels: Record<MediaTemplateFormat, string> = {
  'square-image': 'Square · 1:1',
  'vertical-image': 'Vertical · 4:5',
  'landscape-image': 'Landscape · 16:9',
};
const availableImageFormats: MediaTemplateFormat[] = [
  'square-image',
  'vertical-image',
  'landscape-image',
];

const BACKGROUND_FIT_OPTIONS: { value: BackgroundFit; label: string }[] = [
  { value: 'cover', label: 'Cover (fill frame)' },
  { value: 'contain', label: 'Contain (show entire image)' },
];

const BACKGROUND_POSITION_OPTIONS: { value: BackgroundPosition; label: string }[] = [
  { value: 'center', label: 'Center' },
  { value: 'top', label: 'Top' },
  { value: 'bottom', label: 'Bottom' },
  { value: 'left', label: 'Left' },
  { value: 'right', label: 'Right' },
];

const MediaTemplates = () => {
  const {
    inputs,
    selection,
    updateInputs,
    setTemplate,
    setImageFormat,
    resetAll,
    logTelemetry,
    persistableState,
  } = useMediaTemplateState();

  const imagePreviewRef = useRef<HTMLDivElement | null>(null);
  const setImagePreviewNode = useCallback((node: HTMLDivElement | null) => {
    imagePreviewRef.current = node;
  }, []);
  const [isDetailsHidden, setDetailsHidden] = useState(false);

  const activeImageTemplate = getTemplateById(selection.activeImageTemplateId);

  useEffect(() => {
    if (!activeImageTemplate) {
      setImagePreviewNode(null);
    }
  }, [activeImageTemplate, setImagePreviewNode]);

  const imageSizing = useMemo(
    () =>
      getPreviewSizing(selection.activeImageFormat, {
        isExpanded: !isDetailsHidden,
      }),
    [selection.activeImageFormat, isDetailsHidden],
  );

  const detailsPanelClass = useMemo(
    () =>
      cn(
        'w-full lg:max-w-md',
        isDetailsHidden ? 'hidden lg:flex lg:flex-col lg:gap-6' : 'flex flex-col gap-6',
      ),
    [isDetailsHidden],
  );

  const handleFileUpload = useCallback(
    (
      event: React.ChangeEvent<HTMLInputElement>,
      field: 'logoDataUrl' | 'backgroundImageDataUrl',
    ) => {
      const file = event.target.files?.[0];
      if (!file) return;
      if (file.size > MAX_FILE_BYTES) {
        toast.error('Please choose a file under 4MB for smooth previews.');
        event.target.value = '';
        return;
      }
      const reader = new FileReader();
      reader.onload = () => {
        const result = reader.result;
        if (typeof result === 'string') {
          updateInputs({ [field]: result });
        }
      };
      reader.onerror = () => {
        logger.error('File upload failed', reader.error);
        toast.error('Unable to read file. Please try again.');
      };
      reader.readAsDataURL(file);
    },
    [updateInputs],
  );

  const handlePngDownload = useCallback(async () => {
    if (!imagePreviewRef.current) {
      toast.error('Choose a template to export a preview.');
      return;
    }
    try {
      const dataUrl = await toPng(imagePreviewRef.current, {
        cacheBust: true,
        pixelRatio: 2,
        backgroundColor: '#0f172a',
      });
      const anchor = document.createElement('a');
      anchor.href = dataUrl;
      anchor.download = `${inputs.adName || 'ad-template'}.png`;
      anchor.click();
      logTelemetry({
        templateId: selection.activeImageTemplateId,
        interaction: 'exported-png',
        timestamp: Date.now(),
      });
      toast.success('PNG downloaded successfully.');
    } catch (error) {
      logger.error('PNG export failed', error);
      toast.error('Failed to export PNG. Please retry.');
    }
  }, [inputs.adName, logTelemetry, selection.activeImageTemplateId]);

  const handleSaveJson = useCallback(() => {
    const blob = new Blob([JSON.stringify(persistableState, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `${inputs.adName || 'ad-template'}.json`;
    anchor.click();
    URL.revokeObjectURL(url);
    logTelemetry({
      templateId: selection.activeImageTemplateId,
      interaction: 'saved-json',
      timestamp: Date.now(),
    });
    toast.success('Template saved as JSON.');
  }, [inputs.adName, logTelemetry, persistableState, selection.activeImageTemplateId]);

  const handleFormatChange = useCallback(
    (format: MediaTemplateFormat) => {
      setImageFormat(format);
    },
    [setImageFormat],
  );

  const handleReset = useCallback(() => {
    resetAll();
    toast.success('Template reset to defaults.');
  }, [resetAll]);

  return (
    <DashboardLayout
      title="Creative Templates"
      subtitle="Style polished ad creatives in seconds. Tweak your copy, brand color, and imagery while seeing a high fidelity preview update live."
    >
      <div className="mx-auto w-full max-w-7xl space-y-8 px-4 pb-12 pt-6 lg:px-8">
        <div className="grid gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)] lg:items-start">
          <Card className="relative flex min-h-[32rem] flex-col overflow-hidden border-0 bg-slate-950/90 text-white shadow-[0_30px_80px_-40px_rgba(15,23,42,0.9)]">
            <CardHeader className="space-y-4 border-b border-white/10 px-6 py-6 lg:px-8">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <p className="text-xs uppercase tracking-[0.35em] text-white/50">Template</p>
                  <CardTitle className="text-2xl font-semibold text-white">
                    {activeImageTemplate?.name ?? 'Choose a template'}
                  </CardTitle>
                  <p className="mt-2 max-w-xl text-sm text-white/70">
                    {activeImageTemplate?.description ??
                      'Select a template below and tailor it with your brand color, imagery, and copy.'}
                  </p>
                </div>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setDetailsHidden((prev) => !prev)}
                  className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/5 px-3 py-2 text-xs font-semibold text-white transition hover:bg-white/10"
                >
                  {isDetailsHidden ? (
                    <>
                      <Eye className="h-4 w-4" />
                      Show controls
                    </>
                  ) : (
                    <>
                      <EyeOff className="h-4 w-4" />
                      Focus preview
                    </>
                  )}
                </Button>
              </div>
              <Tabs
                value={selection.activeImageFormat}
                onValueChange={(value) => handleFormatChange(value as MediaTemplateFormat)}
                className="w-full"
              >
            <TabsList className="flex h-auto items-center gap-2 rounded-full border border-white/10 bg-white/10 p-1 text-xs font-medium uppercase tracking-[0.2em] text-white">
              {availableImageFormats.map((format) => (
                <TabsTrigger
                  key={format}
                  value={format}
                  className="rounded-full px-3 py-2 text-white/70 data-[state=active]:bg-white/90 data-[state=active]:text-slate-900"
                >
                      {formatLabels[format]}
                    </TabsTrigger>
                  ))}
                </TabsList>
              </Tabs>
            </CardHeader>
            <CardContent className="flex flex-1 flex-col gap-6 px-6 py-6 lg:px-8">
              <div
                className="relative mx-auto w-full"
                style={{ maxWidth: `min(100%, ${imageSizing.maxWidth}px)` }}
              >
                <AspectRatio ratio={imageSizing.aspectRatio} className="w-full">
                  <div className="flex h-full w-full items-center justify-center rounded-[2rem] border border-white/10 bg-slate-950/80 p-4 shadow-2xl shadow-black/40">
                    {activeImageTemplate ? (
                      <div ref={setImagePreviewNode} className="h-full w-full">
                        <ImageTemplatePreview template={activeImageTemplate} inputs={inputs} />
                      </div>
                    ) : (
                      <div className="flex h-full w-full items-center justify-center rounded-3xl border border-dashed border-white/20 bg-slate-900/60 text-sm uppercase tracking-[0.4em] text-white/50">
                        Select a template to preview
                      </div>
                    )}
                  </div>
                </AspectRatio>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <Button
                  onClick={handlePngDownload}
                  className="flex items-center gap-2 rounded-full bg-white/90 px-5 py-2 text-sm font-semibold text-slate-900 transition hover:bg-white"
                >
                  <Download className="h-4 w-4" />
                  Export PNG
                </Button>
                <Button
                  onClick={handleSaveJson}
                  variant="outline"
                  className="flex items-center gap-2 rounded-full border-white/30 bg-white/10 px-5 py-2 text-sm font-semibold text-white transition hover:bg-white/20"
                >
                  <Save className="h-4 w-4" />
                  Save JSON
                </Button>
                <Button
                  onClick={handleReset}
                  variant="ghost"
                  className="flex items-center gap-2 rounded-full border border-transparent px-4 py-2 text-sm font-semibold text-white/80 transition hover:border-white/20 hover:bg-white/10"
                >
                  <RefreshCw className="h-4 w-4" />
                  Reset
                </Button>
              </div>
            </CardContent>
          </Card>

          <div className={detailsPanelClass}>
            <Card>
              <CardHeader>
                <CardTitle>Copy & CTA</CardTitle>
                <p className="text-sm text-muted-foreground">
                  Headlines, supporting copy, and the button label sync directly with the preview.
                </p>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="space-y-2">
                  <Label htmlFor="adName">Headline</Label>
                  <Input
                    id="adName"
                    placeholder="Your flagship offer"
                    value={inputs.adName}
                    onChange={(event) => updateInputs({ adName: event.target.value })}
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="primaryText">Supporting copy</Label>
                  <Textarea
                    id="primaryText"
                    placeholder="Share a punchy value proposition or campaign hook."
                    value={inputs.primaryText}
                    onChange={(event) => updateInputs({ primaryText: event.target.value })}
                    rows={4}
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="ctaText">Call to action</Label>
                  <Input
                    id="ctaText"
                    placeholder="Book your demo"
                    value={inputs.ctaText}
                    onChange={(event) => updateInputs({ ctaText: event.target.value })}
                  />
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Brand styling</CardTitle>
                <p className="text-sm text-muted-foreground">
                  Tune the accent color, hero imagery, and logo badge to mirror your brand system.
                </p>
              </CardHeader>
              <CardContent className="space-y-5">
                <div className="flex flex-wrap items-center gap-6">
                  <div className="space-y-2">
                    <Label htmlFor="brandColor">Accent color</Label>
                    <div className="flex items-center gap-3">
                      <Input
                        id="brandColor"
                        type="color"
                        value={inputs.brandColor}
                        onChange={(event) => updateInputs({ brandColor: event.target.value })}
                        className="h-12 w-20 cursor-pointer rounded-full border border-border bg-background p-1"
                      />
                      <Input
                        value={inputs.brandColor}
                        onChange={(event) => updateInputs({ brandColor: event.target.value })}
                        className="w-28 uppercase"
                      />
                    </div>
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="textColor">Text color</Label>
                    <div className="flex items-center gap-3">
                      <Input
                        id="textColor"
                        type="color"
                        value={inputs.textColor ?? '#ffffff'}
                        onChange={(event) => updateInputs({ textColor: event.target.value })}
                        className="h-12 w-20 cursor-pointer rounded-full border border-border bg-background p-1"
                      />
                      <Input
                        value={inputs.textColor ?? '#ffffff'}
                        onChange={(event) => updateInputs({ textColor: event.target.value })}
                        className="w-28 uppercase"
                      />
                    </div>
                  </div>
                  <div className="flex-1 min-w-[220px] space-y-1 text-xs text-muted-foreground">
                    <p>Adjust accent and copy colors to keep contrast balanced across templates.</p>
                  </div>
                </div>
                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-2">
                    <Label htmlFor="image-fit">Image fit</Label>
                    <Select
                      value={inputs.backgroundFit ?? 'cover'}
                      onValueChange={(value) =>
                        updateInputs({ backgroundFit: value as BackgroundFit })
                      }
                    >
                      <SelectTrigger id="image-fit">
                        <SelectValue placeholder="Choose fit" />
                      </SelectTrigger>
                      <SelectContent>
                        {BACKGROUND_FIT_OPTIONS.map((option) => (
                          <SelectItem key={option.value} value={option.value}>
                            {option.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="image-position">Image focus</Label>
                    <Select
                      value={inputs.backgroundPosition ?? 'center'}
                      onValueChange={(value) =>
                        updateInputs({ backgroundPosition: value as BackgroundPosition })
                      }
                    >
                      <SelectTrigger id="image-position">
                        <SelectValue placeholder="Choose focus" />
                      </SelectTrigger>
                      <SelectContent>
                        {BACKGROUND_POSITION_OPTIONS.map((option) => (
                          <SelectItem key={option.value} value={option.value}>
                            {option.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="background-upload">Hero image</Label>
                  <Input
                    id="background-upload"
                    type="file"
                    accept="image/png,image/jpeg"
                    onChange={(event) => handleFileUpload(event, 'backgroundImageDataUrl')}
                  />
                  <p className="text-xs text-muted-foreground">
                    Recommended minimum 1200px on the longest side. Max 4MB.
                  </p>
                  {inputs.backgroundImageDataUrl ? (
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => updateInputs({ backgroundImageDataUrl: null })}
                      className="h-8 w-fit px-3 text-xs"
                    >
                      Remove hero image
                    </Button>
                  ) : null}
                </div>
                <div className="space-y-2">
                  <Label htmlFor="logo-upload">Logo</Label>
                  <Input
                    id="logo-upload"
                    type="file"
                    accept="image/png,image/jpeg,image/svg+xml"
                    onChange={(event) => handleFileUpload(event, 'logoDataUrl')}
                  />
                  <p className="text-xs text-muted-foreground">SVG or transparent PNG works best.</p>
                  {inputs.logoDataUrl ? (
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => updateInputs({ logoDataUrl: null })}
                      className="h-8 w-fit px-3 text-xs"
                    >
                      Remove logo
                    </Button>
                  ) : null}
                </div>
              </CardContent>
            </Card>
          </div>
        </div>

        <Card>
          <CardHeader>
            <CardTitle>Image templates</CardTitle>
            <p className="text-sm text-muted-foreground">
              Explore layouts tuned for ecommerce, product launches, and service promotions. Pick a
              template to update the preview instantly.
            </p>
          </CardHeader>
          <CardContent>
            <TemplatePicker
              kind="image"
              activeTemplateId={selection.activeImageTemplateId}
              onTemplateSelect={setTemplate}
            />
          </CardContent>
        </Card>
      </div>
    </DashboardLayout>
  );
};

export default MediaTemplates;
