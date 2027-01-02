'use client';

import { useState } from 'react';
import type { Habit, HabitFormData, HabitFrequencyType } from '@/lib/types/habit';

interface HabitFormProps {
  habit?: Habit;
  onSubmit: (formData: HabitFormData) => void;
  onCancel: () => void;
}

const HABIT_ICONS = [
  '📖', '🏃', '🏋️', '🏊', '🧘', '🌅', '🌙', '💧',
  '✍️', '🎓', '💻', '🗣️', '🥗', '📵', '🐷', '💝',
  '🤸', '✨', '🎵', '🎨', '📓', '🪞', '🎯', '🌱',
];
const HABIT_COLORS = [
  '#10b981', // emerald
  '#3b82f6', // blue
  '#8b5cf6', // purple
  '#ec4899', // pink
  '#f59e0b', // amber
  '#ef4444', // red
  '#06b6d4', // cyan
  '#84cc16', // lime
];

const labelClass = 'block text-[13px] font-bold text-[#3d6b42] mt-3.5 mb-1.5';
const inputClass =
  'w-full box-border border border-[#78aa78]/45 rounded-xl bg-white px-3 py-[11px] text-[15px] text-[#1d3320] focus:outline-none focus:ring-2 focus:ring-[#5a9367]/50 focus:border-[#5a9367] transition';

export default function HabitForm({ habit, onSubmit, onCancel }: HabitFormProps) {
  const [name, setName] = useState(habit?.name || '');
  const [description, setDescription] = useState(habit?.description || '');
  const [icon, setIcon] = useState(habit?.icon || '🎯');
  const [color, setColor] = useState(habit?.color || '#10b981');
  const [frequencyType, setFrequencyType] = useState<HabitFrequencyType>(
    habit?.frequency.type || 'daily'
  );
  const [frequencyTimes, setFrequencyTimes] = useState(habit?.frequency.times || 1);
  const [streakGoal, setStreakGoal] = useState(habit?.goal?.streak_days || 30);
  const [totalGoal, setTotalGoal] = useState(habit?.goal?.total_count || 100);

  // 旧习惯的图标若不在新图标集里，并入首位保证能显示选中
  const iconOptions = HABIT_ICONS.includes(icon) ? HABIT_ICONS : [icon, ...HABIT_ICONS];

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();

    const formData: HabitFormData = {
      name,
      description: description || undefined,
      icon,
      color,
      frequency: {
        type: frequencyType,
        times: frequencyTimes,
      },
      goal: {
        streak_days: streakGoal,
        total_count: totalGoal,
      },
    };

    onSubmit(formData);
  };

  const frequencyChip = (type: HabitFrequencyType, text: string) => (
    <button
      type="button"
      onClick={() => setFrequencyType(type)}
      className={`rounded-full px-[15px] py-1.5 text-[13px] transition ${
        frequencyType === type
          ? 'bg-[#2e5e34] text-white border border-[#2e5e34] font-bold'
          : 'bg-white text-[#3d6b42] border border-[#78aa78]/45'
      }`}
    >
      {text}
    </button>
  );

  return (
    <div
      className="fixed inset-0 z-[70] flex items-end sm:items-center justify-center bg-[#1d3320]/35"
      onClick={onCancel}
    >
      <div
        className="flex w-full max-w-[420px] max-h-[92dvh] flex-col overflow-y-auto bg-[#f7fbf4] rounded-t-[22px] sm:rounded-[22px] px-[18px] pt-2.5 shadow-[0_-8px_30px_rgba(0,0,0,0.18)]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* 拖拽条（手机端） */}
        <div className="sm:hidden w-10 h-1 rounded-full bg-[#cfe3c8] mx-auto mb-3" />

        <div className="flex items-center justify-between">
          <h2 className="text-lg font-extrabold text-[#1d3320]">
            {habit ? '编辑习惯' : '新建习惯'}
          </h2>
          <button
            type="button"
            onClick={onCancel}
            aria-label="关闭"
            className="w-[30px] h-[30px] rounded-full bg-[#eef6ea] text-sm text-[#5a7a5e]"
          >
            ✕
          </button>
        </div>

        <form onSubmit={handleSubmit}>
          {/* 名称行：图标预览 + 名称输入 */}
          <div className="flex gap-2.5 mt-3.5 items-stretch">
            <div className="w-[54px] flex-none border-2 border-[#2e5e34] bg-[#e3f0dd] rounded-[14px] text-[26px] grid place-items-center">
              {icon}
            </div>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
              className={`${inputClass} flex-1 min-w-0`}
              placeholder="习惯名称，如：每天阅读 30 分钟"
            />
          </div>

          {/* 图标选择 */}
          <label className={labelClass}>图标</label>
          <div className="grid grid-cols-8 gap-1.5">
            {iconOptions.map((iconOption) => (
              <button
                key={iconOption}
                type="button"
                onClick={() => setIcon(iconOption)}
                className={`w-full aspect-square rounded-xl text-xl grid place-items-center p-0 box-border transition ${
                  icon === iconOption
                    ? 'border-2 border-[#2e5e34] bg-[#e3f0dd]'
                    : 'border-2 border-transparent bg-[#eef6ea]'
                }`}
              >
                {iconOption}
              </button>
            ))}
          </div>

          {/* 打卡频率 */}
          <label className={labelClass}>打卡频率</label>
          <div className="flex gap-[7px] flex-wrap">
            {frequencyChip('daily', '每天')}
            {frequencyChip('weekly', '每周')}
            {frequencyChip('monthly', '每月')}
          </div>
          <div className="flex gap-2 items-center mt-2.5">
            <input
              type="number"
              min="1"
              max={frequencyType === 'daily' ? 10 : frequencyType === 'weekly' ? 7 : 31}
              value={frequencyTimes}
              onChange={(e) => setFrequencyTimes(parseInt(e.target.value))}
              className={`${inputClass} flex-1 min-w-0`}
            />
            <span className="text-[13px] text-[#7a9a7d] flex-none">
              {frequencyType === 'daily' && '次/天'}
              {frequencyType === 'weekly' && '次/周'}
              {frequencyType === 'monthly' && '次/月'}
            </span>
          </div>

          {/* 目标设置 */}
          <label className={labelClass}>目标</label>
          <div className="flex gap-2 items-center">
            <input
              type="number"
              min="1"
              value={streakGoal}
              onChange={(e) => setStreakGoal(parseInt(e.target.value))}
              className={`${inputClass} flex-1 min-w-0`}
            />
            <span className="text-[13px] text-[#7a9a7d] flex-none">连续天</span>
            <input
              type="number"
              min="1"
              value={totalGoal}
              onChange={(e) => setTotalGoal(parseInt(e.target.value))}
              className={`${inputClass} flex-1 min-w-0`}
            />
            <span className="text-[13px] text-[#7a9a7d] flex-none">总次数</span>
          </div>

          {/* 颜色选择 */}
          <label className={labelClass}>颜色</label>
          <div className="flex gap-[9px] flex-wrap">
            {HABIT_COLORS.map((colorOption) => (
              <button
                key={colorOption}
                type="button"
                onClick={() => setColor(colorOption)}
                aria-label={`颜色 ${colorOption}`}
                className={`w-[30px] h-[30px] rounded-full p-0 transition ${
                  color === colorOption
                    ? 'border-[3px] border-[#2e5e34]'
                    : 'border-[3px] border-transparent'
                }`}
                style={{ backgroundColor: colorOption }}
              />
            ))}
          </div>

          {/* 描述（可选，放最后） */}
          <label className={labelClass}>描述（可选）</label>
          <textarea
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            rows={2}
            className={`${inputClass} resize-y`}
            placeholder="为什么想养成这个习惯？"
          />

          <div className="sticky bottom-0 z-10 -mx-[18px] mt-[18px] border-t border-[#78aa78]/25 bg-[#f7fbf4] px-[18px] pt-3 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
            <button
              type="submit"
              className="w-full rounded-full bg-gradient-to-br from-[#2e5e34] to-[#5a9367] text-white font-bold text-[15px] py-[13px] transition hover:shadow-lg"
            >
              {habit ? '保存' : '创建习惯'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
