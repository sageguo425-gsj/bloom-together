'use client'

import { useEffect, useMemo, useState } from 'react'
import { HandHeart, Utensils } from 'lucide-react'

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

  const stateClass = [
    `gsd-stage-${idx}`,
    sleeping ? 'gsd-sleeping' : '',
    showWave ? 'gsd-waving' : '',
    isFeeding ? 'gsd-feeding' : '',
    tilting && !sleeping ? 'gsd-tilting' : '',
  ].join(' ')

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

        {/* 宠物本体：纯 SVG 分部件卡通德牧，角色自身动画 */}
        <div
          className="relative z-10 flex cursor-pointer flex-col items-center justify-end pt-6"
          style={{ minHeight: petHeight + 46 }}
          onClick={handlePetClick}
          onPointerDown={onPetPointerDown}
          role="button"
          aria-label="摸摸德牧"
        >
          <svg
            viewBox="0 0 300 300"
            style={{ height: petHeight, width: 'auto' }}
            className={`gsd ${stateClass} select-none overflow-visible`}
            role="img"
            aria-label="背着小书包的卡通德牧"
          >
            {/* 尾巴（身体后，绕根部摇） */}
            <g className="gsd-tail">
              <path
                d="M208 238 Q262 232 272 196 Q278 172 262 166 Q248 162 244 182 Q238 214 202 222 Z"
                fill="#2b2320"
              />
              <path d="M262 166 Q278 172 272 196 Q268 212 256 222 Q262 192 252 172 Z" fill="#d99a55" />
            </g>

            {/* 小黑双肩包（身体左侧后） */}
            <g className="gsd-backpack">
              <rect x="52" y="168" width="46" height="64" rx="16" fill="#333a40" transform="rotate(-8 75 200)" />
              <rect x="60" y="196" width="30" height="26" rx="9" fill="#454f57" transform="rotate(-8 75 200)" />
              <path d="M66 168 Q75 152 88 166" fill="none" stroke="#333a40" strokeWidth="7" strokeLinecap="round" />
            </g>

            {/* 身体（呼吸起伏） */}
            <g className="gsd-body">
              {/* 后腿/臀部 */}
              <ellipse cx="96" cy="248" rx="42" ry="34" fill="#4a3428" />
              <ellipse cx="204" cy="248" rx="42" ry="34" fill="#4a3428" />
              <ellipse cx="82" cy="272" rx="26" ry="13" fill="#d99a55" />
              <ellipse cx="218" cy="272" rx="26" ry="13" fill="#d99a55" />
              {/* 躯干：黑背 */}
              <path
                d="M150 138 Q204 138 212 196 Q218 248 196 272 L104 272 Q82 248 88 196 Q96 138 150 138 Z"
                fill="#2b2320"
              />
              {/* 胸腹：棕色 */}
              <path
                d="M150 158 Q184 158 188 204 Q190 244 176 272 L124 272 Q110 244 112 204 Q116 158 150 158 Z"
                fill="#d99a55"
              />
              {/* 成年胸毛（stage2 显示） */}
              <path
                className="gsd-chestfluff"
                d="M124 176 L138 196 L150 180 L162 196 L176 176 L172 214 L158 200 L150 216 L142 200 L128 214 Z"
                fill="#efc084"
              />
              {/* 书包肩带 */}
              <path d="M104 168 Q130 196 128 232" fill="none" stroke="#333a40" strokeWidth="10" strokeLinecap="round" />
            </g>

            {/* 左前腿 */}
            <g className="gsd-leg-left">
              <rect x="116" y="204" width="27" height="62" rx="13" fill="#d99a55" />
              <ellipse cx="129" cy="270" rx="19" ry="11" fill="#efc084" />
              <path d="M122 264 v8 M136 264 v8" stroke="#b97c3e" strokeWidth="2.5" strokeLinecap="round" />
            </g>
            {/* 右前腿（打招呼抬爪挥手） */}
            <g className="gsd-leg-right">
              <rect x="157" y="204" width="27" height="62" rx="13" fill="#d99a55" />
              <ellipse cx="170" cy="270" rx="19" ry="11" fill="#efc084" />
              <path d="M163 264 v8 M177 264 v8" stroke="#b97c3e" strokeWidth="2.5" strokeLinecap="round" />
              <ellipse className="gsd-pawpad" cx="170" cy="268" rx="8" ry="6" fill="#8a5a44" opacity="0" />
            </g>

            {/* 头（绕脖子微歪） */}
            <g className="gsd-head">
              {/* 左耳 */}
              <g className="gsd-ear gsd-ear-left">
                <path d="M104 84 L88 22 Q86 8 100 14 Q128 26 132 62 Q120 84 104 84 Z" fill="#2b2320" />
                <path d="M104 72 L96 32 Q112 40 118 60 Q112 74 104 72 Z" fill="#c98a6b" />
              </g>
              {/* 右耳 */}
              <g className="gsd-ear gsd-ear-right">
                <path d="M196 84 L212 22 Q214 8 200 14 Q172 26 168 62 Q180 84 196 84 Z" fill="#2b2320" />
                <path d="M196 72 L204 32 Q188 40 182 60 Q188 74 196 72 Z" fill="#c98a6b" />
              </g>

              {/* 脸 */}
              <ellipse cx="150" cy="104" rx="62" ry="56" fill="#d99a55" />
              {/* 黑色头顶 */}
              <path
                d="M90 96 Q92 50 150 48 Q208 50 210 96 Q196 66 172 74 Q150 58 128 74 Q104 66 90 96 Z"
                fill="#2b2320"
              />
              {/* 脸颊浅色 */}
              <ellipse cx="106" cy="126" rx="20" ry="24" fill="#efc084" />
              <ellipse cx="194" cy="126" rx="20" ry="24" fill="#efc084" />
              {/* 眉毛小黄点（德牧标志） */}
              <ellipse cx="122" cy="86" rx="9" ry="6" fill="#efc084" transform="rotate(-14 122 86)" />
              <ellipse cx="178" cy="86" rx="9" ry="6" fill="#efc084" transform="rotate(14 178 86)" />

              {/* 眼睛（眨眼） */}
              {sleeping ? (
                <>
                  <path d="M110 104 Q122 112 134 104" fill="none" stroke="#2b2320" strokeWidth="4.5" strokeLinecap="round" />
                  <path d="M166 104 Q178 112 190 104" fill="none" stroke="#2b2320" strokeWidth="4.5" strokeLinecap="round" />
                </>
              ) : (
                <>
                  <g className="gsd-eye">
                    <ellipse cx="122" cy="102" rx="9" ry="11" fill="#2b2320" />
                    <circle cx="125" cy="98" r="3.2" fill="#fff" />
                  </g>
                  <g className="gsd-eye">
                    <ellipse cx="178" cy="102" rx="9" ry="11" fill="#2b2320" />
                    <circle cx="181" cy="98" r="3.2" fill="#fff" />
                  </g>
                </>
              )}

              {/* 口鼻 */}
              <ellipse cx="150" cy="134" rx="34" ry="27" fill="#4a3428" />
              <ellipse cx="150" cy="124" rx="15" ry="11" fill="#1d1714" />
              <ellipse cx="145" cy="120" rx="5" ry="3.4" fill="#5a4a42" />
              {/* 嘴 */}
              <path
                className="gsd-mouth"
                d="M150 135 Q150 146 136 148 M150 135 Q150 146 164 148"
                fill="none"
                stroke="#1d1714"
                strokeWidth="3.5"
                strokeLinecap="round"
              />
              <ellipse className="gsd-mouth-open" cx="150" cy="150" rx="13" ry="9" fill="#7a3b3b" opacity="0" />
              {/* 舌头（偶尔伸缩） */}
              <g className="gsd-tongue">
                <path d="M140 148 Q140 172 150 172 Q160 172 160 148 Q150 154 140 148 Z" fill="#f28ba8" />
                <path d="M150 154 v12" stroke="#dd6f92" strokeWidth="2.5" strokeLinecap="round" />
              </g>
            </g>
          </svg>
          {/* 脚下阴影 */}
          <div className="mb-4 -mt-3 h-4 w-40 animate-[pet-shadow_3s_ease-in-out_infinite] rounded-[50%] bg-[#2e5e34]/20 blur-[6px]" />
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
        {sleeping && (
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
        /* ===== SVG 德牧部件动画 ===== */
        .gsd .gsd-tail {
          transform-origin: 206px 234px;
          animation: gsd-wag 0.9s ease-in-out infinite alternate;
        }
        .gsd .gsd-body {
          transform-origin: 150px 272px;
          animation: gsd-breathe 3s ease-in-out infinite;
        }
        .gsd .gsd-head {
          transform-origin: 150px 150px;
          animation: gsd-headsway 6s ease-in-out infinite;
          transition: transform 0.4s ease;
        }
        .gsd .gsd-ear-left {
          transform-origin: 112px 80px;
          animation: gsd-ear-left 7s ease-in-out infinite;
        }
        .gsd .gsd-ear-right {
          transform-origin: 188px 80px;
          animation: gsd-ear-right 7s ease-in-out infinite;
          animation-delay: 3.4s;
        }
        .gsd .gsd-eye {
          transform-box: fill-box;
          transform-origin: center;
          animation: gsd-blink 4.2s ease-in-out infinite;
        }
        .gsd .gsd-tongue {
          transform-origin: 150px 148px;
          animation: gsd-tongue 5s ease-in-out infinite;
        }
        .gsd .gsd-leg-right {
          transform-origin: 170px 208px;
          transition: transform 0.35s ease;
        }
        .gsd .gsd-chestfluff {
          opacity: 0;
        }
        .gsd-stage-2 .gsd-chestfluff {
          opacity: 1;
        }
        /* 幼犬：头大、耳朵半垂 */
        .gsd-stage-0 .gsd-head {
          scale: 1.14;
        }
        .gsd-stage-0 .gsd-ear-left {
          animation: none;
          transform: rotate(-52deg);
        }
        .gsd-stage-0 .gsd-ear-right {
          animation: none;
          transform: rotate(52deg);
        }
        /* 随机歪头 */
        .gsd-tilting .gsd-head {
          animation: none;
          transform: rotate(8deg);
        }
        /* 打招呼：抬右爪挥手 + 头歪 + 尾巴快摇 */
        .gsd-waving .gsd-leg-right {
          animation: gsd-wave 0.45s ease-in-out infinite alternate;
        }
        .gsd-waving .gsd-pawpad {
          opacity: 1;
        }
        .gsd-waving .gsd-head {
          animation: none;
          transform: rotate(-7deg);
        }
        .gsd-waving .gsd-tail {
          animation-duration: 0.35s;
        }
        /* 喂食：张嘴 + 舌头快动 + 头点头 + 尾巴快摇 */
        .gsd-feeding .gsd-mouth-open {
          opacity: 1;
        }
        .gsd-feeding .gsd-mouth {
          opacity: 0;
        }
        .gsd-feeding .gsd-tongue {
          animation: gsd-tongue-fast 0.5s ease-in-out infinite alternate;
        }
        .gsd-feeding .gsd-head {
          animation: gsd-nod 0.6s ease-in-out infinite alternate;
        }
        .gsd-feeding .gsd-tail {
          animation-duration: 0.35s;
        }
        /* 睡觉：闭眼（已换弧线）+ 耳朵耷拉 + 头低垂 + 尾巴停摇 + 呼吸放慢 */
        .gsd-sleeping .gsd-tail {
          animation: none;
          transform: rotate(6deg);
        }
        .gsd-sleeping .gsd-ear-left {
          animation: none;
          transform: rotate(-30deg);
        }
        .gsd-sleeping .gsd-ear-right {
          animation: none;
          transform: rotate(30deg);
        }
        .gsd-sleeping .gsd-head {
          animation: none;
          transform: rotate(4deg) translateY(6px);
        }
        .gsd-sleeping .gsd-body {
          animation-duration: 4.6s;
        }
        .gsd-sleeping .gsd-tongue {
          animation: none;
          transform: scaleY(0.25);
        }

        @keyframes gsd-wag {
          from { transform: rotate(-10deg); }
          to { transform: rotate(16deg); }
        }
        @keyframes gsd-breathe {
          0%, 100% { transform: scaleY(1); }
          50% { transform: scaleY(1.022); }
        }
        @keyframes gsd-headsway {
          0%, 100% { transform: rotate(-2.5deg); }
          50% { transform: rotate(2.5deg); }
        }
        @keyframes gsd-ear-left {
          0%, 88%, 100% { transform: rotate(0deg); }
          91% { transform: rotate(-9deg); }
          94% { transform: rotate(5deg); }
          97% { transform: rotate(-4deg); }
        }
        @keyframes gsd-ear-right {
          0%, 88%, 100% { transform: rotate(0deg); }
          91% { transform: rotate(9deg); }
          94% { transform: rotate(-5deg); }
          97% { transform: rotate(4deg); }
        }
        @keyframes gsd-blink {
          0%, 92%, 100% { transform: scaleY(1); }
          95% { transform: scaleY(0.08); }
        }
        @keyframes gsd-tongue {
          0%, 55%, 100% { transform: scaleY(0.55); }
          65%, 85% { transform: scaleY(1.05); }
        }
        @keyframes gsd-tongue-fast {
          from { transform: scaleY(0.7); }
          to { transform: scaleY(1.2); }
        }
        @keyframes gsd-wave {
          from { transform: rotate(-148deg); }
          to { transform: rotate(-172deg); }
        }
        @keyframes gsd-nod {
          from { transform: rotate(-2deg) translateY(0); }
          to { transform: rotate(3deg) translateY(5px); }
        }

        /* ===== 粒子/阴影动画 ===== */
        @keyframes pet-shadow {
          0%, 100% { transform: scaleX(1); opacity: 0.75; }
          50% { transform: scaleX(0.86); opacity: 0.5; }
        }
        @keyframes pet-heart {
          0% { transform: translateY(0) scale(0.7); opacity: 0; }
          25% { opacity: 1; }
          100% { transform: translateY(-90px) scale(1.15) rotate(10deg); opacity: 0; }
        }
        @keyframes pet-drop {
          0% { transform: translateY(-14px) rotate(-8deg); opacity: 0; }
          30% { opacity: 1; }
          100% { transform: translateY(90px) rotate(12deg); opacity: 0; }
        }
        @keyframes pet-zzz {
          0% { transform: translateY(6px) scale(0.8); opacity: 0; }
          40% { opacity: 1; }
          100% { transform: translateY(-16px) scale(1.1); opacity: 0; }
        }
      `}</style>
    </div>
  )
}
