import React from 'react';
import type { TranslationBundle } from '../i18n/translations';
import { triggerHaptic } from '../utils/haptics';

interface ServiceScheduleViewProps {
  t: TranslationBundle;
}

export const ServiceScheduleView: React.FC<ServiceScheduleViewProps> = ({ t }) => {
  return (
    <section className="mx-auto max-w-6xl px-4 sm:px-6 py-10 space-y-8">
      <div className="border-b border-slate-200 pb-6">
        <h2 className="text-2xl sm:text-3xl font-semibold text-slate-900 tracking-tight">
          {t.schedule.title}
        </h2>
        <div className="mt-3 h-0.5 w-16 bg-amber-500" />
        <p className="text-sm text-slate-600 mt-3 max-w-2xl">{t.schedule.subtitle}</p>
      </div>

      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
        <table className="w-full text-start border-collapse">
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
              <th className="py-3.5 px-4 text-start">{t.schedule.colDept}</th>
              <th className="py-3.5 px-4 text-start">{t.schedule.colLead}</th>
              <th className="py-3.5 px-4 text-start">{t.schedule.colHours}</th>
              <th className="py-3.5 px-4 text-start">{t.schedule.colLanguages}</th>
              <th className="py-3.5 px-4 text-start">{t.schedule.colAccess}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 text-sm text-slate-700">
            {t.schedule.rows.map((row) => (
              <tr
                key={row.dept}
                onClick={() => triggerHaptic('tap')}
                className="hover:bg-slate-50/80 transition-colors cursor-pointer"
              >
                <td className="py-4 px-4 font-semibold text-[#0B1F3A]">{row.dept}</td>
                <td className="py-4 px-4">{row.lead}</td>
                <td className="py-4 px-4 font-mono text-xs tabular-nums text-slate-600 whitespace-nowrap">
                  {row.hours}
                </td>
                <td className="py-4 px-4 font-mono text-xs text-slate-600 whitespace-nowrap">
                  {row.languages}
                </td>
                <td className="py-4 px-4 text-cyan-800 font-medium">{row.access}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
};
