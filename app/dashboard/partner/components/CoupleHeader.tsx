'use client'

import { useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { sendMessage } from '@/lib/services/partnerService'

interface Settings {
  together_since: string | null
  next_meet_date: string | null
  next_meet_note: string | null
  last_meet_date: string | null
}

function shanghaiToday(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date())
}
function daysBetween(a: string, b: string): number {
  return Math.round((new Date(`${b}T00:00:00`).getTime() - new Date(`${a}T00:00:00`).getTime()) / 86400000)
}
function fmtDate(d: string): string {
  const [, m, day] = d.split('-')
  return `${Number(m)}月${Number(day)}日`
}

export function CoupleHeader({ coupleKey, myName, partnerName, myAvatar, partnerAvatar }: { coupleKey: string; myName: string; partnerName: string; myAvatar?: string | null; partnerAvatar?: string | null }) {
  const [settings, setSettings] = useState<Settings | null>(null)
  const [showSettings, setShowSettings] = useState(false)
  const [form, setForm] = useState<Settings>({ together_since: '', next_meet_date: '', next_meet_note: '', last_meet_date: '' })
  const [saving, setSaving] = useState(false)
  const [encourageState, setEncourageState] = useState<'idle' | 'sending' | 'sent' | 'failed'>('idle')
  const today = shanghaiToday()

  const load = async () => {
    const supabase = createClient()
    const { data } = await supabase.from('couple_settings').select('*').eq('couple_key', coupleKey).maybeSingle()
    setSettings(data ?? { together_since: null, next_meet_date: null, next_meet_note: null, last_meet_date: null })
  }
  useEffect(() => { void load() }, [coupleKey])

  const openSettings = () => {
    setForm({
      together_since: settings?.together_since ?? '',
      next_meet_date: settings?.next_meet_date ?? '',
      next_meet_note: settings?.next_meet_note ?? '',
      last_meet_date: settings?.last_meet_date ?? '',
    })
    setShowSettings(true)
  }

  const save = async () => {
    setSaving(true)
    const supabase = createClient()
    const payload = {
      couple_key: coupleKey,
      together_since: form.together_since || null,
      next_meet_date: form.next_meet_date || null,
      next_meet_note: form.next_meet_note?.trim() || null,
      last_meet_date: form.last_meet_date || null,
    }
    const { error } = await supabase.from('couple_settings').upsert(payload, { onConflict: 'couple_key' })
    setSaving(false)
    if (error) { alert('保存失败，请重试'); return }
    setShowSettings(false)
    await load()
  }

  const encourage = async () => {
    if (encourageState === 'sending') return
    setEncourageState('sending')
    try {
      const ok = await Promise.race([
        sendMessage('♥ 鼓励一下：你今天也很棒，继续加油！', '❤️'),
        new Promise<boolean>((resolve) => setTimeout(() => resolve(false), 8000)),
      ])
      setEncourageState(ok ? 'sent' : 'failed')
    } catch {
      setEncourageState('failed')
    }
    setTimeout(() => setEncourageState('idle'), 3000)
  }

  const togetherDays = settings?.together_since ? daysBetween(settings.together_since, today) + 1 : null
  const meetIn = settings?.next_meet_date ? daysBetween(today, settings.next_meet_date) : null
  const lastAgo = settings?.last_meet_date ? daysBetween(settings.last_meet_date, today) : null
  const progress = settings?.last_meet_date && settings?.next_meet_date && daysBetween(settings.last_meet_date, settings.next_meet_date) > 0
    ? Math.min(100, Math.max(0, Math.round((daysBetween(settings.last_meet_date, today) / daysBetween(settings.last_meet_date, settings.next_meet_date)) * 100)))
    : null

  const inputCls = 'w-full box-border rounded-xl border border-[#78aa78]/45 bg-white px-3 py-[11px] text-[15px] outline-none focus:border-[#2e5e34]'
  const labelCls = 'mb-1.5 mt-3.5 block text-[13px] font-bold text-[#3d6b42]'

  const encourageLabel = encourageState === 'sending' ? '发送中…' : encourageState === 'sent' ? '已发送 ♥' : encourageState === 'failed' ? '发送失败，点我重试' : '♥ 鼓励一下'
  return (
    <div>
      {/* 桌面端居中标题区 */}
      <div className="hidden text-center lg:block lg:py-4">
        <div className="flex items-center justify-center">
          {myAvatar ? <img src={myAvatar} alt={myName} className="z-[2] h-[76px] w-[76px] rounded-full border-4 border-white object-cover shadow-[0_14px_30px_rgba(61,122,68,.35)]" /> : <div className="z-[2] grid h-[76px] w-[76px] place-items-center rounded-full border-4 border-white bg-gradient-to-br from-[#9cc49a] to-[#3d7a44] text-[26px] font-extrabold text-white shadow-[0_14px_30px_rgba(61,122,68,.35)]">{myName.charAt(0).toUpperCase()}</div>}
          <div className="z-[3] -mx-3 grid h-10 w-10 place-items-center rounded-full bg-white text-lg text-[#e06a8a] shadow-[0_8px_20px_rgba(224,106,138,.35)]">♥</div>
          {partnerAvatar ? <img src={partnerAvatar} alt={partnerName} className="z-[2] h-[76px] w-[76px] rounded-full border-4 border-white object-cover shadow-[0_14px_30px_rgba(224,106,138,.35)]" /> : <div className="z-[2] grid h-[76px] w-[76px] place-items-center rounded-full border-4 border-white bg-gradient-to-br from-[#f6c3d2] to-[#e06a8a] text-2xl font-extrabold text-white shadow-[0_14px_30px_rgba(224,106,138,.35)]">{partnerName.charAt(0).toUpperCase()}</div>}
        </div>
        <div className="mt-4 text-[13px] font-bold tracking-[0.3em] text-[#8aa583]">TOGETHER FOR</div>
        <button type="button" onClick={openSettings} className="cursor-pointer border-none bg-transparent text-[54px] font-extrabold leading-[1.1] text-[#2e5e34]">
          {togetherDays !== null ? <>{togetherDays} <span className="text-xl font-bold">天</span></> : '设置在一起的日子'}
        </button>
        <div className="text-[13px] text-[#7a9a7d]">{myName} ♥ {partnerName}{settings?.together_since ? ` · 自 ${settings.together_since.replace(/-/g, ' / ')}` : ''}</div>
        <div className="mt-[18px] flex flex-wrap items-center justify-center gap-3">
          <button type="button" onClick={openSettings} className="cursor-pointer rounded-full border border-[#8caf82]/30 bg-white/85 px-5 py-2.5 text-sm text-[#24351f]">
            {settings?.next_meet_date
              ? meetIn !== null && meetIn > 0
                ? <>🌿 还有 <b className="text-[#2e5e34]">{meetIn} 天</b>见面 · {fmtDate(settings.next_meet_date)}{settings.next_meet_note ? ` ${settings.next_meet_note}` : ''} <span className="text-[#9db8a0]">✎</span></>
                : meetIn === 0 ? <>🌿 今天见面！🎉 <span className="text-[#9db8a0]">✎</span></>
                : <>🌿 见面日期已过期，改个日期吧 <span className="text-[#9db8a0]">✎</span></>
              : <>🌿 还没有设置见面日期 <span className="text-[#9db8a0]">✎</span></>}
          </button>
          <button type="button" onClick={() => void encourage()} disabled={encourageState === 'sending'} className="relative z-10 cursor-pointer rounded-full border-none bg-gradient-to-r from-[#e06a8a] to-[#ef8fab] px-[26px] py-[11px] text-sm font-bold text-white shadow-[0_10px_24px_rgba(224,106,138,.4)] transition-transform active:scale-95 disabled:opacity-60">
            {encourageLabel}
          </button>
        </div>
      </div>
      <div className="lg:hidden">
      <div className="flex items-center gap-3">
        <div className="flex flex-none">
          {myAvatar ? <img src={myAvatar} alt={myName} className="h-[46px] w-[46px] rounded-full border-[3px] border-white object-cover" /> : <div className="grid h-[46px] w-[46px] place-items-center rounded-full border-[3px] border-white bg-[#2e5e34] text-lg font-extrabold text-white">{myName.charAt(0).toUpperCase()}</div>}
          {partnerAvatar ? <img src={partnerAvatar} alt={partnerName} className="-ml-3.5 h-[46px] w-[46px] rounded-full border-[3px] border-white object-cover" /> : <div className="-ml-3.5 grid h-[46px] w-[46px] place-items-center rounded-full border-[3px] border-white bg-[#e8a13c] text-lg font-extrabold text-white">{partnerName.charAt(0).toUpperCase()}</div>}
        </div>
        <div className="min-w-0 flex-1">
          <div className="text-xl font-extrabold text-[#1d3320]">恋爱空间</div>
          <button type="button" onClick={openSettings} className="text-left text-xs text-[#7a9a7d]">
            {togetherDays !== null ? `在一起第 ${togetherDays} 天` : '点这里设置在一起的日子'}
          </button>
        </div>
        <button type="button" onClick={() => void encourage()} disabled={encourageState === 'sending'} className="relative z-10 flex-none cursor-pointer rounded-full border-none bg-[#fde8e8] px-3.5 py-2 text-[13px] font-bold text-[#b31e1e] transition-transform active:scale-95 disabled:opacity-60">
          {encourageState === 'sending' ? '发送中…' : encourageState === 'sent' ? '已发送 ♥' : encourageState === 'failed' ? '发送失败，点我重试' : '♥ 鼓励一下'}
        </button>
      </div>

      <div className="mt-3.5 flex items-center gap-3.5 rounded-2xl border border-[#78aa78]/30 bg-white/95 p-4 shadow-[6px_8px_16px_rgba(46,94,52,0.14)]">
        <div className="min-w-0 flex-1">
          <div className="text-[15px] font-extrabold text-[#1d3320]">💞 下次见面</div>
          {settings?.next_meet_date ? (
            <>
              <div className="mt-[3px] text-xs text-[#7a9a7d]">
                {fmtDate(settings.next_meet_date)}{settings.next_meet_note ? ` · ${settings.next_meet_note}` : ''}
                {lastAgo !== null && lastAgo >= 0 ? ` · 上次见面 ${lastAgo} 天前` : ''}
              </div>
              {progress !== null && meetIn !== null && meetIn > 0 && (
                <div className="mt-2.5 h-1 rounded-full bg-[#e3f0dd]">
                  <div className="h-full rounded-full bg-[#2e5e34]" style={{ width: `${progress}%` }} />
                </div>
              )}
            </>
          ) : (
            <div className="mt-[3px] text-xs text-[#7a9a7d]">还没有设置见面日期，点 ✎ 设置后开始倒计时</div>
          )}
        </div>
        {meetIn !== null && (
          <div className="flex-none text-center">
            {meetIn > 0 ? (
              <div className="text-[32px] font-extrabold leading-none text-[#2e5e34]">{meetIn}<span className="text-[13px] font-bold"> 天</span></div>
            ) : meetIn === 0 ? (
              <div className="text-lg font-extrabold text-[#2e5e34]">今天见面！🎉</div>
            ) : (
              <div className="text-[13px] font-bold text-[#b3541e]">已过期<br />改个日期吧</div>
            )}
          </div>
        )}
        <button type="button" title="改日期" onClick={openSettings} className="flex-none cursor-pointer border-none bg-transparent p-1 text-[15px] text-[#9ab59d]">✎</button>
      </div>

      </div>

      {showSettings && (
        <div className="fixed inset-0 z-[70] flex items-end justify-center bg-[rgba(29,51,32,0.35)] sm:items-center" onClick={() => setShowSettings(false)}>
          <div className="flex max-h-[92dvh] w-full max-w-[420px] flex-col overflow-y-auto rounded-t-[22px] bg-[#f7fbf4] px-[18px] pt-2.5 sm:rounded-[22px]" onClick={(e) => e.stopPropagation()}>
            <div className="mx-auto mb-3 mt-0.5 h-1 w-10 rounded-full bg-[#cfe3c8]" />
            <div className="flex items-center justify-between">
              <div className="text-[17px] font-extrabold text-[#1d3320]">我们的日子</div>
              <button type="button" onClick={() => setShowSettings(false)} className="grid h-[30px] w-[30px] cursor-pointer place-items-center rounded-full border-none bg-[#eef6ea] text-sm text-[#5a7a5e]">✕</button>
            </div>
            <label className={labelCls}>在一起的日期</label>
            <input type="date" className={inputCls} value={form.together_since ?? ''} onChange={(e) => setForm({ ...form, together_since: e.target.value })} />
            <div className="mt-1 text-xs text-[#7a9a7d]">页头自动显示「在一起第 x 天」</div>
            <label className={labelCls}>下次见面日期</label>
            <input type="date" className={inputCls} value={form.next_meet_date ?? ''} onChange={(e) => setForm({ ...form, next_meet_date: e.target.value })} />
            <label className={labelCls}>见面备注</label>
            <input className={inputCls} placeholder="如：寒假回家" value={form.next_meet_note ?? ''} onChange={(e) => setForm({ ...form, next_meet_note: e.target.value })} />
            <label className={labelCls}>上次见面日期</label>
            <input type="date" className={inputCls} value={form.last_meet_date ?? ''} onChange={(e) => setForm({ ...form, last_meet_date: e.target.value })} />
            <div className="mt-1 text-xs text-[#7a9a7d]">用来算「上次见面 x 天前」和进度，可不填</div>
            <div className="sticky bottom-0 -mx-[18px] mt-4 border-t border-[#78aa78]/25 bg-[#f7fbf4] px-[18px] pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-3">
              <button type="button" disabled={saving} onClick={() => void save()} className="w-full cursor-pointer rounded-full border-none bg-gradient-to-br from-[#2e5e34] to-[#5a9367] py-3 text-[15px] font-bold text-white disabled:opacity-50">
                {saving ? '保存中…' : '保存'}
              </button>
              <div className="mt-2 text-center text-xs text-[#7a9a7d]">两人都能改，改完对方同步看到</div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
