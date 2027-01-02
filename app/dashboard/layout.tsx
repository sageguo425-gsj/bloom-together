'use client';

import { useEffect, useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import { useRouter, usePathname } from 'next/navigation';
import dynamic from 'next/dynamic';
import { DashboardNav } from './partner/components/DashboardNav';

const DesktopPet = dynamic(
  () => import('./partner/components/DesktopPet').then((mod) => mod.DesktopPet),
  { ssr: false, loading: () => null }
);

// 本地 CSS 渐变背景（替代 Unsplash 外链，大陆直连更稳）
const BG =
  'linear-gradient(180deg,#e8f3e4 0%,#f4faf0 40%,#eef6ea 100%)';

const NAV_ICONS: Record<string, React.ReactNode> = {
  '/dashboard': (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="h-[22px] w-[22px]">
      <path d="M3 10.5 12 3l9 7.5" />
      <path d="M5 9.5V21h14V9.5" />
    </svg>
  ),
  '/dashboard/action': (
    <svg viewBox="0 0 24 24" fill="currentColor" className="h-[22px] w-[22px]">
      <path d="M13 2 4.5 13.5H11L9.5 22 19 10h-6.5L13 2z" />
    </svg>
  ),
  '/dashboard/habits': (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="h-[22px] w-[22px]">
      <path d="M12 20.5S3.5 15 3.5 9.3A4.8 4.8 0 0 1 12 6a4.8 4.8 0 0 1 8.5 3.3c0 5.7-8.5 11.2-8.5 11.2z" />
    </svg>
  ),
  '/dashboard/partner': (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" className="h-[22px] w-[22px]">
      <circle cx="9" cy="12" r="5.5" />
      <circle cx="15" cy="12" r="5.5" />
    </svg>
  ),
};

const MOBILE_NAV = [
  { href: '/dashboard', label: '主页' },
  { href: '/dashboard/action', label: '行动' },
  { href: '/dashboard/habits', label: '习惯' },
  { href: '/dashboard/partner', label: '恋爱' },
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
      // 先用本地 session 立刻放行，避免跨海验证卡住整页；后台再校验
      const { data: { session } } = await supabase.auth.getSession();
      if (session) setLoading(false);
      const timeout = new Promise<null>((r) => setTimeout(() => r(null), 6000));
      const result = await Promise.race([
        supabase.auth.getUser().then((r) => r.data.user).catch(() => null),
        timeout,
      ]);
      if (result === null && !session) {
        // 网络超时且无本地 session：放行进页面，各板块自行处理未登录
        setLoading(false);
        return;
      }
      if (!result && !session) {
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

      <div className="pb-28 md:pb-0">{children}</div>

      {/* 移动端底部导航：悬浮玻璃胶囊 */}
      <nav
        className="fixed left-[14px] right-[14px] z-50 flex rounded-[24px] border border-[#78aa78]/35 bg-white/[0.82] p-1.5 shadow-[0_10px_28px_rgba(46,94,52,0.20)] backdrop-blur-[14px] md:hidden"
        style={{ bottom: 'calc(14px + env(safe-area-inset-bottom))' }}
      >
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
            <a
              key={item.href}
              href={item.href}
              className={`flex flex-1 flex-col items-center gap-0.5 rounded-[14px] px-0 pb-[5px] pt-[7px] text-[11px] transition-all duration-300 ${
                active
                  ? 'bg-[#dceccb] font-extrabold text-[#2e5e34]'
                  : 'font-semibold text-[#7a9a7d]'
              }`}
            >
              <span
                className="block leading-none transition-transform duration-300"
                style={{ transform: active ? 'scale(1.12)' : 'scale(1)' }}
              >
                {NAV_ICONS[item.href]}
              </span>
              {item.label}
            </a>
          );
        })}
      </nav>

      <DesktopPet />
    </div>
  );
}
