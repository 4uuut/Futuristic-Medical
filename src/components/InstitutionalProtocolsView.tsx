import React from 'react';
import type { TranslationBundle } from '../i18n/translations';
import { triggerHaptic } from '../utils/haptics';

interface InstitutionalProtocolsViewProps {
  t: TranslationBundle;
}

export const InstitutionalProtocolsView: React.FC<InstitutionalProtocolsViewProps> = ({ t }) => {
  return (
    <section className="mx-auto max-w-5xl px-4 sm:px-6 py-10 space-y-12">
      <div className="border-b border-slate-200 pb-6">
        <h2 className="text-2xl sm:text-3xl font-semibold text-slate-900 tracking-tight">
          {t.protocols.title}
        </h2>
        <div className="mt-3 h-0.5 w-16 bg-amber-500" />
        <p className="text-sm text-slate-600 mt-3 max-w-2xl">{t.protocols.subtitle}</p>
      </div>

      {/* Stepped Medical Hierarchy (clean institutional layout inspired by reference) */}
      <div>
        <h3 className="text-lg font-semibold text-slate-900 pb-3 border-b border-slate-200 mb-5">
          {t.protocols.hierarchyTitle}
        </h3>
        <div className="space-y-3">
          {t.protocols.hierarchy.map((item, idx) => (
            <div
              key={item.role}
              onClick={() => triggerHaptic('tap')}
              style={{
                marginInlineStart: idx > 0 ? '1.5rem' : '0',
              }}
              className={`cursor-pointer rounded-lg border transition-colors p-5 ${
                idx === 0
                  ? 'bg-slate-100/90 border-slate-300'
                  : 'bg-white border-slate-200 hover:border-cyan-500/60'
              }`}
            >
              <div className="text-sm font-semibold text-[#0B1F3A]">{item.role}</div>
              <p className="text-sm text-slate-600 mt-1">{item.desc}</p>
            </div>
          ))}
        </div>
      </div>

      {/* Two-Column Standard Operating Procedures */}
      <div>
        <h3 className="text-lg font-semibold text-slate-900 pb-3 border-b border-slate-200 mb-5">
          {t.protocols.proceduresTitle}
        </h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-3">
            <h4 className="text-base font-semibold text-[#0B1F3A]">
              {t.protocols.leftProtocolTitle}
            </h4>
            <ol className="space-y-2.5 text-sm text-slate-700 leading-relaxed">
              {t.protocols.leftProtocolSteps.map((step) => (
                <li key={step}>{step}</li>
              ))}
            </ol>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-3">
            <h4 className="text-base font-semibold text-[#0B1F3A]">
              {t.protocols.rightProtocolTitle}
            </h4>
            <ol className="space-y-2.5 text-sm text-slate-700 leading-relaxed">
              {t.protocols.rightProtocolSteps.map((step) => (
                <li key={step}>{step}</li>
              ))}
            </ol>
          </div>
        </div>
      </div>
    </section>
  );
};
