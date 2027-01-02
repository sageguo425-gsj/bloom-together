'use client'

import { useCallback, useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase/client'

interface CoupleGoal {
  id: string
  couple_key: string
  title: string
  description: string | null
  start_date: string | null
  end_date: string | null
  progress: number
  done: boolean
  created_by: string | null
  created_at: string
}

function todayStr() {
  const d = new Date()
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

function daysUntil(dateStr: string) {
  const today = new Date(todayStr() + 'T00:00:00')
  const target = new Date(dateStr + 'T00:00:00')
  return Math.round((target.getTime() - today.getTime()) / 86400000)
}

function fmtDate(dateStr: string | null) {
  if (!dateStr) return ''
  const [, m, d] = dateStr.split('-')
  return `${Number(m)}月${Number(d)}日`
}

const inputCls =
  'w-full rounded-xl border border-[#78aa78]/45 bg-white px-3 py-2.5 text-[15px] text-[#1d3320] outline-none focus:border-[#2e5e34]'
const labelCls = 'mb-1.5 mt-4 block text-[13px] font-bold text-[#3d6b42]'

export function SharedGoals({ coupleKey }: { coupleKey: string }) {
  const [goals, setGoals] = useState<CoupleGoal[]>([])
  const [loading, setLoading] = useState(true)
  const [showCreate, setShowCreate] = useState(false)
  const [saving, setSaving] = useState(false)
  const [form, setForm] = useState({
    title: '',
    description: '',
    startDate: todayStr(),
    endDate: '',
  })

  const loadGoals = useCallback(async () => {
    const supabase = createClient()
    const { data, error } = await supabase
      .from('couple_goals')
      .select('*')
      .eq('couple_key', coupleKey)
      .order('created_at', { ascending: false })
    if (error) {
      alert(`共同目标读取失败：${error.message}`)
    } else {
      const sorted = [...((data || []) as CoupleGoal[])].sort((a, b) => {
        if (a.done !== b.done) return a.done ? 1 : -1
        if (a.end_date && b.end_date) return a.end_date.localeCompare(b.end_date)
        if (a.end_date) return -1
        if (b.end_date) return 1
        return b.created_at.localeCompare(a.created_at)
      })
      setGoals(sorted)
    }
    setLoading(false)
  }, [coupleKey])

  useEffect(() => {
    loadGoals()
  }, [loadGoals])

  const handleCreate = async () => {
    const title = form.title.trim()
    if (!title) {
      alert('请填写目标名称')
      return
    }
    if (form.startDate && form.endDate && form.endDate < form.startDate) {
      alert('截止日期不能早于开始日期')
      return
    }
    setSaving(true)
    try {
      const supabase = createClient()
      const {
        data: { user },
      } = await supabase.auth.getUser()
      const { error } = await supabase.from('couple_goals').insert({
        couple_key: coupleKey,
        title,
        description: form.description.trim() || null,
        start_date: form.startDate || null,
        end_date: form.endDate || null,
        progress: 0,
        done: false,
        created_by: user?.id || null,
      })
      if (error) {
        alert(`新建共同目标失败：${error.message}`)
        return
      }
      setShowCreate(false)
      setForm({ title: '', description: '', startDate: todayStr(), endDate: '' })
      await loadGoals()
    } finally {
      setSaving(false)
    }
  }

  const updateGoal = async (goal: CoupleGoal, patch: Partial<CoupleGoal>) => {
    const prev = goals
    setGoals((gs) =>
      gs
        .map((g) => (g.id === goal.id ? { ...g, ...patch } : g))
        .sort((a, b) => (a.done === b.done ? 0 : a.done ? 1 : -1))
    )
    const supabase = createClient()
    const { error } = await supabase.from('couple_goals').update(patch).eq('id', goal.id)
    if (error) {
      setGoals(prev)
      alert(`更新失败：${error.message}`)
    }
  }

  const setProgress = (goal: CoupleGoal, value: number) => {
    const progress = Math.max(0, Math.min(100, Math.round(value)))
    updateGoal(goal, { progress, done: progress >= 100 })
  }

  const toggleDone = (goal: CoupleGoal) => {
    if (goal.done) {
      updateGoal(goal, { done: false, progress: goal.progress >= 100 ? 90 : goal.progress })
    } else {
      updateGoal(goal, { done: true, progress: 100 })
    }
  }

  const handleDelete = async (goal: CoupleGoal) => {
    if (!window.confirm(`删除共同目标「${goal.title}」？`)) return
    const prev = goals
    setGoals((gs) => gs.filter((g) => g.id !== goal.id))
    const supabase = createClient()
    const { error } = await supabase.from('couple_goals').delete().eq('id', goal.id)
    if (error) {
      setGoals(prev)
      alert(`删除失败：${error.message}`)
    }
  }

  return (
    <div>
      <div className="flex items-center justify-end">
        <button
          onClick={() => setShowCreate(true)}
          aria-label="新建共同目标"
          className="grid h-8 w-8 place-items-center rounded-full bg-gradient-to-br from-[#2e5e34] to-[#5a9367] text-lg font-bold leading-none text-white shadow-[3px_4px_10px_rgba(46,94,52,0.3)]"
        >
          +
        </button>
      </div>

      {loading ? (
        <div className="mt-3 rounded-2xl border border-[#78aa78]/30 bg-white/95 p-6 text-center text-sm text-[#7a9a7d] shadow-[6px_8px_16px_rgba(46,94,52,0.14)]">
          加载中…
        </div>
      ) : goals.length === 0 ? (
        <div className="mt-3 rounded-2xl border border-[#78aa78]/30 bg-white/95 p-8 text-center text-[15px] text-[#7a9a7d] shadow-[6px_8px_16px_rgba(46,94,52,0.14)]">
          还没有共同目标，点 + 新建一个吧
        </div>
      ) : (
        <div className="mt-3 space-y-3">
          {goals.map((goal) => {
            const remain = goal.end_date ? daysUntil(goal.end_date) : null
            const overdue = remain !== null && remain < 0 && !goal.done
            return (
              <div
                key={goal.id}
                className={`rounded-2xl border border-[#78aa78]/30 bg-white/95 p-4 shadow-[6px_8px_16px_rgba(46,94,52,0.14)] ${
                  goal.done ? 'opacity-55' : ''
                }`}
              >
                <div className="flex items-start gap-3">
                  <button
                    onClick={() => toggleDone(goal)}
                    aria-label={goal.done ? '取消完成' : '标记完成'}
                    className={`mt-0.5 grid h-6 w-6 flex-none place-items-center rounded-full border-2 text-[13px] font-bold ${
                      goal.done
                        ? 'border-[#2e5e34] bg-[#2e5e34] text-white'
                        : 'border-[#5a9367] bg-white text-transparent'
                    }`}
                  >
                    ✓
                  </button>
                  <div className="min-w-0 flex-1">
                    <div
                      className={`text-[15px] font-extrabold text-[#1d3320] ${
                        goal.done ? 'line-through' : ''
                      }`}
                    >
                      {goal.title}
                    </div>
                    {goal.description && (
                      <div className="mt-0.5 text-[13px] leading-relaxed text-[#5a7a5e]">
                        {goal.description}
                      </div>
                    )}
                    {(goal.start_date || goal.end_date) && (
                      <div className="mt-1 text-xs text-[#7a9a7d]">
                        {goal.start_date && fmtDate(goal.start_date)}
                        {goal.start_date && goal.end_date && ' → '}
                        {goal.end_date && fmtDate(goal.end_date)}
                      </div>
                    )}
                  </div>
                  {remain !== null && !goal.done && (
                    <span
                      className={`flex-none rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                        overdue
                          ? 'bg-[#fde8e8] text-[#b31e1e]'
                          : remain <= 7
                            ? 'bg-[#fff3d6] text-[#9a6b12]'
                            : 'bg-[#eef6ea] text-[#3d6b42]'
                      }`}
                    >
                      {overdue ? `已过期 ${-remain} 天` : remain === 0 ? '今天截止' : `还剩 ${remain} 天`}
                    </span>
                  )}
                  {goal.done && (
                    <span className="flex-none rounded-full bg-[#eef6ea] px-2.5 py-0.5 text-[11px] font-bold text-[#3d6b42]">
                      已完成 🎉
                    </span>
                  )}
                  <button
                    onClick={() => handleDelete(goal)}
                    aria-label="删除目标"
                    className="flex-none px-1 text-base leading-none text-[#b9cdb4]"
                  >
                    ✕
                  </button>
                </div>

                <div className="mt-3 flex items-center gap-2 pl-9">
                  <div className="h-[5px] flex-1 overflow-hidden rounded-full bg-[#e3f0dd]">
                    <div
                      className="h-full rounded-full bg-[#2e5e34] transition-all"
                      style={{ width: `${goal.progress}%` }}
                    />
                  </div>
                  <span className="w-10 flex-none text-right text-xs font-bold text-[#3d6b42]">
                    {goal.progress}%
                  </span>
                </div>
                {!goal.done && (
                  <div className="mt-2 flex items-center gap-2 pl-9">
                    <button
                      onClick={() => setProgress(goal, goal.progress - 10)}
                      className="flex-none rounded-full border border-[#78aa78]/45 bg-white px-3 py-1 text-xs font-bold text-[#3d6b42]"
                    >
                      −10%
                    </button>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      step={5}
                      value={goal.progress}
                      onChange={(e) => {
                        const v = Number(e.target.value)
                        setGoals((gs) =>
                          gs.map((g) => (g.id === goal.id ? { ...g, progress: v } : g))
                        )
                      }}
                      onPointerUp={(e) =>
                        setProgress(goal, Number((e.target as HTMLInputElement).value))
                      }
                      className="min-w-0 flex-1 accent-[#2e5e34]"
                      aria-label="调整进度"
                    />
                    <button
                      onClick={() => setProgress(goal, goal.progress + 10)}
                      className="flex-none rounded-full border border-[#78aa78]/45 bg-white px-3 py-1 text-xs font-bold text-[#3d6b42]"
                    >
                      +10%
                    </button>
                  </div>
                )}
              </div>
            )
          })}
        </div>
      )}

      {showCreate && (
        <div
          className="fixed inset-0 z-[70] flex items-end justify-center bg-[rgba(29,51,32,0.35)] sm:items-center"
          onClick={() => setShowCreate(false)}
        >
          <div
            className="max-h-[88vh] w-full max-w-md overflow-y-auto rounded-t-[22px] bg-[#f7fbf4] px-[18px] pt-3 sm:rounded-[22px]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-[#cfe3c8]" />
            <div className="flex items-center justify-between">
              <div className="text-[17px] font-extrabold text-[#1d3320]">新建共同目标</div>
              <button
                onClick={() => setShowCreate(false)}
                aria-label="关闭"
                className="grid h-[30px] w-[30px] place-items-center rounded-full bg-[#eef6ea] text-sm text-[#5a7a5e]"
              >
                ✕
              </button>
            </div>

            <label className={labelCls}>目标名称 *</label>
            <input
              className={inputCls}
              placeholder="如：攒钱去新疆玩"
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
              autoFocus
            />
            <label className={labelCls}>描述（可选）</label>
            <textarea
              className={`${inputCls} resize-none`}
              rows={2}
              placeholder="简单写写这个目标"
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
            />
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className={labelCls}>开始日期</label>
                <input
                  type="date"
                  className={inputCls}
                  value={form.startDate}
                  onChange={(e) => setForm({ ...form, startDate: e.target.value })}
                />
              </div>
              <div>
                <label className={labelCls}>截止日期</label>
                <input
                  type="date"
                  className={inputCls}
                  value={form.endDate}
                  onChange={(e) => setForm({ ...form, endDate: e.target.value })}
                />
              </div>
            </div>

            <div className="sticky bottom-0 -mx-[18px] mt-5 border-t border-[#78aa78]/25 bg-[#f7fbf4] px-[18px] pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-3">
              <button
                onClick={handleCreate}
                disabled={saving}
                className="w-full rounded-full bg-gradient-to-br from-[#2e5e34] to-[#5a9367] py-3 text-[15px] font-bold text-white disabled:opacity-60"
              >
                {saving ? '保存中…' : '创建目标'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
