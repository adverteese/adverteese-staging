'use client';

import Navigation from '@/components/ui/navigation';

const Maintenance = () => {
  return (
    <div className="min-h-screen flex flex-col">
      <Navigation />
      <div className="flex flex-1 flex-col items-center justify-center text-center p-8">
        <h1 className="text-4xl font-bold mb-4">We'll be back soon</h1>
        <p className="text-lg text-muted-foreground">
          Our site is currently undergoing scheduled maintenance. Please check back later.
        </p>
      </div>
    </div>
  );
};

export default Maintenance;
