'use client'

import { useEffect, useState } from 'react'
import { Sparkles, Utensils, WalletCards } from 'lucide-react'
import {
  CouplePet,
  PET_FOODS,
  PetFoodType,
  feedCouplePet,
  getPetGrowthProgress,
} from '@/lib/services/petService'
import { createClient } from '@/lib/supabase/client'
import { AnimatedGermanShepherd } from './AnimatedGermanShepherd'

interface PartnerPetProps {
  initialPet: CouplePet | null
  initialAvailableExp: number
  coupleKey: string
  currentUserId: string
  partnerId: string
}

export function PartnerPet({
  initialPet,
  initialAvailableExp,
  coupleKey,
  currentUserId,
  partnerId,
}: PartnerPetProps) {
  const [pet, setPet] = useState(initialPet)
  const [availableExp, setAvailableExp] = useState(initialAvailableExp)
  const [message, setMessage] = useState('')
  const [feedingType, setFeedingType] = useState<PetFoodType | null>(null)
  const [isPetting, setIsPetting] = useState(false)
  const [showFeedHint, setShowFeedHint] = useState(false)

  const growthInfo = getPetGrowthProgress(pet?.growth ?? 0)
  const stageIndex = growthInfo.stage.index
  const isFeeding = feedingType !== null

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
        hunger: 0,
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

  const handleFeed = async (foodType: PetFoodType) => {
    if (isFeeding) return

    const food = PET_FOODS.find((item) => item.type === foodType)
    if (!food) return

    if (availableExp < food.expCost) {
      setMessage('可用经验不够，先去完成一点任务吧')
      return
    }

    setFeedingType(foodType)
    setShowFeedHint(false)
    setMessage('')

    try {
      const activePet = await ensurePet()

      if (!activePet?.id) return

      const result = await feedCouplePet(activePet.id, foodType)

      if (!result.success || !result.data) {
        setMessage(result.message || '喂食失败，请稍后再试')
        return
      }

      const feedResult = result.data
      setPet(feedResult.pet)
      setAvailableExp(feedResult.available_exp)
      setMessage(`德牧成长 +${feedResult.growth_gain}，开心地摇了摇尾巴`)
    } finally {
      setFeedingType(null)
    }
  }

  const handleFeedShortcut = () => {
    setShowFeedHint(true)
    setMessage('选择下方食物喂给阿凛吧')
  }

  const handlePet = () => {
    setIsPetting(true)
    setMessage('阿凛眯起眼睛蹭了蹭你的手')
    window.setTimeout(() => setIsPetting(false), 1400)
  }

  return (
    <div className="h-full rounded-[20px] border border-[rgba(120,170,120,.3)] bg-white/95 shadow-[6px_8px_16px_rgba(46,94,52,.14)] p-4 sm:p-5 flex flex-col">
      <div className="flex items-center justify-between mb-3"><div className="border-l-4 border-[#2e5e34] pl-2 text-[15px] font-extrabold text-[#2e5e34]">我们的宠物 · {pet?.name || '阿凛'}</div>
        <div className="inline-flex items-center gap-1 rounded-full bg-[#eef6ea] px-3 py-1 text-xs font-bold text-[#2e5e34]">
          <WalletCards className="w-3.5 h-3.5" />
          可用 {availableExp} EXP
        </div>
      </div>

      <div className="flex-1 flex min-h-[250px] items-end justify-center">
        <AnimatedGermanShepherd
          stageIndex={stageIndex}
          hunger={pet?.hunger}
          happiness={pet?.happiness}
          isFeeding={isFeeding}
          isPetting={isPetting}
          onFeedClick={handleFeedShortcut}
          onPetClick={handlePet}
        />
      </div>

      <div className="mt-3 mb-4">
        <StatusBar
          label={`成长 · ${growthInfo.stage.label}`}
          value={growthInfo.progress}
          detail={growthInfo.stage.next ? `${growthInfo.current}/${growthInfo.needed}` : '满级'}
          color="bg-[#2e5e34]"
        />
      </div>

      <div className={`grid grid-cols-3 gap-2 rounded-2xl transition-all duration-300 ${
        showFeedHint ? 'bg-[#f2f8ee] p-2 ring-2 ring-[#9ccb8a]' : ''
      }`}>
        {PET_FOODS.map((food) => {
          const unavailable = availableExp < food.expCost
          const isCurrentFood = feedingType === food.type

          return (
            <button
              key={food.type}
              type="button"
              onClick={() => handleFeed(food.type)}
              disabled={isFeeding}
              aria-disabled={unavailable || isFeeding}
              title={food.description}
              className={`rounded-full border border-[rgba(120,170,120,.35)] bg-[#f7fbf4] px-2 py-2.5 text-center shadow-[4px_5px_10px_rgba(46,94,52,.10)] transition-all hover:bg-[#eef6ea] disabled:cursor-wait ${
                unavailable ? 'opacity-55' : 'opacity-100'
              }`}
            >
              <span className="block text-3xl mb-1">{food.icon}</span>
              <span className="block text-sm font-bold text-[#1d3320]">{food.name}</span>
              <span className="block text-xs text-[#7a9a7d]">{food.expCost} EXP</span>
              <span className="mt-0.5 inline-flex items-center justify-center gap-0.5 text-xs font-semibold text-[#3d6b42]">
                <Sparkles className="w-3 h-3" />
                {isCurrentFood ? '喂食中' : `成长 +${food.growthGain}`}
              </span>
            </button>
          )
        })}
      </div>

      <div className="mt-2 min-h-5 text-xs font-semibold text-[#3d6b42] flex items-center gap-1">
        {message && (
          <>
            <Utensils className="w-3.5 h-3.5" />
            <span>{message}</span>
          </>
        )}
      </div>
    </div>
  )
}

function StatusBar({
  label,
  value,
  detail,
  color,
}: {
  label: string
  value: number
  detail: string
  color: string
}) {
  return (
    <div>
      <div className="flex items-center justify-between text-xs font-semibold text-[#3d6b42] mb-1">
        <span>{label}</span>
        <span>{detail}</span>
      </div>
      <div className="h-2 rounded-full bg-[#e3f0dd] overflow-hidden">
        <div
          className={`h-full rounded-full ${color} transition-all duration-500`}
          style={{ width: `${Math.min(Math.max(value, 0), 100)}%` }}
        />
      </div>
    </div>
  )
}
