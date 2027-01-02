'use client';

import { useEffect, useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import { useRouter, usePathname } from 'next/navigation';
import Link from 'next/link';
import dynamic from 'next/dynamic';
import { DashboardNav } from './partner/components/DashboardNav';

const DesktopPet = dynamic(
  () => import('./partner/components/DesktopPet').then((mod) => mod.DesktopPet),
  { ssr: false, loading: () => null }
);

// 本地 CSS 渐变背景（替代 Unsplash 外链，大陆直连更稳）
const BG =
  'linear-gradient(180deg,#e8f3e4 0%,#f4faf0 40%,#eef6ea 100%)';

const MOBILE_NAV = [
  { href: '/dashboard', label: '主页', icon: '⌂' },
  { href: '/dashboard/action', label: '行动', icon: '⚡' },
  { href: '/dashboard/pomodoro', label: '番茄钟', icon: '◷' },
  { href: '/dashboard/habits', label: '习惯', icon: '♡' },
  { href: '/dashboard/partner', label: '伴侣', icon: '⚭' },
];

export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const [loading, setLoading] = useState(true);
  const router = useRouter();
  const pathname = usePathname();
  const supabase = createClient();

  useEffect(() => {
    const checkAuth = async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) {
        router.push('/login');
        return;
      }
      setLoading(false);
    };

    checkAuth();
  }, [router, supabase]);

  if (loading) {
    return (
      <div
        className="min-h-screen relative flex items-center justify-center"
        style={{ background: BG }}
      >
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-[#2e5e34] mx-auto mb-4"></div>
          <p className="text-[#3d6b42] font-light">加载中...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen relative" style={{ background: BG }}>
      {/* 统一导航栏 */}
      <div className="hidden md:block">
        <DashboardNav />
      </div>

      <div className="pb-20 md:pb-0">{children}</div>

      {/* 移动端底部导航 */}
      <nav className="fixed bottom-3 left-3 right-3 z-50 flex rounded-[18px] border border-[#78aa78]/35 bg-white/85 px-1 py-2 shadow-[0_6px_18px_rgba(70,120,70,0.14)] backdrop-blur md:hidden">
        {MOBILE_NAV.map((item) => {
          const active =
            item.href === '/dashboard'
              ? pathname === '/dashboard'
              : item.href === '/dashboard/action'
                ? pathname?.startsWith('/dashboard/action') ||
                  pathname?.startsWith('/dashboard/projects') ||
                  pathname?.startsWith('/dashboard/tasks')
                : pathname?.startsWith(item.href);
          return (
            <Link
              key={item.href}
              href={item.href}
              className={`flex-1 rounded-xl py-1 text-center text-[11px] ${
                active ? 'bg-[#e3f0dd] font-extrabold text-[#2e5e34]' : 'text-[#7a9a7d]'
              }`}
            >
              <span className="mb-0.5 block text-[17px] leading-none">{item.icon}</span>
              {item.label}
            </Link>
          );
        })}
      </nav>

      <DesktopPet />
    </div>
  );
}
