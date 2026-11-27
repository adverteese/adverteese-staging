import { createContext, useContext, useState, ReactNode } from 'react';

interface PageLoadingContextValue {
  isLoading: boolean;
  setLoading: (loading: boolean) => void;
}

const PageLoadingContext = createContext<PageLoadingContextValue | undefined>(undefined);

export const PageLoadingProvider = ({ children }: { children: ReactNode }) => {
  const [isLoading, setLoading] = useState(false);
  return (
    <PageLoadingContext.Provider value={{ isLoading, setLoading }}>
      {children}
    </PageLoadingContext.Provider>
  );
};

export const usePageLoading = () => {
  const context = useContext(PageLoadingContext);
  if (!context) {
    throw new Error('usePageLoading must be used within a PageLoadingProvider');
  }
  return context;
};
