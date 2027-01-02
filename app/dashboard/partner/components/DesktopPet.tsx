'use client'

import { useEffect, useState } from 'react'
import { Sparkles } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import {
  CouplePet,
  PET_ACTIONS,
  PetActionType,
  countTodayActions,
  fetchTodayInteractions,
  getDecayedStats,
  getPetGrowthProgress,
  performPetAction,
} from '@/lib/services/petService'
import { AnimatedGermanShepherd } from './AnimatedGermanShepherd'

interface PetContext {
  pet: CouplePet
  coupleKey: string
  userId: string
  partnerId: string
  myCounts: Record<PetActionType, number>
}

interface PetPosition {
  x: number
  y: number
}

const PET_POSITION_STORAGE_KEY = 'bloom-desktop-pet-position'
const DEFAULT_POSITION: PetPosition = { x: 24, y: 24 }
const PET_WIDTH = 210
const PET_HEIGHT = 330
const EDGE_PADDING = 12

function clampPosition(position: PetPosition) {
  if (typeof window === 'undefined') return position

  return {
    x: Math.min(Math.max(position.x, EDGE_PADDING), Math.max(window.innerWidth - PET_WIDTH - EDGE_PADDING, EDGE_PADDING)),
    y: Math.min(Math.max(position.y, EDGE_PADDING), Math.max(window.innerHeight - PET_HEIGHT - EDGE_PADDING, EDGE_PADDING)),
  }
}

export function DesktopPet() {
  const [context, setContext] = useState<PetContext | null>(null)
  const [loading, setLoading] = useState(true)
  const [actingType, setActingType] = useState<PetActionType | null>(null)
  const [isPetting, setIsPetting] = useState(false)
  const [showActions, setShowActions] = useState(false)
  const [position, setPosition] = useState<PetPosition>(DEFAULT_POSITION)
  const [dragOffset, setDragOffset] = useState<PetPosition | null>(null)

  const isFeeding = actingType !== null && actingType !== 'pet'

  useEffect(() => {
    const savedPosition = window.localStorage.getItem(PET_POSITION_STORAGE_KEY)

    if (!savedPosition) return

    try {
      const parsedPosition = JSON.parse(savedPosition) as PetPosition

      if (Number.isFinite(parsedPosition.x) && Number.isFinite(parsedPosition.y)) {
        setPosition(clampPosition(parsedPosition))
      }
    } catch {
      window.localStorage.removeItem(PET_POSITION_STORAGE_KEY)
    }
  }, [])

  useEffect(() => {
    const handleResize = () => {
      setPosition((current) => {
        const nextPosition = clampPosition(current)
        window.localStorage.setItem(PET_POSITION_STORAGE_KEY, JSON.stringify(nextPosition))
        return nextPosition
      })
    }

    window.addEventListener('resize', handleResize)
    return () => window.removeEventListener('resize', handleResize)
  }, [])

  useEffect(() => {
    if (!dragOffset) return

    const handlePointerMove = (event: PointerEvent) => {
      const nextPosition = clampPosition({
        x: window.innerWidth - event.clientX - dragOffset.x,
        y: window.innerHeight - event.clientY - dragOffset.y,
      })

      setPosition(nextPosition)
    }

    const handlePointerUp = () => {
      setDragOffset(null)
      setPosition((current) => {
        const nextPosition = clampPosition(current)
        window.localStorage.setItem(PET_POSITION_STORAGE_KEY, JSON.stringify(nextPosition))
        return nextPosition
      })
    }

    window.addEventListener('pointermove', handlePointerMove)
    window.addEventListener('pointerup', handlePointerUp, { once: true })
    window.addEventListener('pointercancel', handlePointerUp, { once: true })

    return () => {
      window.removeEventListener('pointermove', handlePointerMove)
      window.removeEventListener('pointerup', handlePointerUp)
      window.removeEventListener('pointercancel', handlePointerUp)
    }
  }, [dragOffset])

  useEffect(() => {
    let isMounted = true
    const supabase = createClient()

    const loadPet = async () => {
      const { data: { user } } = await supabase.auth.getUser()

      if (!user) {
        if (isMounted) setLoading(false)
        return
      }

      const { data: currentUser } = await supabase
        .from('users')
        .select('partner_id')
        .eq('id', user.id)
        .single()

      if (!currentUser?.partner_id) {
        if (isMounted) setLoading(false)
        return
      }

      const [user1Id, user2Id] = [user.id, currentUser.partner_id].sort()
      const coupleKey = `${user1Id}:${user2Id}`

      const { data: existingPet } = await supabase
        .from('couple_pets')
        .select('*')
        .eq('couple_key', coupleKey)
        .maybeSingle()

      let pet = existingPet as CouplePet | null

      if (!pet) {
        const { data: createdPet } = await supabase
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

        pet = createdPet as CouplePet | null
      }

      if (!pet) {
        if (isMounted) setLoading(false)
        return
      }

      const interactions = await fetchTodayInteractions(coupleKey)

      if (isMounted) {
        setContext({
          pet,
          coupleKey,
          userId: user.id,
          partnerId: currentUser.partner_id,
          myCounts: countTodayActions(interactions, user.id),
        })
        setLoading(false)
      }
    }

    loadPet()

    return () => {
      isMounted = false
    }
  }, [])

  useEffect(() => {
    if (!context?.coupleKey) return

    const supabase = createClient()
    const channel = supabase
      .channel(`desktop-pet:${context.coupleKey}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'couple_pets',
          filter: `couple_key=eq.${context.coupleKey}`,
        },
        (payload) => {
          if (payload.eventType === 'INSERT' || payload.eventType === 'UPDATE') {
            setContext((current) =>
              current ? { ...current, pet: payload.new as CouplePet } : current
            )
          }
        }
      )
      .subscribe()

    return () => {
      supabase.removeChannel(channel)
    }
  }, [context?.coupleKey])

  const handleFeedShortcut = () => {
    setShowActions((visible) => !visible)
  }

  const handlePet = () => {
    setIsPetting(true)
    window.setTimeout(() => setIsPetting(false), 1400)
    handleAction('pet')
  }

  const handleDragStart = (event: React.PointerEvent<HTMLDivElement>) => {
    event.preventDefault()
    setDragOffset({
      x: window.innerWidth - event.clientX - position.x,
      y: window.innerHeight - event.clientY - position.y,
    })
  }

  const handleAction = async (action: PetActionType) => {
    if (!context || actingType) return
    const config = PET_ACTIONS.find((item) => item.type === action)
    if (!config || context.myCounts[action] >= config.dailyLimit) return

    setActingType(action)
    try {
      const result = await performPetAction({
        pet: context.pet,
        coupleKey: context.coupleKey,
        userId: context.userId,
        action,
      })
      if (!result.success || !result.pet) return
      setContext((current) =>
        current
          ? {
              ...current,
              pet: result.pet as CouplePet,
              myCounts: {
                ...current.myCounts,
                [action]: current.myCounts[action] + 1,
              },
            }
          : current
      )
      if (action !== 'pet') setShowActions(false)
    } finally {
      setActingType(null)
    }
  }

  if (loading || !context) return null

  return (
    <div
      className="group fixed z-40 hidden w-[210px] select-none sm:block"
      style={{ right: position.x, bottom: position.y }}
    >
      <div className={`relative transition-all ${dragOffset ? 'cursor-grabbing' : ''}`}>
        {showActions && (
          <div className="absolute bottom-[calc(100%-0.5rem)] right-2 z-30 mb-2 rounded-2xl border border-white/70 bg-white/90 p-2 shadow-xl backdrop-blur-md">
            <div className="grid grid-cols-4 gap-1.5">
              {PET_ACTIONS.map((action) => {
                const remaining = Math.max(
                  action.dailyLimit - context.myCounts[action.type],
                  0
                )
                const exhausted = remaining === 0
                const active = actingType === action.type

                return (
                  <button
                    key={action.type}
                    type="button"
                    onClick={() => handleAction(action.type)}
                    disabled={actingType !== null || exhausted}
                    title={`${action.name} · 今日还剩 ${remaining} 次`}
                    className={`flex h-12 w-12 flex-col items-center justify-center rounded-xl text-lg transition-all hover:bg-emerald-50 disabled:cursor-wait ${
                      exhausted ? 'opacity-45 grayscale' : 'opacity-100'
                    }`}
                  >
                    <span>{action.icon}</span>
                    {active && <Sparkles className="h-3 w-3 text-emerald-600" />}
                  </button>
                )
              })}
            </div>
          </div>
        )}

        <AnimatedGermanShepherd
          stageIndex={getPetGrowthProgress(context.pet.growth).stage.index}
          progress={getPetGrowthProgress(context.pet.growth).progress}
          hunger={getDecayedStats(context.pet).hunger}
          happiness={getDecayedStats(context.pet).happiness}
          isFeeding={isFeeding}
          isPetting={isPetting}
          satietyMode="hover"
          showHungryHint={false}
          onFeedClick={handleFeedShortcut}
          onPetClick={handlePet}
          onPetPointerDown={handleDragStart}
        />
      </div>
    </div>
  )
}
