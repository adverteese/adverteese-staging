'use client';

import { useNavigate } from '@/lib/navigation';
import { Suspense, useEffect } from 'react';
import { AlertTriangle } from 'lucide-react';
import { Button } from '@/components/ui/button';

const NotFound = () => {
  const navigate = useNavigate();

  useEffect(() => {
    const path = typeof window !== 'undefined' ? window.location.pathname : '/';
    console.error('404 Error: User attempted to access non-existent route:', path);
  }, []);

  return (
    <Suspense>
        <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-indigo-50 to-indigo-100">
            <div className="text-center px-6 py-10 rounded-2xl shadow-xl bg-white animate-fade-in">
                <AlertTriangle className="w-16 h-16 mx-auto text-primary mb-4 animate-bounce" />
                <h1 className="text-7xl font-extrabold text-primary mb-2">404</h1>
                <p className="text-xl text-gray-700 mb-6">Uh-oh... this page took a vacation 🌴</p>
                <Button
                  onClick={() => navigate('/')}
                  className="px-6 py-3 bg-primary text-white rounded-full shadow-lg hover:bg-indigo-700 transition-all"
                >
                  Take Me Home 🏠
                </Button>
                <p className="mt-4 text-gray-500 text-sm">
                  (Don’t worry, we told it to send us a postcard.)
                </p>
            </div>
        </div>
    </Suspense>
     );
};

export default NotFound;

