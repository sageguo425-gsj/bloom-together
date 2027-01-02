'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { HandHeart, Utensils } from 'lucide-react'
import { PET_ADULT, PET_PUPPY, PET_SLEEP, PET_TEEN, PET_WAVE } from './petImages'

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

// 3 大成长阶段，阶段内体型随进度插值放大
const STAGE_HEIGHT_RANGES: Array<[number, number]> = [
  [150, 175],
  [185, 210],
  [225, 250],
]
const STAGE_IMAGES = [PET_PUPPY, PET_TEEN, PET_ADULT]
const STAGE_LABELS = ['幼犬德牧', '少年德牧', '成年德牧']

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

  // 预加载全部形象，避免切换姿势时闪烁
  useEffect(() => {
    ;[PET_PUPPY, PET_TEEN, PET_ADULT, PET_WAVE, PET_SLEEP].forEach((src) => {
      const img = new window.Image()
      img.src = src
    })
  }, [])

  // 随机歪头：每 6-10 秒随机方向歪 ±4°，停 1.2 秒回正
  const [tiltDeg, setTiltDeg] = useState(0)
  useEffect(() => {
    let alive = true
    let timer: number
    let inner: number
    const schedule = () => {
      timer = window.setTimeout(
        () => {
          if (!alive) return
          setTiltDeg(Math.random() < 0.5 ? -4 : 4)
          inner = window.setTimeout(() => {
            if (!alive) return
            setTiltDeg(0)
            schedule()
          }, 1200)
        },
        6000 + Math.random() * 4000
      )
    }
    schedule()
    return () => {
      alive = false
      window.clearTimeout(timer)
      window.clearTimeout(inner)
    }
  }, [])

  // 点宠物打招呼：本地保持 1.6 秒（isPetting 期间也保持）
  const [waving, setWaving] = useState(false)
  const waveTimer = useRef<number | undefined>(undefined)
  useEffect(() => () => window.clearTimeout(waveTimer.current), [])
  const handlePetClick = () => {
    setWaving(true)
    window.clearTimeout(waveTimer.current)
    waveTimer.current = window.setTimeout(() => setWaving(false), 1600)
    onPetClick?.()
  }
  const showWave = waving || isPetting
  const sleeping = isSleepy && !showWave && !isFeeding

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

  const petSrc = sleeping ? PET_SLEEP : showWave ? PET_WAVE : STAGE_IMAGES[idx]
  const petAlt = sleeping ? '睡觉的德牧' : showWave ? '打招呼的德牧' : STAGE_LABELS[idx]
  // 睡觉图是横版趴姿，高度收一点避免撑满卡片
  const imgHeight = sleeping ? Math.round(petHeight * 0.72) : petHeight
  const imgAnimClass = sleeping
    ? 'pet3d-sleep-breathe'
    : showWave || isFeeding
      ? 'pet3d-bounce'
      : 'pet3d-breathe'

  return (
    <div className="group relative flex w-full max-w-[380px] flex-col items-center outline-none">
      {/* 极简场景：柔和浅绿径向渐变，中心亮、边缘略深 */}
      <div
        className="relative w-full overflow-hidden rounded-[20px] border border-[rgba(120,170,120,.25)] shadow-[6px_8px_16px_rgba(46,94,52,.10)]"
        style={{
          background:
            'radial-gradient(ellipse 90% 75% at 50% 42%, #f6fbf1 0%, #eaf4e0 55%, #dceccb 100%)',
        }}
      >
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

        {/* 宠物本体：仿照片 3D 德牧图片 + 呼吸/歪头/蹦跳动画 */}
        <div
          className="relative z-10 flex cursor-pointer flex-col items-center justify-end pt-6"
          style={{ minHeight: petHeight + 46 }}
          onClick={handlePetClick}
          onPointerDown={onPetPointerDown}
          role="button"
          aria-label="摸摸德牧"
        >
          <div
            className="pet3d-tilt"
            style={{ transform: `rotate(${sleeping || showWave || isFeeding ? 0 : tiltDeg}deg)` }}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={petSrc}
              alt={petAlt}
              draggable={false}
              className={`${imgAnimClass} select-none object-contain`}
              style={{ height: imgHeight, width: 'auto', maxWidth: '88%' }}
            />
          </div>
          {/* 脚下柔和椭圆阴影，与呼吸同步缩放 */}
          <div
            className={`mb-4 -mt-2 h-4 w-40 rounded-[50%] bg-[#2e5e34]/20 blur-[6px] ${
              sleeping ? 'pet3d-shadow-slow' : 'pet3d-shadow'
            }`}
          />
        </div>

        {/* 爱心粒子 */}
        {showWave &&
          hearts.map((h) => (
            <span
              key={h.id}
              className="pointer-events-none absolute bottom-24 z-20 animate-[pet3d-heart_1.4s_ease-out_forwards] text-rose-500"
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
            <span className="pointer-events-none absolute left-[30%] top-6 z-20 animate-[pet3d-drop_1s_ease-in_infinite] text-2xl">🦴</span>
            <span className="pointer-events-none absolute left-[52%] top-2 z-20 animate-[pet3d-drop_1.2s_ease-in_infinite] text-xl" style={{ animationDelay: '0.25s' }}>🥩</span>
            <span className="pointer-events-none absolute left-[68%] top-8 z-20 animate-[pet3d-drop_1.1s_ease-in_infinite] text-2xl" style={{ animationDelay: '0.5s' }}>✨</span>
          </>
        )}

        {/* 睡觉 Zzz */}
        {sleeping && (
          <>
            <span className="pointer-events-none absolute right-[24%] top-16 z-20 animate-[pet3d-zzz_2.4s_ease-in-out_infinite] text-lg font-bold text-[#5a9367]">Z</span>
            <span className="pointer-events-none absolute right-[19%] top-10 z-20 animate-[pet3d-zzz_2.4s_ease-in-out_infinite] text-2xl font-bold text-[#5a9367]" style={{ animationDelay: '0.8s' }}>Z</span>
            <span className="pointer-events-none absolute right-[13%] top-4 z-20 animate-[pet3d-zzz_2.4s_ease-in-out_infinite] text-3xl font-bold text-[#2e5e34]" style={{ animationDelay: '1.6s' }}>Z</span>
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
        /* ===== 3D 德牧图片动画 ===== */
        .pet3d-tilt {
          transform-origin: 50% 92%;
          transition: transform 0.45s ease;
          display: flex;
          justify-content: center;
        }
        .pet3d-breathe {
          transform-origin: 50% 100%;
          animation: pet3d-breathe 3s ease-in-out infinite;
        }
        .pet3d-sleep-breathe {
          transform-origin: 50% 100%;
          animation: pet3d-breathe 4.6s ease-in-out infinite;
        }
        .pet3d-bounce {
          transform-origin: 50% 100%;
          animation: pet3d-bounce 0.55s ease-in-out infinite;
        }
        .pet3d-shadow {
          animation: pet3d-shadow 3s ease-in-out infinite;
        }
        .pet3d-shadow-slow {
          animation: pet3d-shadow 4.6s ease-in-out infinite;
        }

        @keyframes pet3d-breathe {
          0%, 100% { transform: translateY(0) scaleY(1); }
          50% { transform: translateY(-3px) scaleY(1.018); }
        }
        @keyframes pet3d-bounce {
          0%, 100% { transform: translateY(0) scaleY(0.985); }
          45% { transform: translateY(-14px) scaleY(1.02); }
          70% { transform: translateY(-4px) scaleY(1); }
        }
        @keyframes pet3d-shadow {
          0%, 100% { transform: scaleX(1); opacity: 0.75; }
          50% { transform: scaleX(0.86); opacity: 0.5; }
        }
        @keyframes pet3d-heart {
          0% { transform: translateY(0) scale(0.7); opacity: 0; }
          25% { opacity: 1; }
          100% { transform: translateY(-90px) scale(1.15) rotate(10deg); opacity: 0; }
        }
        @keyframes pet3d-drop {
          0% { transform: translateY(-14px) rotate(-8deg); opacity: 0; }
          30% { opacity: 1; }
          100% { transform: translateY(90px) rotate(12deg); opacity: 0; }
        }
        @keyframes pet3d-zzz {
          0% { transform: translateY(6px) scale(0.8); opacity: 0; }
          40% { opacity: 1; }
          100% { transform: translateY(-16px) scale(1.1); opacity: 0; }
        }
      `}</style>
    </div>
  )
}
