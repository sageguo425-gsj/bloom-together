'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Check, Pencil } from 'lucide-react';
import type { Habit } from '@/lib/types/habit';
import { createClient } from '@/lib/supabase/client';

interface HabitCardProps {
  habit: Habit;
  onCheckin: (habitId: string, note?: string, checkinDate?: string, isMakeup?: boolean) => Promise<boolean>;
  onCancelCheckin: (habitId: string, checkinDate: string) => Promise<boolean>;
  onEdit: (habit: Habit) => void;
  onDelete: (habitId: string) => void;
  makeupRemaining: number;
  makeupLimit: number;
}

const weekDays = ['一', '二', '三', '四', '五', '六', '日'];
const DELETE_WIDTH = 76;

function getShanghaiDate(date = new Date()) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);
}

function addDays(dateStr: string, days: number) {
  const date = new Date(`${dateStr}T00:00:00+08:00`);
  date.setDate(date.getDate() + days);
  return getShanghaiDate(date);
}

function formatDisplayDate(dateStr: string) {
  const [, month, day] = dateStr.split('-').map(Number);
  return `${month}月${day}日`;
}

type ConfirmState =
  | { type: 'makeup'; date: string; weekLabel: string }
  | { type: 'cancel'; date: string }
  | { type: 'delete' }
  | null;

export default function HabitCard({
  habit,
  onCheckin,
  onCancelCheckin,
  onEdit,
  onDelete,
  makeupRemaining,
}: HabitCardProps) {
  const today = getShanghaiDate();
  const supabase = useMemo(() => createClient(), []);
  const [checkinDates, setCheckinDates] = useState<Set<string>>(new Set());
  const [monthCount, setMonthCount] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [confirmState, setConfirmState] = useState<ConfirmState>(null);

  // 左滑删除
  const [offsetX, setOffsetX] = useState(0);
  const [swiping, setSwiping] = useState(false);
  const touchRef = useRef<{ startX: number; startY: number; baseOffset: number; moved: boolean } | null>(null);
  const suppressClickRef = useRef(false);

  // 本周一到周日
  const weekDates = useMemo(() => {
    const dow = new Date(`${today}T12:00:00+08:00`).getUTCDay(); // 0=周日
    const monday = addDays(today, -((dow + 6) % 7));
    return Array.from({ length: 7 }, (_, i) => addDays(monday, i));
  }, [today]);

  const loadCheckins = useCallback(async () => {
    const monthStart = `${today.slice(0, 7)}-01`;
    const [year, month] = today.split('-').map(Number);
    const monthEnd = `${today.slice(0, 7)}-${String(new Date(year, month, 0).getDate()).padStart(2, '0')}`;
    const from = weekDates[0] < monthStart ? weekDates[0] : monthStart;
    const to = weekDates[6] > monthEnd ? weekDates[6] : monthEnd;
    const { data, error } = await supabase
      .from('habit_checkins')
      .select('checkin_date')
      .eq('habit_id', habit.id)
      .gte('checkin_date', from)
      .lte('checkin_date', to);
    if (error) {
      console.error('加载打卡记录失败:', error);
      return;
    }
    const dates = new Set((data ?? []).map((row) => row.checkin_date as string));
    setCheckinDates(dates);
    setMonthCount([...dates].filter((d) => d >= monthStart && d <= monthEnd).length);
  }, [habit.id, supabase, today, weekDates]);

  useEffect(() => {
    const timeoutId = window.setTimeout(() => void loadCheckins(), 0);
    return () => window.clearTimeout(timeoutId);
  }, [loadCheckins, habit.total_checkins, habit.last_checkin_date]);

  const todayDone = checkinDates.has(today);

  const toggleToday = useCallback(async () => {
    if (submitting) return;
    setSubmitting(true);
    try {
      const success = todayDone
        ? await onCancelCheckin(habit.id, today)
        : await onCheckin(habit.id, undefined, today);
      if (success) await loadCheckins();
    } finally {
      setSubmitting(false);
    }
  }, [habit.id, loadCheckins, onCancelCheckin, onCheckin, submitting, today, todayDone]);

  const handleCardClick = () => {
    if (suppressClickRef.current) {
      suppressClickRef.current = false;
      return;
    }
    if (offsetX !== 0) {
      setOffsetX(0);
      return;
    }
    void toggleToday();
  };

  const handleTouchStart = (e: React.TouchEvent) => {
    const touch = e.touches[0];
    touchRef.current = { startX: touch.clientX, startY: touch.clientY, baseOffset: offsetX, moved: false };
    setSwiping(true);
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    const state = touchRef.current;
    if (!state) return;
    const touch = e.touches[0];
    const dx = touch.clientX - state.startX;
    const dy = touch.clientY - state.startY;
    if (Math.abs(dx) > 8 && Math.abs(dx) > Math.abs(dy)) state.moved = true;
    if (state.moved) {
      setOffsetX(Math.max(-DELETE_WIDTH, Math.min(0, state.baseOffset + dx)));
    }
  };

  const handleTouchEnd = () => {
    const state = touchRef.current;
    touchRef.current = null;
    setSwiping(false);
    if (state?.moved) {
      suppressClickRef.current = true;
      setOffsetX((current) => (current < -DELETE_WIDTH / 2 ? -DELETE_WIDTH : 0));
    }
  };

  const handleDotClick = (e: React.MouseEvent, date: string, index: number) => {
    e.stopPropagation();
    if (date > today || submitting) return;
    if (date === today) {
      void toggleToday();
      return;
    }
    if (checkinDates.has(date)) {
      setConfirmState({ type: 'cancel', date });
    } else {
      if (makeupRemaining <= 0) {
        alert('本月补打卡次数已经用完啦');
        return;
      }
      setConfirmState({ type: 'makeup', date, weekLabel: weekDays[index] });
    }
  };

  const handleConfirm = async () => {
    if (!confirmState || submitting) return;
    if (confirmState.type === 'delete') {
      setConfirmState(null);
      setOffsetX(0);
      onDelete(habit.id);
      return;
    }
    setSubmitting(true);
    try {
      const success =
        confirmState.type === 'makeup'
          ? await onCheckin(habit.id, undefined, confirmState.date, true)
          : await onCancelCheckin(habit.id, confirmState.date);
      if (success) await loadCheckins();
    } finally {
      setSubmitting(false);
      setConfirmState(null);
    }
  };

  return (
    <>
      <div className="relative overflow-hidden rounded-2xl">
        {/* 左滑露出的删除按钮 */}
        <button
          type="button"
          aria-label={`删除习惯 ${habit.name}`}
          onClick={(e) => {
            e.stopPropagation();
            setConfirmState({ type: 'delete' });
          }}
          className="absolute inset-y-0 right-0 grid w-[76px] place-items-center bg-[#d9534f] text-sm font-bold text-white"
        >
          删除
        </button>

        <div
          role="button"
          tabIndex={0}
          aria-label={`${habit.name}，${todayDone ? '今日已打卡，点击取消' : '点击打卡'}`}
          onClick={handleCardClick}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              handleCardClick();
            }
          }}
          onTouchStart={handleTouchStart}
          onTouchMove={handleTouchMove}
          onTouchEnd={handleTouchEnd}
          style={{ transform: `translateX(${offsetX}px)` }}
          className={`relative cursor-pointer rounded-2xl border border-[#78aa78]/35 bg-white/80 p-3.5 shadow-[0_4px_14px_rgba(70,120,70,0.10)] backdrop-blur ${
            swiping ? '' : 'transition-transform duration-200'
          } ${submitting ? 'opacity-70' : ''}`}
        >
          <div className="flex items-center gap-3">
            <div className="text-2xl leading-none">{habit.icon}</div>
            <div className="min-w-0 flex-1">
              <div className="truncate text-[15px] font-bold text-[#1d3320]">{habit.name}</div>
              <div className="mt-0.5 text-xs text-[#7a9a7d]">
                连续 {habit.current_streak} 天 · 本月 {monthCount} 次
              </div>
            </div>
            <div
              aria-hidden
              className={`grid h-[46px] w-[46px] flex-none place-items-center rounded-full border-2 text-white ${
                todayDone
                  ? 'border-[#2e5e34] bg-gradient-to-br from-[#2e5e34] to-[#5a9367]'
                  : 'border-[#7fb069] bg-white'
              }`}
            >
              {todayDone && <Check className="h-5 w-5" />}
            </div>
          </div>

          <div className="mt-2.5 flex items-center gap-1.5">
            {weekDates.map((date, index) => {
              const done = checkinDates.has(date);
              const isToday = date === today;
              const isFuture = date > today;
              return (
                <button
                  key={date}
                  type="button"
                  disabled={isFuture}
                  aria-label={`${formatDisplayDate(date)} 周${weekDays[index]}${done ? ' 已打卡' : ''}`}
                  onClick={(e) => handleDotClick(e, date, index)}
                  className={`grid h-6 w-6 place-items-center rounded-full text-[10px] ${
                    done ? 'bg-[#5a9367] text-white' : 'bg-[#e3f0dd] text-[#7a9a7d]'
                  } ${isToday ? 'outline outline-2 outline-offset-1 outline-[#2e5e34]' : ''} ${
                    isFuture ? 'cursor-default opacity-40' : 'cursor-pointer'
                  }`}
                >
                  {weekDays[index]}
                </button>
              );
            })}
            <span className="flex-1" />
            <button
              type="button"
              aria-label={`编辑习惯 ${habit.name}`}
              title="编辑"
              onClick={(e) => {
                e.stopPropagation();
                onEdit(habit);
              }}
              className="p-1 text-[#7a9a7d]"
            >
              <Pencil className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>

      {/* 确认弹窗：补卡 / 取消打卡 / 删除 */}
      {confirmState && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 p-4 backdrop-blur-sm"
          onClick={() => setConfirmState(null)}
        >
          <div
            className="w-full max-w-md rounded-2xl border border-[#78aa78]/35 bg-white/90 p-5 shadow-[0_12px_36px_rgba(46,94,52,0.25)] backdrop-blur"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="text-[15px] font-bold text-[#1d3320]">
              {confirmState.type === 'makeup'
                ? '补打卡？'
                : confirmState.type === 'cancel'
                  ? '取消打卡？'
                  : '删除习惯？'}
            </div>
            <p className="mb-4 mt-1.5 text-sm leading-relaxed text-[#5a7a5e]">
              {confirmState.type === 'makeup' &&
                `为「${habit.name}」补打 ${formatDisplayDate(confirmState.date)}（周${confirmState.weekLabel}）的卡，本月还剩 ${makeupRemaining} 次补卡机会。`}
              {confirmState.type === 'cancel' &&
                `取消「${habit.name}」${formatDisplayDate(confirmState.date)} 的打卡？会扣回本次打卡获得的经验。`}
              {confirmState.type === 'delete' && `确定删除「${habit.name}」吗？删除后不再显示。`}
            </p>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setConfirmState(null)}
                className="flex-1 rounded-full border border-[#78aa78]/50 bg-white py-2.5 text-sm text-[#3d6b42]"
              >
                取消
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={() => void handleConfirm()}
                className={`flex-1 rounded-full py-2.5 text-sm font-bold text-white disabled:opacity-60 ${
                  confirmState.type === 'delete'
                    ? 'bg-[#d9534f]'
                    : 'bg-gradient-to-br from-[#2e5e34] to-[#5a9367]'
                }`}
              >
                {submitting
                  ? '处理中...'
                  : confirmState.type === 'makeup'
                    ? '确认补卡'
                    : confirmState.type === 'cancel'
                      ? '确认取消'
                      : '确认删除'}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
