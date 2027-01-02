'use client'

import { useCallback, useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { sendMessage } from '@/lib/services/partnerService'
import { autoCheckinHabitToday } from '@/lib/services/habitAutoCheckin'

const ICONS = ['📖', '🏃', '🏋️', '🏊', '🧘', '🌅', '🌙', '💧', '✍️', '🎓', '💻', '🗣️', '🥗', '📵', '🐷', '💝', '🤸', '✨', '🎵', '🎨', '📓', '🪞', '🎯', '🌱']

interface CoupleHabit { id: string; name: string; icon: string }
interface Checkin { couple_habit_id: string; user_id: string; checkin_date: string; created_at?: string }

function shanghaiToday(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date())
}
function addDays(d: string, n: number): string {
  const dt = new Date(`${d}T00:00:00`); dt.setDate(dt.getDate() + n)
  return dt.toISOString().slice(0, 10)
}

export function CoupleHabits({ coupleKey, myId, partnerId, myName, partnerName, myAvatar, partnerAvatar }: { coupleKey: string; myId: string; partnerId: string; myName: string; partnerName: string; myAvatar?: string | null; partnerAvatar?: string | null }) {
  const [habits, setHabits] = useState<CoupleHabit[]>([])
  const [checkins, setCheckins] = useState<Checkin[]>([])
  const [showCreate, setShowCreate] = useState(false)
  const [name, setName] = useState('')
  const [icon, setIcon] = useState('🏃')
  const [praised, setPraised] = useState<string | null>(null)
  const [myHabits, setMyHabits] = useState<{ id: string; name: string; icon: string }[]>([])
  const [myPersonalCheckins, setMyPersonalCheckins] = useState<{ habit_id: string; checkin_date: string }[]>([])
  const today = shanghaiToday()

  const load = useCallback(async () => {
    const supabase = createClient()
    const { data: hs } = await supabase.from('couple_habits').select('id, name, icon').eq('couple_key', coupleKey).order('created_at', { ascending: true })
    setHabits(hs ?? [])
    if (hs && hs.length > 0) {
      const since = addDays(today, -60)
      const { data: cs } = await supabase.from('couple_habit_checkins').select('couple_habit_id, user_id, checkin_date, created_at')
        .in('couple_habit_id', hs.map((h) => h.id)).gte('checkin_date', since)
      setCheckins(cs ?? [])
    } else setCheckins([])
    // 本人习惯（同名联动）
    const { data: mh } = await supabase.from('habits').select('id, name, icon').eq('user_id', myId).eq('is_active', true)
    setMyHabits(mh ?? [])
    if (mh && mh.length > 0) {
      const { data: pc } = await supabase.from('habit_checkins').select('habit_id, checkin_date')
        .eq('user_id', myId).in('habit_id', mh.map((h) => h.id)).gte('checkin_date', addDays(today, -60))
      setMyPersonalCheckins(pc ?? [])
    }
  }, [coupleKey, today, myId])

  useEffect(() => { void load() }, [load])

  const linkedHabitId = (hid: string) => {
    const ch = habits.find((h) => h.id === hid)
    return ch ? myHabits.find((h) => h.name === ch.name)?.id : undefined
  }
  const has = (hid: string, uid: string, date: string) => {
    if (checkins.some((c) => c.couple_habit_id === hid && c.user_id === uid && c.checkin_date === date)) return true
    if (uid === myId) {
      const lid = linkedHabitId(hid)
      if (lid && myPersonalCheckins.some((c) => c.habit_id === lid && c.checkin_date === date)) return true
    }
    return false
  }
  const streak = (hid: string) => {
    let d = has(hid, myId, today) && has(hid, partnerId, today) ? today : addDays(today, -1)
    let n = 0
    while (has(hid, myId, d) && has(hid, partnerId, d)) { n++; d = addDays(d, -1) }
    return n
  }
  // 本周一
  const monday = addDays(today, -((new Date(`${today}T00:00:00`).getDay() + 6) % 7))
  const weekDays = Array.from({ length: 7 }, (_, i) => addDays(monday, i))
  const weekBoth = (hid: string) => weekDays.filter((d) => d <= today && has(hid, myId, d) && has(hid, partnerId, d)).length

  const checkin = async (hid: string) => {
    const supabase = createClient()
    const { error } = await supabase.from('couple_habit_checkins').insert({ couple_habit_id: hid, user_id: myId, checkin_date: today })
    if (error && !error.message.includes('duplicate')) { alert('打卡失败，请重试'); return }
    const lid = linkedHabitId(hid)
    if (lid) { try { await autoCheckinHabitToday(supabase, myId, lid) } catch { /* 个人习惯同步失败不阻塞 */ } }
    await load()
  }
  const create = async () => {
    if (!name.trim()) return
    const supabase = createClient()
    const { error } = await supabase.from('couple_habits').insert({ couple_key: coupleKey, name: name.trim(), icon, created_by: myId })
    if (error) { alert('创建失败，请重试'); return }
    setShowCreate(false); setName(''); await load()
  }
  const remove = async (h: CoupleHabit) => {
    if (!confirm(`删除一起打卡「${h.name}」？打卡记录会一起删除。`)) return
    const supabase = createClient()
    await supabase.from('couple_habits').delete().eq('id', h.id)
    await load()
  }
  const praise = async (h: CoupleHabit) => {
    const ok = await sendMessage(`♥ 夸夸：${h.icon} ${h.name} 打卡了，太棒了！`, '❤️')
    if (ok) { setPraised(h.id); setTimeout(() => setPraised(null), 2500) }
  }

  const cardCls = 'mt-3 rounded-2xl border border-[#78aa78]/30 bg-white/95 p-4 shadow-[6px_8px_16px_rgba(46,94,52,0.14)] lg:mt-0 lg:rounded-[28px] lg:border-white/90 lg:bg-white/85 lg:px-[34px] lg:py-[30px] lg:shadow-[0_18px_40px_rgba(90,120,80,.12)]'

  return (
    <div>
      {habits.length === 0 && (
        <div className={cardCls + ' text-center text-sm text-[#93a894]'}>还没有一起打卡，点下面新建一个吧</div>
      )}
      {habits.map((h) => {
        const myDone = has(h.id, myId, today)
        const partnerDone = has(h.id, partnerId, today)
        const myTime = checkins.find((c) => c.couple_habit_id === h.id && c.user_id === myId && c.checkin_date === today)?.created_at
        const partnerTime = checkins.find((c) => c.couple_habit_id === h.id && c.user_id === partnerId && c.checkin_date === today)?.created_at
        const fmtTime = (t?: string) => t ? new Intl.DateTimeFormat('zh-CN', { timeZone: 'Asia/Shanghai', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(t)) : ''
        return (
          <div key={h.id} className={cardCls}>
            <div className="flex items-center gap-2.5">
              <span className="text-[22px]">{h.icon}</span>
              <div className="min-w-0 flex-1">
                <div className="text-[15px] font-extrabold text-[#1d3320]">{h.name}</div>
                <div className="text-xs text-[#7a9a7d]">连续一起打卡 {streak(h.id)} 天 · 本周 {weekBoth(h.id)}/5</div>
              </div>
              <span className="flex-none rounded-full bg-[#fff3d6] px-2.5 py-0.5 text-[11px] font-bold text-[#9a6b12]">🔥 {streak(h.id)}天</span>
              <button type="button" aria-label="删除" onClick={() => void remove(h)} className="flex-none cursor-pointer border-none bg-transparent text-sm text-[#c4d4c4]">✕</button>
            </div>
            <div className="mt-3 flex items-center gap-2.5 rounded-xl bg-[#f7fbf4] px-3 py-2.5">
              {myAvatar ? <img src={myAvatar} alt={myName} className="h-[38px] w-[38px] flex-none rounded-full object-cover" /> : <div className="grid h-[38px] w-[38px] flex-none place-items-center rounded-full bg-[#2e5e34] text-[15px] font-extrabold text-white">{myName.charAt(0).toUpperCase()}</div>}
              <div className="min-w-0 flex-1 text-[13px] text-[#1d3320]"><b>你</b>
                <div className={myDone ? 'text-xs text-[#3d6b42]' : 'text-xs text-[#7a9a7d]'}>{myDone ? `✓ 今天 ${fmtTime(myTime)} 已打卡` : '今天还没打卡'}</div>
              </div>
              {!myDone && <button type="button" onClick={() => void checkin(h.id)} className="flex-none cursor-pointer rounded-full border-none bg-gradient-to-br from-[#2e5e34] to-[#5a9367] px-4 py-2 text-[13px] font-bold text-white">打卡</button>}
            </div>
            <div className="mt-2 flex items-center gap-2.5 rounded-xl bg-[#f7fbf4] px-3 py-2.5">
              {partnerAvatar ? <img src={partnerAvatar} alt={partnerName} className="h-[38px] w-[38px] flex-none rounded-full object-cover" /> : <div className="grid h-[38px] w-[38px] flex-none place-items-center rounded-full bg-[#e8a13c] text-[15px] font-extrabold text-white">{partnerName.charAt(0).toUpperCase()}</div>}
              <div className="min-w-0 flex-1 text-[13px] text-[#1d3320]"><b>对方</b>
                <div className={partnerDone ? 'text-xs text-[#3d6b42]' : 'text-xs text-[#7a9a7d]'}>{partnerDone ? `✓ 今天 ${fmtTime(partnerTime)} 已打卡` : '今天还没打卡'}</div>
              </div>
              {partnerDone && <button type="button" onClick={() => void praise(h)} className="flex-none cursor-pointer rounded-full border-none bg-[#fde8e8] px-4 py-2 text-[13px] font-bold text-[#b31e1e]">{praised === h.id ? '已夸 ♥' : '♥ 夸夸'}</button>}
            </div>
            <div className="mt-3 flex items-center gap-1">
              <span className="mr-0.5 text-[11px] text-[#9ab59d]">本周</span>
              {weekDays.map((d, i) => {
                const a = has(h.id, myId, d), b = has(h.id, partnerId, d)
                const future = d > today
                return (
                  <span key={d} className={`flex-1 text-center text-[11px] ${future ? 'text-[#c4d4c4]' : a && b ? 'font-extrabold text-[#2e5e34]' : a || b ? 'font-extrabold text-[#b37a1e]' : 'text-[#9ab59d]'}`}>
                    {'一二三四五六日'[i]}<br />{future ? '··' : `${a ? '✓' : '·'}${b ? '✓' : '·'}`}
                  </span>
                )
              })}
            </div>
          </div>
        )
      })}
      <button type="button" onClick={() => setShowCreate(true)} className="mt-3 w-full cursor-pointer border-none bg-transparent text-center text-[13px] text-[#5a7a5e]">+ 新建一起打卡</button>

      {showCreate && (
        <div className="fixed inset-0 z-[70] flex items-end justify-center bg-[rgba(29,51,32,0.35)] sm:items-center" onClick={() => setShowCreate(false)}>
          <div className="flex max-h-[92dvh] w-full max-w-[420px] flex-col overflow-y-auto rounded-t-[22px] bg-[#f7fbf4] px-[18px] pt-2.5 sm:rounded-[22px]" onClick={(e) => e.stopPropagation()}>
            <div className="mx-auto mb-3 mt-0.5 h-1 w-10 rounded-full bg-[#cfe3c8]" />
            <div className="flex items-center justify-between">
              <div className="text-[17px] font-extrabold text-[#1d3320]">新建一起打卡</div>
              <button type="button" onClick={() => setShowCreate(false)} className="grid h-[30px] w-[30px] cursor-pointer place-items-center rounded-full border-none bg-[#eef6ea] text-sm text-[#5a7a5e]">✕</button>
            </div>
            {myHabits.length > 0 && (
              <>
                <div className="mb-1.5 mt-3.5 text-[13px] font-bold text-[#3d6b42]">从我的习惯里选 <span className="text-[11px] font-normal text-[#9ab59d]">同名自动联动打卡</span></div>
                <div className="flex gap-1.5 overflow-x-auto pb-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                  {myHabits.map((mh) => (
                    <button key={mh.id} type="button" onClick={() => { setName(mh.name); setIcon(mh.icon) }}
                      className={`flex-none whitespace-nowrap rounded-full border px-3.5 py-1.5 text-[13px] ${name === mh.name ? 'border-[#2e5e34] bg-[#2e5e34] font-bold text-white' : 'border-[#78aa78]/45 bg-white text-[#3d6b42]'}`}>
                      {mh.icon} {mh.name}
                    </button>
                  ))}
                </div>
              </>
            )}
            <div className="mt-3.5 flex items-stretch gap-2.5">
              <div className="grid w-[54px] flex-none place-items-center rounded-[14px] border-2 border-[#2e5e34] bg-[#e3f0dd] text-[26px]">{icon}</div>
              <input value={name} onChange={(e) => setName(e.target.value)} placeholder="如：一起运动" className="min-w-0 flex-1 rounded-xl border border-[#78aa78]/45 bg-white px-3 py-[11px] text-[15px] outline-none focus:border-[#2e5e34]" />
            </div>
            <div className="mb-1.5 mt-3.5 text-[13px] font-bold text-[#3d6b42]">图标</div>
            <div className="grid grid-cols-8 gap-1.5">
              {ICONS.map((ic) => (
                <button key={ic} type="button" onClick={() => setIcon(ic)} className={`grid aspect-square w-full cursor-pointer place-items-center rounded-xl border-2 p-0 text-xl ${icon === ic ? 'border-[#2e5e34] bg-[#e3f0dd]' : 'border-transparent bg-[#eef6ea]'}`}>{ic}</button>
              ))}
            </div>
            <div className="sticky bottom-0 -mx-[18px] mt-4 border-t border-[#78aa78]/25 bg-[#f7fbf4] px-[18px] pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-3">
              <button type="button" disabled={!name.trim()} onClick={() => void create()} className="w-full cursor-pointer rounded-full border-none bg-gradient-to-br from-[#2e5e34] to-[#5a9367] py-3 text-[15px] font-bold text-white disabled:opacity-50">创建</button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
