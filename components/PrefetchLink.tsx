import { Link, LinkProps } from '@/lib/navigation';
import { useCallback } from 'react';

interface PrefetchLinkProps extends LinkProps {
  onPrefetch?: () => Promise<unknown>;
}

const PrefetchLink = ({ onPrefetch, onMouseEnter, ...props }: PrefetchLinkProps) => {
  const handleMouseEnter = useCallback<React.MouseEventHandler<HTMLAnchorElement>>(
    (e) => {
      onMouseEnter?.(e);
      onPrefetch?.();
    },
    [onMouseEnter, onPrefetch],
  );

  return <Link onMouseEnter={handleMouseEnter} {...props} />;
};

export default PrefetchLink;

