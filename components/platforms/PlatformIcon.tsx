import Image from 'next/image';
import { cn } from '@/lib/utils';

type PlatformIconProps = {
  icon: string;
  name: string;
  className?: string;
  size?: number;
};

export const PlatformIcon = ({ icon, name, className, size = 20 }: PlatformIconProps) => {
  return (
    <Image
      src={icon}
      alt={`${name} icon`}
      width={size}
      height={size}
      className={cn('shrink-0 object-contain', className)}
    />
  );
};
