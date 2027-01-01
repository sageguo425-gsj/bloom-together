'use client';

import { PomodoroProvider } from '@/lib/contexts/PomodoroContext';
import { ReactNode, useEffect } from 'react';

export function Providers({ children }: { children: ReactNode }) {
  useEffect(() => {
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('/sw.js').catch(() => {});
    }
  }, []);
  return (
    <PomodoroProvider>
      {children}
    </PomodoroProvider>
  );
}
