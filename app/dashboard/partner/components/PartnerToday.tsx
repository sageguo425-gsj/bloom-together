'use client'

import { useState } from 'react'
import { sendMessage } from '@/lib/services/partnerService'

interface TaskItem { id: number; title: string; start_time?: string | null; project_title?: string | null }

export function PartnerToday({ incomplete, completed }: { incomplete: TaskItem[]; completed: TaskItem[] }) {
  const [cheered, setCheered] = useState<number | null>(null)
  const cheer = async (t: TaskItem) => {
    const ok = await sendMessage(`👏 加油：「${t.title}」你一定可以的！`, '👏')
    if (ok) { setCheered(t.id); setTimeout(() => setCheered(null), 2500) }
  }
  if (incomplete.length === 0 && completed.length === 0) {
    return <div className="mt-3 rounded-2xl border border-[#78aa78]/30 bg-white/95 p-4 text-center text-sm text-[#93a894] shadow-[6px_8px_16px_rgba(46,94,52,0.14)] lg:mt-0 lg:rounded-[28px] lg:border-white/90 lg:bg-white/85 lg:px-[34px] lg:py-[30px] lg:shadow-[0_18px_40px_rgba(90,120,80,.12)]">对方今天还没有任务</div>
  }
  return (
    <div className="mt-3 rounded-2xl border border-[#78aa78]/30 bg-white/95 px-4 py-1.5 shadow-[6px_8px_16px_rgba(46,94,52,0.14)] lg:mt-0 lg:rounded-[28px] lg:border-white/90 lg:bg-white/85 lg:px-[34px] lg:py-[30px] lg:shadow-[0_18px_40px_rgba(90,120,80,.12)]">
      {completed.map((t) => (
        <div key={t.id} className="flex items-center gap-2.5 border-b border-dashed border-[#78aa78]/25 py-2 text-[15px] last:border-none">
          <span className="h-3.5 w-3.5 flex-none rounded-full border-2 border-[#2e5e34] bg-[#2e5e34]" />
          <span className="min-w-0 flex-1 truncate text-[#9ab59d] line-through">{t.title}</span>
          <span className="flex-none rounded-full bg-[#eef6ea] px-2.5 py-0.5 text-[11px] font-bold text-[#3d6b42]">已完成</span>
        </div>
      ))}
      {incomplete.map((t) => (
        <div key={t.id} className="flex items-center gap-2.5 border-b border-dashed border-[#78aa78]/25 py-2 text-[15px] last:border-none">
          <span className="h-3.5 w-3.5 flex-none rounded-full border-2 border-[#5a9367] bg-white" />
          <span className="min-w-0 flex-1 truncate font-semibold text-[#1d3320]">{t.title}
            {t.project_title && <span className="ml-2 text-xs font-normal text-[#7a9a7d]">{t.project_title}</span>}
          </span>
          {t.start_time && <span className="flex-none text-[11px] text-[#7a9a7d]">{t.start_time.slice(0, 5)}</span>}
          <button type="button" onClick={() => void cheer(t)} className="flex-none cursor-pointer rounded-full border-none bg-[#fff3d6] px-2.5 py-1 text-xs font-bold text-[#9a6b12]">
            {cheered === t.id ? '已加油 👏' : '👏 加油'}
          </button>
        </div>
      ))}
    </div>
  )
}
