import { useState } from 'react';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { ImageUpload } from './ImageUpload';

export interface BrandKit {
  palette: string[];
  fonts: {
    heading: string;
    body: string;
  };
  logo?: string;
  styleAdjectives: string[];
}

interface BrandKitFormProps {
  value?: BrandKit;
  onChange?: (kit: BrandKit) => void;
}

export const BrandKitForm = ({ value, onChange }: BrandKitFormProps) => {
  const [palette, setPalette] = useState<string[]>(value?.palette || ['#000000', '#ffffff']);
  const [fonts, setFonts] = useState({
    heading: value?.fonts.heading || '',
    body: value?.fonts.body || '',
  });
  const [logo, setLogo] = useState<string | undefined>(value?.logo);
  const [styleAdjectives, setStyleAdjectives] = useState(value?.styleAdjectives.join(', ') || '');

  const update = (next: Partial<BrandKit>) => {
    const kit: BrandKit = {
      palette,
      fonts,
      logo,
      styleAdjectives: styleAdjectives
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
      ...next,
    };
    onChange?.(kit);
  };

  const updatePalette = (index: number, color: string) => {
    const next = [...palette];
    next[index] = color;
    setPalette(next);
    update({ palette: next });
  };

  const addColor = () => {
    const next = [...palette, '#000000'];
    setPalette(next);
    update({ palette: next });
  };

  return (
    <Card>
      <CardContent className="space-y-6 p-6">
        <div className="space-y-2">
          <Label>Color Palette</Label>
          <div className="flex flex-wrap gap-2">
            {palette.map((color, idx) => (
              <Input
                key={idx}
                type="color"
                value={color}
                onChange={(e) => updatePalette(idx, e.target.value)}
                className="h-10 w-16 cursor-pointer"
              />
            ))}
            <Button type="button" variant="outline" size="sm" onClick={addColor}>
              Add
            </Button>
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="heading-font">Heading Font</Label>
            <Input
              id="heading-font"
              value={fonts.heading}
              onChange={(e) => {
                const next = { ...fonts, heading: e.target.value };
                setFonts(next);
                update({ fonts: next });
              }}
              placeholder="e.g. Roboto"
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="body-font">Body Font</Label>
            <Input
              id="body-font"
              value={fonts.body}
              onChange={(e) => {
                const next = { ...fonts, body: e.target.value };
                setFonts(next);
                update({ fonts: next });
              }}
              placeholder="e.g. Open Sans"
            />
          </div>
        </div>

        <div className="space-y-2">
          <Label>Logo</Label>
          <ImageUpload
            onImageSelect={(url) => {
              setLogo(url);
              update({ logo: url });
            }}
            selectedImage={logo}
          />
        </div>

        <div className="space-y-2">
          <Label htmlFor="style-adjectives">Style Adjectives</Label>
          <Input
            id="style-adjectives"
            value={styleAdjectives}
            onChange={(e) => {
              setStyleAdjectives(e.target.value);
              update({});
            }}
            placeholder="e.g. modern, clean, vibrant"
          />
        </div>
      </CardContent>
    </Card>
  );
};

export default BrandKitForm;
