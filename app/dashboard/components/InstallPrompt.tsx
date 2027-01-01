'use client';

import { useEffect, useState } from 'react';

type BeforeInstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
};

const DISMISS_KEY = 'bloom-install-dismissed';

export default function InstallPrompt() {
  const [deferred, setDeferred] = useState<BeforeInstallPromptEvent | null>(null);
  const [isIos, setIsIos] = useState(false);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const standalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as Navigator & { standalone?: boolean }).standalone === true;
    if (standalone) return;
    if (localStorage.getItem(DISMISS_KEY)) return;

    const ua = window.navigator.userAgent;
    const ios = /iphone|ipad|ipod/i.test(ua) && !/crios|fxios/i.test(ua);
    setIsIos(ios);
    setVisible(true);

    const handler = (e: Event) => {
      e.preventDefault();
      setDeferred(e as BeforeInstallPromptEvent);
      setVisible(true);
    };
    window.addEventListener('beforeinstallprompt', handler);
    return () => window.removeEventListener('beforeinstallprompt', handler);
  }, []);

  if (!visible) return null;

  const dismiss = () => {
    localStorage.setItem(DISMISS_KEY, '1');
    setVisible(false);
  };

  const install = async () => {
    if (!deferred) return;
    await deferred.prompt();
    const choice = await deferred.userChoice;
    if (choice.outcome === 'accepted') setVisible(false);
    setDeferred(null);
  };

  return (
    <div className="mx-auto mb-4 flex max-w-3xl items-center gap-3 rounded-2xl border border-[#78aa78]/40 bg-white/80 px-4 py-3 shadow-[0_4px_14px_rgba(70,120,70,0.12)] backdrop-blur">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/icon-192.png" alt="" className="h-10 w-10 flex-none rounded-xl" />
      <div className="flex-1 text-sm text-[#1d3320]">
        <p className="font-bold">安装到桌面</p>
        <p className="text-xs text-[#5a7a5e]">
          {deferred
            ? '装到手机桌面，像 App 一样一键打开'
            : isIos
              ? '点 Safari 底部「分享」→「添加到主屏幕」，以后一键打开'
              : '点浏览器右上角菜单 ⋮ →「添加到主屏幕 / 安装应用」'}
        </p>
      </div>
      {deferred && (
        <button
          type="button"
          onClick={() => void install()}
          className="flex-none rounded-full bg-gradient-to-br from-[#2e5e34] to-[#5a9367] px-4 py-2 text-sm font-bold text-white"
        >
          安装
        </button>
      )}
      <button
        type="button"
        aria-label="关闭"
        onClick={dismiss}
        className="flex-none px-1 text-lg leading-none text-[#93a894]"
      >
        ✕
      </button>
    </div>
  );
}
