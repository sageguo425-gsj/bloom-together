'use client';

// 任务标签选择：项目 / 习惯两类，手机端各一行横向滑动、桌面端自动换行，单选互斥。
// 首页新建待办与行动页新建任务共用。

export type TagProject = { id: number; title: string; is_pinned?: boolean };
export type TagHabit = { id: string; name: string; icon: string };
export type TagValue = { projectId: number | null; habitId: string | null };

const chip = (on: boolean) =>
  `flex-none whitespace-nowrap rounded-full border px-3 py-1 text-[13px] transition-colors ${
    on
      ? 'border-[#2e5e34] bg-[#2e5e34] font-bold text-white'
      : 'border-[#78aa78]/45 bg-white text-[#3d6b42] hover:border-[#5a9367]'
  }`;

// 手机端一行横向滑动；桌面端（lg）自动换行完整显示。
const row =
  'flex gap-1.5 overflow-x-auto pb-1.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden lg:flex-wrap lg:overflow-visible lg:pb-0';

export default function TagPicker({
  projects,
  habits,
  value,
  onChange,
}: {
  projects: TagProject[];
  habits: TagHabit[];
  value: TagValue;
  onChange: (next: TagValue) => void;
}) {
  const none = value.projectId === null && value.habitId === null;
  return (
    <div>
      <div className="mb-1 flex items-baseline gap-2">
        <span className="text-xs font-bold text-[#3d6b42]">项目标签</span>
        <span className="text-[11px] text-[#9ab59d] lg:hidden">← 左右滑动选择</span>
        <span className="hidden text-[11px] text-[#9ab59d] lg:inline">点击选择</span>
      </div>
      <div className={row}>
        <button
          type="button"
          className={chip(none)}
          onClick={() => onChange({ projectId: null, habitId: null })}
        >
          无标签
        </button>
        {projects.map((p) => (
          <button
            key={p.id}
            type="button"
            className={chip(value.projectId === p.id)}
            onClick={() =>
              onChange(
                value.projectId === p.id
                  ? { projectId: null, habitId: null }
                  : { projectId: p.id, habitId: null }
              )
            }
          >
            {p.is_pinned ? '📌 ' : ''}
            {p.title}
          </button>
        ))}
        {projects.length === 0 && (
          <span className="flex-none px-1 py-1 text-xs text-[#9ab59d]">暂无项目</span>
        )}
      </div>
      <div className="mb-1 mt-2 flex items-baseline gap-2">
        <span className="text-xs font-bold text-[#3d6b42]">习惯标签</span>
        <span className="text-[11px] text-[#9ab59d]">完成后自动打卡</span>
      </div>
      <div className={row}>
        {habits.map((h) => (
          <button
            key={h.id}
            type="button"
            className={chip(value.habitId === h.id)}
            onClick={() =>
              onChange(
                value.habitId === h.id
                  ? { projectId: null, habitId: null }
                  : { projectId: null, habitId: h.id }
              )
            }
          >
            {h.icon} {h.name}
          </button>
        ))}
        {habits.length === 0 && (
          <span className="flex-none px-1 py-1 text-xs text-[#9ab59d]">暂无习惯</span>
        )}
      </div>
    </div>
  );
}
