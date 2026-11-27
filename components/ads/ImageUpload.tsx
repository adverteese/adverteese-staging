// @ts-nocheck
import Image from 'next/image';
import { useState, useRef } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/hooks/useAuth';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Upload, X, ImageIcon } from 'lucide-react';
import { toast } from 'sonner';
import logger from '@/lib/logger';
import { useServerRateLimit } from '@/hooks/useServerRateLimit';

interface ImageUploadProps {
  onImageSelect: (url: string) => void;
  selectedImage?: string;
  className?: string;
}

export type UploadResponse = {
  message?: string;
};

export const ImageUpload = ({ onImageSelect, selectedImage, className }: ImageUploadProps) => {
  const [uploading, setUploading] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const { user } = useAuth();
  const { checkRateLimit } = useServerRateLimit();

  const handleFile = async (file: File, retryCount = 0) => {
    logger.debug('Starting file upload');

    const rate = await checkRateLimit('upload');
    if (!rate.allowed) {
      return;
    }

    if (!user) {
      toast.error('You must be logged in to upload images');
      return;
    }

    if (file.size > 2 * 1024 * 1024) {
      toast.error('File size must be less than 2MB');
      return;
    }

    if (!file.type.startsWith('image/')) {
      toast.error('Please select an image file');
      return;
    }

    setUploading(true);
    try {
      // Ensure we have a valid session
      const {
        data: { session: initialSession },
        error: sessionError,
      } = await supabase.auth.getSession();
      let session = initialSession;

      if (sessionError || !session) {
        logger.debug('Session invalid, attempting refresh');
        const { data: refreshData, error: refreshError } = await supabase.auth.refreshSession();

        if (refreshError) {
          if (retryCount < 2) {
            logger.debug('Refresh failed, retrying');
            setUploading(false);
            return setTimeout(() => handleFile(file, retryCount + 1), 1000);
          }
          throw new Error('Session expired. Please refresh the page and try again.');
        }

        session = refreshData.session;
      }

      if (!session) {
        throw new Error('Unable to establish session. Please log in again.');
      }

      const fileExt = file.name.split('.').pop();
      const fileName = `${user.id}/${Date.now()}.${fileExt}`;

      const { error: uploadError } = await supabase.storage
        .from('ad-images')
        .upload(fileName, file, {
          cacheControl: '3600',
          upsert: true,
        });

      if (uploadError) {
        if (uploadError.message?.includes('refresh_token') && retryCount < 2) {
          setUploading(false);
          return setTimeout(() => handleFile(file, retryCount + 1), 1000);
        }
        throw uploadError;
      }

      const {
        data: { publicUrl },
      } = supabase.storage.from('ad-images').getPublicUrl(fileName);

      onImageSelect(publicUrl);
      toast.success('Image uploaded successfully!');
    } catch (error: UploadResponse) {
      logger.error('Upload error', error);

      if (error.message?.includes('refresh_token') || error.message?.includes('session')) {
        toast.error('Session expired. Please refresh the page and try again.');
      } else if (error.message?.includes('storage')) {
        toast.error('Storage service unavailable. Please try again.');
      } else {
        toast.error(error.message || 'Failed to upload image');
      }
    } finally {
      setUploading(false);
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragActive(false);

    const files = Array.from(e.dataTransfer.files);
    if (files.length > 0) {
      handleFile(files[0]);
    }
  };

  const handleFileInput = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (files.length > 0) {
      handleFile(files[0]);
    }
  };

  const removeImage = () => {
    onImageSelect('');
  };

  return (
    <div className={className}>
      {selectedImage ? (
        <Card className="relative">
          <Image unoptimized width={1200} height={800}
            src={selectedImage}
            alt="Selected ad image"
            className="w-full h-48 object-cover rounded-lg"
          />
          <Button
            variant="destructive"
            size="icon"
            className="absolute top-2 right-2"
            onClick={removeImage}
          >
            <X className="w-4 h-4" />
          </Button>
        </Card>
      ) : (
        <Card
          className={`
            relative border-2 border-dashed p-8 text-center cursor-pointer transition-colors
            ${dragActive ? 'border-primary bg-primary/5' : 'border-muted-foreground/25'}
            ${uploading ? 'opacity-50 cursor-not-allowed' : 'hover:border-primary/50'}
          `}
          onDragOver={(e) => {
            e.preventDefault();
            setDragActive(true);
          }}
          onDragLeave={() => setDragActive(false)}
          onDrop={handleDrop}
          onClick={() => fileInputRef.current?.click()}
        >
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            onChange={handleFileInput}
            className="hidden"
            disabled={uploading}
          />

          <div className="space-y-4">
            <div className="mx-auto w-12 h-12 text-muted-foreground">
              {uploading ? (
                <div className="animate-spin rounded-full h-12 w-12 border-2 border-primary border-t-transparent" />
              ) : (
                <ImageIcon className="w-full h-full" />
              )}
            </div>

            <div>
              <p className="text-sm font-medium">
                {uploading ? 'Uploading...' : 'Upload an image for your ad'}
              </p>
              <p className="text-xs text-muted-foreground">
                Drag & drop or click to browse (max 2MB)
              </p>
            </div>

            <Button
              variant="outline"
              disabled={uploading}
              onClick={(e) => {
                e.stopPropagation();
                fileInputRef.current?.click();
              }}
            >
              <Upload className="w-4 h-4 mr-2" />
              Choose File
            </Button>
          </div>
        </Card>
      )}
    </div>
  );
};

