'use client';

import { useEffect } from 'react';
import { useNavigate } from '@/lib/navigation';

const Videv = () => {
  const navigate = useNavigate();

  useEffect(() => {
    localStorage.setItem('maintenanceBypass', '1');
    navigate('/', { replace: true });
  }, [navigate]);

  return null;
};

export default Videv;

