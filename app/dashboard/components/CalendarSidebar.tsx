'use client';

import { useMemo, useState } from 'react';
// lunar-javascript 无官方 TS 类型声明
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { Solar } = require('lunar-javascript');

type LunarInfo = {
  dayChinese: string;
  monthChinese: string;
  yearChinese: string;
  shengXiao: string;
  yi: string[];
  ji: string[];
  chong: string;
  sha: string;
  naYin: string;
};

function lunarOf(d: Date): LunarInfo {
  const l = Solar.fromYmd(d.getFullYear(), d.getMonth() + 1, d.getDate()).getLunar();
  return {
    dayChinese: l.getDayInChinese(),
    monthChinese: l.getMonthInChinese(),
    yearChinese: l.getYearInChinese(),
    shengXiao: l.getYearShengXiao(),
    yi: l.getDayYi(),
    ji: l.getDayJi(),
    chong: l.getDayChongDesc(),
    sha: l.getDaySha(),
    naYin: l.getDayNaYin(),
  };
}

const card =
  'rounded-[18px] border border-[#78aa78]/35 bg-white/75 p-4 shadow-[0_6px_18px_rgba(46,94,52,0.08)] backdrop-blur';

export default function CalendarSidebar() {
  const now = useMemo(() => new Date(), []);
  const [view, setView] = useState(() => new Date(now.getFullYear(), now.getMonth(), 1));
  const [sel, setSel] = useState<Date>(() => new Date(now.getFullYear(), now.getMonth(), now.getDate()));

  const cells = useMemo(() => {
    const first = new Date(view.getFullYear(), view.getMonth(), 1);
    const start = (first.getDay() + 6) % 7; // 周一为首列
    return Array.from({ length: 42 }, (_, i) => {
      const d = new Date(view.getFullYear(), view.getMonth(), 1 - start + i);
      return { d, lunarDay: lunarOf(d).dayChinese };
    });
  }, [view]);

  const selLunar = useMemo(() => lunarOf(sel), [sel]);
  const sameDay = (a: Date, b: Date) =>
    a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();

  return (
    <aside className="sticky top-6 hidden w-[300px] flex-none flex-col gap-4 lg:flex">
      <div className={card}>
        <div className="flex items-center">
          <b className="text-base text-[#1d3320]">
            {view.getFullYear()}年 {view.getMonth() + 1}月
          </b>
          <span className="ml-auto flex gap-1.5">
            <button
              type="button"
              aria-label="上个月"
              onClick={() => setView(new Date(view.getFullYear(), view.getMonth() - 1, 1))}
              className="h-7 w-7 cursor-pointer rounded-[9px] border border-[#78aa78]/40 bg-white text-[#2e5e34]"
            >
              ‹
            </button>
            <button
              type="button"
              onClick={() => {
                setView(new Date(now.getFullYear(), now.getMonth(), 1));
                setSel(new Date(now.getFullYear(), now.getMonth(), now.getDate()));
              }}
              className="h-7 cursor-pointer rounded-[9px] border border-[#78aa78]/40 bg-white px-2.5 text-sm text-[#2e5e34]"
            >
              今
            </button>
            <button
              type="button"
              aria-label="下个月"
              onClick={() => setView(new Date(view.getFullYear(), view.getMonth() + 1, 1))}
              className="h-7 w-7 cursor-pointer rounded-[9px] border border-[#78aa78]/40 bg-white text-[#2e5e34]"
            >
              ›
            </button>
          </span>
        </div>
        <div className="mb-1 mt-2.5 grid grid-cols-7 text-center text-[11px] text-[#7a9a7d]">
          {['一', '二', '三', '四', '五', '六', '日'].map((w) => (
            <span key={w}>{w}</span>
          ))}
        </div>
        <div className="grid grid-cols-7 gap-[3px]">
          {cells.map(({ d, lunarDay }) => {
            const isToday = sameDay(d, now);
            const isSel = sameDay(d, sel);
            const dim = d.getMonth() !== view.getMonth();
            return (
              <button
                key={d.toISOString()}
                type="button"
                onClick={() => setSel(d)}
                className={`cursor-pointer rounded-[9px] border py-1.5 text-center text-[13px] leading-tight ${
                  isToday
                    ? 'border-[#2e5e34] bg-[#2e5e34] font-extrabold text-white'
                    : isSel
                      ? 'border-[#2e5e34] bg-[#e3f0dd] text-[#1d3320]'
                      : `border-transparent ${dim ? 'text-[#b9cdb4]' : 'text-[#1d3320]'} hover:bg-[#eef6e6]`
                }`}
              >
                {d.getDate()}
                <small className={`block text-[9px] ${isToday ? 'text-[#cfe5c8]' : 'text-[#9ab59a]'}`}>
                  {lunarDay}
                </small>
              </button>
            );
          })}
        </div>
      </div>

      <div className={card}>
        <b className="text-base text-[#1d3320]">
          农历{selLunar.monthChinese}月{selLunar.dayChinese}
        </b>
        <div className="mt-0.5 text-xs text-[#7a9a7d]">
          {sel.getFullYear()}-{String(sel.getMonth() + 1).padStart(2, '0')}-
          {String(sel.getDate()).padStart(2, '0')} 星期{'日一二三四五六'[sel.getDay()]} ·{' '}
          {selLunar.yearChinese}年 · 属{selLunar.shengXiao}
        </div>
        <div className="my-3 border-t border-[#78aa78]/25" />
        <div className="flex gap-2.5 text-[13px] text-[#1d3320]">
          <span className="flex h-6 w-6 flex-none items-center justify-center rounded-full bg-[#dceccb] font-extrabold text-[#2e5e34]">
            宜
          </span>
          <span>{selLunar.yi.slice(0, 10).join(' · ') || '诸事不宜'}</span>
        </div>
        <div className="mt-2.5 flex gap-2.5 text-[13px] text-[#1d3320]">
          <span className="flex h-6 w-6 flex-none items-center justify-center rounded-full bg-[#fde8e8] font-extrabold text-[#b31e1e]">
            忌
          </span>
          <span>{selLunar.ji.slice(0, 10).join(' · ') || '无'}</span>
        </div>
        <div className="mt-3 grid grid-cols-2 gap-2 text-xs text-[#5a7a5e]">
          <div className="rounded-[11px] bg-[#f2f8ec] p-2">
            冲煞
            <div className="mt-0.5 font-bold text-[#1d3320]">
              冲{selLunar.chong} 煞{selLunar.sha}
            </div>
          </div>
          <div className="rounded-[11px] bg-[#f2f8ec] p-2">
            纳音五行
            <div className="mt-0.5 font-bold text-[#1d3320]">{selLunar.naYin}</div>
          </div>
        </div>
      </div>
    </aside>
  );
}
