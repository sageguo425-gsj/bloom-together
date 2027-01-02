'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { Sparkles } from 'lucide-react'
import {
  CouplePet,
  PET_ACTIONS,
  PetActionType,
  PetInteraction,
  countTodayActions,
  fetchTodayInteractions,
  getDecayedStats,
  getPetGrowthProgress,
  getPetMoodText,
  performPetAction,
} from '@/lib/services/petService'
import { createClient } from '@/lib/supabase/client'
import { AnimatedGermanShepherd } from './AnimatedGermanShepherd'

interface PartnerPetProps {
  initialPet: CouplePet | null
  /** 旧 EXP 喂食已取消，保留 prop 兼容页面传参，不再显示 */
  initialAvailableExp?: number
  coupleKey: string
  currentUserId: string
  partnerId: string
}

export function PartnerPet({
  initialPet,
  coupleKey,
  currentUserId,
  partnerId,
}: PartnerPetProps) {
  const [pet, setPet] = useState(initialPet)
  const [interactions, setInteractions] = useState<PetInteraction[]>([])
  const [message, setMessage] = useState('')
  const [actingType, setActingType] = useState<PetActionType | null>(null)
  const [isPetting, setIsPetting] = useState(false)
  const [celebration, setCelebration] = useState<string | null>(null)
  const [now, setNow] = useState(() => new Date())

  // 每分钟刷新衰减显示
  useEffect(() => {
    const t = window.setInterval(() => setNow(new Date()), 60_000)
    return () => window.clearInterval(t)
  }, [])

  const growthInfo = getPetGrowthProgress(pet?.growth ?? 0)
  const stats = useMemo(
    () =>
      pet
        ? getDecayedStats(pet, now)
        : { hunger: 70, happiness: 70, cleanliness: 80 },
    [pet, now]
  )
  const myCounts = useMemo(
    () => countTodayActions(interactions, currentUserId),
    [interactions, currentUserId]
  )
  const partnerCounts = useMemo(
    () => countTodayActions(interactions, partnerId),
    [interactions, partnerId]
  )

  const loadInteractions = useCallback(async () => {
    setInteractions(await fetchTodayInteractions(coupleKey))
  }, [coupleKey])

  useEffect(() => {
    loadInteractions()
  }, [loadInteractions])

  useEffect(() => {
    const supabase = createClient()
    const channel = supabase
      .channel(`couple-pet:${coupleKey}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'couple_pets',
          filter: `couple_key=eq.${coupleKey}`,
        },
        (payload) => {
          if (payload.eventType === 'INSERT' || payload.eventType === 'UPDATE') {
            setPet(payload.new as CouplePet)
          }
        }
      )
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'pet_interactions',
          filter: `couple_key=eq.${coupleKey}`,
        },
        (payload) => {
          const row = payload.new as PetInteraction
          setInteractions((current) =>
            current.some((item) => item.id === row.id) ? current : [...current, row]
          )
        }
      )
      .subscribe()

    return () => {
      supabase.removeChannel(channel)
    }
  }, [coupleKey])

  const ensurePet = async () => {
    if (pet?.id) return pet

    const supabase = createClient()

    const { data: existingPet, error: selectError } = await supabase
      .from('couple_pets')
      .select('*')
      .eq('couple_key', coupleKey)
      .maybeSingle()

    if (existingPet?.id) {
      setPet(existingPet)
      return existingPet as CouplePet
    }

    if (selectError && selectError.code !== 'PGRST116') {
      setMessage(`小狗资料读取失败：${selectError.message}`)
      return null
    }

    const [user1Id, user2Id] = [currentUserId, partnerId].sort()
    const { data: createdPet, error: insertError } = await supabase
      .from('couple_pets')
      .insert({
        couple_key: coupleKey,
        user1_id: user1Id,
        user2_id: user2Id,
        name: '阿凛',
        species: 'german_shepherd',
        hunger: 70,
        happiness: 70,
        cleanliness: 80,
      })
      .select('*')
      .single()

    if (createdPet?.id) {
      setPet(createdPet)
      return createdPet as CouplePet
    }

    if (insertError?.code === '23505') {
      const { data: reloadedPet, error: reloadError } = await supabase
        .from('couple_pets')
        .select('*')
        .eq('couple_key', coupleKey)
        .maybeSingle()

      if (reloadedPet?.id) {
        setPet(reloadedPet)
        return reloadedPet as CouplePet
      }

      setMessage(`小狗资料读取失败：${reloadError?.message || insertError.message}`)
      return null
    }

    setMessage(`小狗资料创建失败：${insertError?.message || '请稍后再试'}`)
    return null
  }

  const handleAction = async (action: PetActionType) => {
    if (actingType) return
    const config = PET_ACTIONS.find((item) => item.type === action)
    if (!config) return

    if (myCounts[action] >= config.dailyLimit) {
      setMessage(`今天${config.name}次数用完啦，明天再来`)
      return
    }

    setActingType(action)
    setMessage('')
    if (action === 'pet') {
      setIsPetting(true)
      window.setTimeout(() => setIsPetting(false), 1400)
    }

    try {
      const activePet = await ensurePet()
      if (!activePet?.id) return

      const result = await performPetAction({
        pet: activePet,
        coupleKey,
        userId: currentUserId,
        action,
      })

      if (!result.success || !result.pet) {
        setMessage(result.message)
        // 限次判断可能与本地记录不一致，刷新一次
        loadInteractions()
        return
      }

      setPet(result.pet)
      if (result.interaction) {
        const row = result.interaction
        setInteractions((current) =>
          current.some((item) => item.id === row.id) ? current : [...current, row]
        )
      }
      setMessage(`${pet?.name || '阿凛'}${result.message}`)

      if (result.leveledUp) {
        setCelebration(
          `🎉 ${pet?.name || '阿凛'}长大啦！进入「${result.newStageLabel}」阶段`
        )
        window.setTimeout(() => setCelebration(null), 4000)
      }
    } finally {
      setActingType(null)
    }
  }

  // 只列今天真正做过的动作；一个都没做就明说，避免占位符被误读成已完成
  const todayLine = (counts: Record<PetActionType, number>, emptyText: string) => {
    const done = PET_ACTIONS.filter((action) => counts[action.type] > 0).map(
      (action) => `${action.name}✓`
    )
    return done.length > 0 ? done.join(' ') : emptyText
  }

  return (
    <div className="relative h-full rounded-[20px] border border-[rgba(120,170,120,.3)] bg-white/95 shadow-[6px_8px_16px_rgba(46,94,52,.14)] p-4 sm:p-5 lg:rounded-[28px] lg:border-white/90 lg:bg-white/85 lg:px-[34px] lg:py-[30px] lg:shadow-[0_18px_40px_rgba(90,120,80,.12)] flex flex-col overflow-hidden">
      <div className="flex items-center justify-between mb-1">
        <div className="border-l-4 border-[#2e5e34] pl-2 text-[15px] font-extrabold text-[#2e5e34] lg:border-none lg:pl-0 lg:text-xs lg:font-bold lg:tracking-[0.22em] lg:text-[#8aa583]">
          <span className="lg:hidden">我们的宠物 · </span><span className="hidden lg:inline">OUR PET · </span>{pet?.name || '阿凛'}
        </div>
        <div className="rounded-full bg-[#eef6ea] px-3 py-1 text-xs font-bold text-[#2e5e34]">
          {growthInfo.stage.label}
        </div>
      </div>
      <div className="mb-2 pl-3 text-xs font-semibold text-[#7a9a7d]">
        {getPetMoodText(stats)}
      </div>

      <div className="flex-1 flex min-h-[250px] items-end justify-center">
        <AnimatedGermanShepherd
          stageIndex={growthInfo.stage.index}
          progress={growthInfo.progress}
          hunger={stats.hunger}
          happiness={stats.happiness}
          isFeeding={actingType !== null && actingType !== 'pet'}
          isPetting={isPetting}
          satietyMode="hidden"
          onFeedClick={() => handleAction('feed')}
          onPetClick={() => handleAction('pet')}
        />
      </div>

      {/* 状态条：衰减后实时值 */}
      <div className="mt-3 space-y-2">
        <StatusBar label="🍚 饱腹" value={stats.hunger} />
        <StatusBar label="🎾 快乐" value={stats.happiness} />
        <StatusBar label="🛁 清洁" value={stats.cleanliness} />
        <StatusBar
          label={`成长 · ${growthInfo.stage.label}`}
          value={growthInfo.progress}
          detail={
            growthInfo.stage.next
              ? `${growthInfo.current}/${growthInfo.needed}`
              : `已成年 · ${pet?.growth ?? 0}`
          }
          forceColor="bg-[#2e5e34]"
        />
      </div>

      {/* 两人今日照顾状态 */}
      <div className="mt-3 rounded-2xl bg-[#f2f8ee] px-3 py-2 text-xs font-semibold text-[#3d6b42] space-y-0.5">
        <div>你今天：{todayLine(myCounts, '还没陪它')}</div>
        <div>对方今天：{todayLine(partnerCounts, '还没来陪它')}</div>
      </div>

      {/* 四种互动 */}
      <div className="mt-3 grid grid-cols-4 gap-2">
        {PET_ACTIONS.map((action) => {
          const remaining = Math.max(action.dailyLimit - myCounts[action.type], 0)
          const exhausted = remaining === 0
          const isActing = actingType === action.type

          return (
            <button
              key={action.type}
              type="button"
              onClick={() => handleAction(action.type)}
              disabled={actingType !== null || exhausted}
              title={`${action.name} · 成长 +${action.growthGain}`}
              className={`rounded-2xl border border-[rgba(120,170,120,.35)] bg-[#f7fbf4] px-1 py-2.5 text-center shadow-[4px_5px_10px_rgba(46,94,52,.10)] transition-all hover:bg-[#eef6ea] ${
                exhausted ? 'opacity-45 grayscale' : 'opacity-100'
              } ${actingType !== null ? 'cursor-wait' : ''}`}
            >
              <span className="block text-2xl mb-0.5">{action.icon}</span>
              <span className="block text-sm font-bold text-[#1d3320]">{action.name}</span>
              <span className="block text-[11px] text-[#7a9a7d]">
                {isActing ? '进行中…' : exhausted ? '今日已满' : `还剩 ${remaining} 次`}
              </span>
              <span className="mt-0.5 inline-flex items-center justify-center gap-0.5 text-[11px] font-semibold text-[#3d6b42]">
                <Sparkles className="w-3 h-3" />
                成长 +{action.growthGain}
              </span>
            </button>
          )
        })}
      </div>

      <div className="mt-2 min-h-5 text-xs font-semibold text-[#3d6b42]">
        {message && <span>{message}</span>}
      </div>

      {/* 升级庆祝 */}
      {celebration && (
        <div className="pointer-events-none absolute inset-0 z-40 flex items-center justify-center bg-white/40">
          {['🎉', '✨', '🎊', '⭐', '🎉', '✨'].map((emoji, i) => (
            <span
              key={i}
              className="absolute animate-[pet-celebrate_1.6s_ease-out_infinite] text-3xl"
              style={{
                left: `${12 + i * 15}%`,
                top: `${18 + (i % 3) * 14}%`,
                animationDelay: `${i * 0.18}s`,
              }}
            >
              {emoji}
            </span>
          ))}
          <div className="rounded-full bg-[#2e5e34] px-5 py-2.5 text-sm font-extrabold text-white shadow-lg">
            {celebration}
          </div>
        </div>
      )}

      <style jsx global>{`
        @keyframes pet-celebrate {
          0% {
            transform: translateY(10px) scale(0.7) rotate(-8deg);
            opacity: 0;
          }
          35% {
            opacity: 1;
          }
          100% {
            transform: translateY(-46px) scale(1.2) rotate(10deg);
            opacity: 0;
          }
        }
      `}</style>
    </div>
  )
}

function StatusBar({
  label,
  value,
  detail,
  forceColor,
}: {
  label: string
  value: number
  detail?: string
  forceColor?: string
}) {
  const rounded = Math.round(Math.min(Math.max(value, 0), 100))
  const color =
    forceColor ??
    (rounded < 25 ? 'bg-red-400' : rounded < 50 ? 'bg-amber-400' : 'bg-[#5a9367]')

  return (
    <div>
      <div className="flex items-center justify-between text-xs font-semibold text-[#3d6b42] mb-1">
        <span>{label}</span>
        <span className={rounded < 25 && !forceColor ? 'text-red-500' : ''}>
          {detail ?? `${rounded}/100`}
        </span>
      </div>
      <div className="h-2 rounded-full bg-[#e3f0dd] overflow-hidden">
        <div
          className={`h-full rounded-full ${color} transition-all duration-500`}
          style={{ width: `${rounded}%` }}
        />
      </div>
    </div>
  )
}
