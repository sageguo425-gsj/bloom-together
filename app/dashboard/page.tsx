'use client';

import { useEffect, useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import { useRouter } from 'next/navigation';
import type { User } from '@supabase/supabase-js';
import ScheduleHub from './components/ScheduleHub';
import HomeSections from './components/HomeSections';
import InstallPrompt from './components/InstallPrompt';
import CalendarSidebar from './components/CalendarSidebar';

export default function DashboardPage() {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const router = useRouter();

  useEffect(() => {
    const supabase = createClient();
    supabase.auth.getUser().then(({ data }) => {
      if (!data.user) {
        router.replace('/');
        return;
      }
      setUser(data.user);
      setLoading(false);
    });
  }, [router]);

  if (loading) {
    return (
      <div className="min-h-screen relative flex items-center justify-center">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-[#2e5e34] mx-auto mb-4"></div>
          <p className="text-[#3d6b42] font-light">加载中...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen relative">
      <main className="mx-auto max-w-7xl px-4 py-6 pb-24 sm:px-6 sm:py-12 md:pb-12 lg:max-w-[1400px] lg:px-8">
        <InstallPrompt />
        <div className="lg:flex lg:items-start lg:gap-5">
          <div className="min-w-0 flex-1">
            {user && <HomeSections userId={user.id} />}
            {user && <ScheduleHub userId={user.id} reviewOnly />}
          </div>
          <CalendarSidebar />
        </div>
      </main>
    </div>
  );
}
