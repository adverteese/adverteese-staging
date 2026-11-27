import { useEffect } from 'react';
import { usePageLoading } from '@/hooks/usePageLoading';

const PageLoader = () => {
  const { setLoading } = usePageLoading();

  useEffect(() => {
    setLoading(true);
    return () => setLoading(false);
  }, [setLoading]);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center">
      <div className="h-12 w-12 animate-spin rounded-full border-4 border-primary border-t-transparent" />
    </div>
  );
};

export default PageLoader;
