'use client'

import { useEffect, useMemo, useState } from 'react'
import { HandHeart, Utensils } from 'lucide-react'
import {
  PET_STAGE1,
  PET_STAGE2,
  PET_STAGE3,
  PET_SLEEP,
  PET_TILT,
  PET_WAVE,
} from './petImages'

interface AnimatedGermanShepherdProps {
  stageIndex?: number
  /** 当前阶段内进度 0-100，体型随进度放大插值 */
  progress?: number
  hunger?: number
  happiness?: number
  isFeeding?: boolean
  isPetting?: boolean
  satietyMode?: 'always' | 'hover' | 'hidden'
  showHungryHint?: boolean
  onFeedClick?: () => void
  onPetClick?: () => void
  onPetPointerDown?: (event: React.PointerEvent<HTMLDivElement>) => void
}

// 3 大成长阶段对应 3 张形象图，阶段内体型随进度插值放大
const STAGE_IMAGES = [PET_STAGE1, PET_STAGE2, PET_STAGE3]
const STAGE_HEIGHT_RANGES: Array<[number, number]> = [
  [150, 175],
  [185, 210],
  [225, 250],
]

export function AnimatedGermanShepherd({
  stageIndex = 0,
  progress = 0,
  hunger = 70,
  happiness = 70,
  isFeeding = false,
  isPetting = false,
  satietyMode = 'always',
  showHungryHint = true,
  onFeedClick,
  onPetClick,
  onPetPointerDown,
}: AnimatedGermanShepherdProps) {
  const idx = Math.min(Math.max(stageIndex, 0), 2)
  const [minHeight, maxHeight] = STAGE_HEIGHT_RANGES[idx]
  const petHeight = Math.round(
    minHeight + (maxHeight - minHeight) * (Math.min(Math.max(progress, 0), 100) / 100)
  )
  // hunger 语义为饱腹感：越高越饱，<25 为饿
  const isHungry = hunger < 25
  const isLowMood = happiness < 25
  const satietyValue = Math.min(Math.max(Math.round(hunger), 0), 100)

  const [hour, setHour] = useState(() => new Date().getHours())
  useEffect(() => {
    const t = window.setInterval(() => setHour(new Date().getHours()), 60_000)
    return () => window.clearInterval(t)
  }, [])
  const isNight = hour >= 22 || hour < 7
  const isSleepy = isNight || isLowMood || isHungry

  // 随机小动作：每 8-15 秒歪头 1.5 秒
  const [tilting, setTilting] = useState(false)
  useEffect(() => {
    let alive = true
    let timer: number
    const schedule = () => {
      timer = window.setTimeout(
        () => {
          if (!alive) return
          setTilting(true)
          window.setTimeout(() => {
            if (!alive) return
            setTilting(false)
            schedule()
          }, 1500)
        },
        8000 + Math.random() * 7000
      )
    }
    schedule()
    return () => {
      alive = false
      window.clearTimeout(timer)
    }
  }, [])

  // 点宠物打招呼：本地保持 1.4 秒（isPetting 期间也保持）
  const [waving, setWaving] = useState(false)
  const handlePetClick = () => {
    setWaving(true)
    window.setTimeout(() => setWaving(false), 1400)
    onPetClick?.()
  }
  const showWave = waving || isPetting

  const hearts = useMemo(
    () =>
      Array.from({ length: 7 }, (_, i) => ({
        id: i,
        left: 18 + Math.random() * 64,
        delay: Math.random() * 0.5,
        size: 14 + Math.random() * 14,
      })),
    [showWave]
  )

  const currentImage = showWave
    ? PET_WAVE
    : isFeeding
      ? PET_TILT
      : isSleepy
        ? PET_SLEEP
        : tilting
          ? PET_TILT
          : STAGE_IMAGES[idx]

  return (
    <div className="group relative flex w-full max-w-[380px] flex-col items-center outline-none">
      {/* 草地小场景 */}
      <div className="relative w-full overflow-hidden rounded-[20px] border border-[rgba(120,170,120,.3)] bg-gradient-to-b from-[#eef7e6] via-[#e3f0dd] to-[#cfe6c2] shadow-[6px_8px_16px_rgba(46,94,52,.14)]">
        {/* 远山与太阳/月亮 */}
        <div className="pointer-events-none absolute -left-10 top-8 h-28 w-44 rounded-[50%] bg-[#b9dcab]/70" />
        <div className="pointer-events-none absolute -right-12 top-12 h-32 w-48 rounded-[50%] bg-[#a8d29a]/60" />
        <div className="pointer-events-none absolute right-5 top-4 text-2xl opacity-90">
          {isNight ? '🌙' : '☀️'}
        </div>
        {/* 草地 */}
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-14 rounded-t-[50%] bg-gradient-to-b from-[#9ccb8a] to-[#7fb56e]" />
        <div className="pointer-events-none absolute bottom-2 left-4 text-sm">🌿</div>
        <div className="pointer-events-none absolute bottom-3 right-6 text-sm">🌼</div>
        <div className="pointer-events-none absolute bottom-1 right-16 text-xs">🌱</div>

        {/* 悬浮操作按钮 */}
        <div className="absolute right-3 top-3 z-30 flex gap-2 opacity-0 transition-all duration-200 group-hover:opacity-100 group-focus-within:opacity-100">
          <button
            type="button"
            onClick={onFeedClick}
            onPointerDown={(event) => event.stopPropagation()}
            className="inline-flex items-center gap-1.5 rounded-full border border-[rgba(120,170,120,.4)] bg-white/95 px-3.5 py-2 text-sm font-semibold text-[#2e5e34] shadow-md transition-all hover:bg-[#eef6ea]"
          >
            <Utensils className="h-3.5 w-3.5" />
            喂食
          </button>
          <button
            type="button"
            onClick={handlePetClick}
            onPointerDown={(event) => event.stopPropagation()}
            className="inline-flex items-center gap-1.5 rounded-full border border-rose-200 bg-white/95 px-3.5 py-2 text-sm font-semibold text-rose-600 shadow-md transition-all hover:bg-rose-50"
          >
            <HandHeart className="h-3.5 w-3.5" />
            抚摸
          </button>
        </div>

        {showHungryHint && isHungry && !isFeeding && !isSleepy && (
          <div className="absolute left-4 top-4 z-20 rounded-full bg-white/90 px-3 py-1.5 text-xs font-medium text-amber-700 shadow-sm">
            有点饿啦 🍖
          </div>
        )}

        {/* 宠物本体 */}
        <div
          className="relative z-10 flex cursor-pointer flex-col items-center justify-end pt-8"
          style={{ minHeight: petHeight + 46 }}
          onClick={handlePetClick}
          onPointerDown={onPetPointerDown}
          role="button"
          aria-label="摸摸德牧"
        >
          <div
            className={isFeeding ? 'animate-bounce' : 'animate-[pet-breathe_3s_ease-in-out_infinite]'}
            style={{ height: petHeight }}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={currentImage}
              alt="背着小书包的德牧宠物"
              draggable={false}
              className="h-full w-auto select-none object-contain drop-shadow-[0_10px_14px_rgba(46,94,52,.25)] transition-all duration-500"
            />
          </div>
          {/* 脚下阴影 */}
          <div className="mb-3 -mt-1 h-3.5 w-36 animate-[pet-shadow_3s_ease-in-out_infinite] rounded-[50%] bg-[#2e5e34]/25 blur-[3px]" />
        </div>

        {/* 爱心粒子 */}
        {showWave &&
          hearts.map((h) => (
            <span
              key={h.id}
              className="pointer-events-none absolute bottom-24 z-20 animate-[pet-heart_1.4s_ease-out_forwards] text-rose-500"
              style={{
                left: `${h.left}%`,
                fontSize: h.size,
                animationDelay: `${h.delay}s`,
                opacity: 0,
              }}
            >
              ♥
            </span>
          ))}

        {/* 喂食掉落 */}
        {isFeeding && (
          <>
            <span className="pointer-events-none absolute left-[30%] top-6 z-20 animate-[pet-drop_1s_ease-in_infinite] text-2xl">🦴</span>
            <span className="pointer-events-none absolute left-[52%] top-2 z-20 animate-[pet-drop_1.2s_ease-in_infinite] text-xl" style={{ animationDelay: '0.25s' }}>🥩</span>
            <span className="pointer-events-none absolute left-[68%] top-8 z-20 animate-[pet-drop_1.1s_ease-in_infinite] text-2xl" style={{ animationDelay: '0.5s' }}>✨</span>
          </>
        )}

        {/* 睡觉 Zzz */}
        {isSleepy && !showWave && !isFeeding && (
          <>
            <span className="pointer-events-none absolute right-[24%] top-16 z-20 animate-[pet-zzz_2.4s_ease-in-out_infinite] text-lg font-bold text-[#5a9367]">Z</span>
            <span className="pointer-events-none absolute right-[19%] top-10 z-20 animate-[pet-zzz_2.4s_ease-in-out_infinite] text-2xl font-bold text-[#5a9367]" style={{ animationDelay: '0.8s' }}>Z</span>
            <span className="pointer-events-none absolute right-[13%] top-4 z-20 animate-[pet-zzz_2.4s_ease-in-out_infinite] text-3xl font-bold text-[#2e5e34]" style={{ animationDelay: '1.6s' }}>Z</span>
          </>
        )}
      </div>

      {/* 饱腹感 */}
      {satietyMode !== 'hidden' && (
      <div
        className={`relative z-20 mt-3 w-[min(78%,230px)] rounded-full border border-[rgba(120,170,120,.35)] bg-white/95 px-3.5 py-2 shadow-[6px_8px_16px_rgba(46,94,52,.12)] transition-all duration-200 ${
          satietyMode === 'hover'
            ? 'translate-y-1 opacity-0 group-hover:translate-y-0 group-hover:opacity-100 group-focus-within:translate-y-0 group-focus-within:opacity-100'
            : ''
        }`}
      >
        <div className="mb-1 flex items-center justify-between text-xs font-medium text-[#3d6b42]">
          <span>饱腹感</span>
          <span className={isHungry ? 'text-amber-700' : 'text-[#2e5e34]'}>{satietyValue}/100</span>
        </div>
        <div className="h-2 overflow-hidden rounded-full bg-[#e3f0dd]">
          <div
            className={`h-full rounded-full transition-all duration-500 ${
              isHungry ? 'bg-amber-400' : 'bg-gradient-to-r from-[#5a9367] to-[#2e5e34]'
            }`}
            style={{ width: `${satietyValue}%` }}
          />
        </div>
      </div>
      )}

      <style jsx global>{`
        @keyframes pet-breathe {
          0%,
          100% {
            transform: translateY(0);
          }
          50% {
            transform: translateY(-6px);
          }
        }
        @keyframes pet-shadow {
          0%,
          100% {
            transform: scaleX(1);
            opacity: 0.75;
          }
          50% {
            transform: scaleX(0.86);
            opacity: 0.5;
          }
        }
        @keyframes pet-heart {
          0% {
            transform: translateY(0) scale(0.7);
            opacity: 0;
          }
          25% {
            opacity: 1;
          }
          100% {
            transform: translateY(-90px) scale(1.15) rotate(10deg);
            opacity: 0;
          }
        }
        @keyframes pet-drop {
          0% {
            transform: translateY(-14px) rotate(-8deg);
            opacity: 0;
          }
          30% {
            opacity: 1;
          }
          100% {
            transform: translateY(90px) rotate(12deg);
            opacity: 0;
          }
        }
        @keyframes pet-zzz {
          0% {
            transform: translateY(6px) scale(0.8);
            opacity: 0;
          }
          40% {
            opacity: 1;
          }
          100% {
            transform: translateY(-16px) scale(1.1);
            opacity: 0;
          }
        }
      `}</style>
    </div>
  )
}
