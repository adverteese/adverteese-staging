import { useState, useRef } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/hooks/useAuth';
import { Avatar, AvatarImage, AvatarFallback } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { Camera, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import logger from '@/lib/logger';

interface ProfilePictureUploadProps {
  currentAvatarUrl?: string;
  onAvatarUpdate: (url: string) => void;
  firstName?: string;
  lastName?: string;
}

export const ProfilePictureUpload = ({
  currentAvatarUrl,
  onAvatarUpdate,
  firstName = '',
  lastName = '',
}: ProfilePictureUploadProps) => {
  const [uploading, setUploading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const { user, refreshAuth } = useAuth();

  const handleAvatarUpload = async (file: File, retryCount = 0) => {
    if (!user) {
      toast.error('You must be logged in to upload a profile picture');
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
        const refreshSuccess = await refreshAuth();

        if (!refreshSuccess && retryCount < 2) {
          setUploading(false);
          return setTimeout(() => handleAvatarUpload(file, retryCount + 1), 1000);
        } else if (!refreshSuccess) {
          throw new Error('Session expired. Please refresh the page and try again.');
        }

        // Get session again after refresh
        const { data: newSessionData } = await supabase.auth.getSession();
        session = newSessionData.session;
      }

      if (!session) {
        throw new Error('Unable to establish session. Please log in again.');
      }

      const fileExt = file.name.split('.').pop();
      const filePath = `${user.id}/${user.id}.${fileExt}`;

      // Upload to avatars bucket with user-specific path
      const { error: uploadError } = await supabase.storage.from('avatars').upload(filePath, file, {
        cacheControl: '3600',
        upsert: true,
      });

      if (uploadError) {
        if (uploadError.message?.includes('refresh_token') && retryCount < 2) {
          setUploading(false);
          return setTimeout(() => handleAvatarUpload(file, retryCount + 1), 1000);
        }
        throw uploadError;
      }

      const {
        data: { publicUrl },
      } = supabase.storage.from('avatars').getPublicUrl(filePath);

      // Add cache-busting timestamp to URL
      const timestampedUrl = `${publicUrl}?t=${Date.now()}`;

      // Update profile
      const { error: updateError } = await supabase
        .from('advertiser_profiles')
        .update({
          avatar_url: timestampedUrl,
        })
        .eq('user_id', user.id);

      if (updateError) {
        throw updateError;
      }

      onAvatarUpdate(timestampedUrl);
      toast.success('Profile picture updated successfully!');
    } catch (error: unknown) {
      logger.error('Avatar upload error', error);

      if (
        error instanceof Error &&
        (error.message?.includes('refresh_token') || error.message?.includes('session'))
      ) {
        toast.error('Session expired. Please refresh the page and try again.');
      } else {
        const message = error instanceof Error ? error.message : undefined;
        toast.error(message || 'Failed to upload profile picture');
      }
    } finally {
      setUploading(false);
    }
  };

  const handleFileInput = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (files.length > 0) {
      handleAvatarUpload(files[0]);
    }
  };

  const getInitials = () => {
    const first = firstName?.charAt(0) || '';
    const last = lastName?.charAt(0) || '';
    return `${first}${last}`.toUpperCase();
  };

  return (
    <div className="flex flex-col items-center space-y-4">
      <div className="relative">
        <Avatar className="w-24 h-24">
          <AvatarImage src={currentAvatarUrl} alt="Profile picture" />
          <AvatarFallback className="text-lg">{getInitials() || 'U'}</AvatarFallback>
        </Avatar>

        {uploading && (
          <div className="absolute inset-0 flex items-center justify-center bg-black/50 rounded-full">
            <Loader2 className="w-6 h-6 text-white animate-spin" />
          </div>
        )}
      </div>

      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        onChange={handleFileInput}
        className="hidden"
        disabled={uploading}
      />

      <Button
        variant="outline"
        size="sm"
        onClick={() => fileInputRef.current?.click()}
        disabled={uploading}
        className="flex items-center gap-2"
      >
        <Camera className="w-4 h-4" />
        {uploading ? 'Uploading...' : 'Upload Photo'}
      </Button>
    </div>
  );
};
