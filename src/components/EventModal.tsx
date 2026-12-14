import React, { useState } from 'react';
import { EventOption, WeeklyEvent } from '../types/game';

interface EventModalProps {
  event: WeeklyEvent;
  onChoose: (option: EventOption) => string;
  onClose: () => void;
}

export const EventModal: React.FC<EventModalProps> = ({ event, onChoose, onClose }) => {
  const [resolutionText, setResolutionText] = useState<string | null>(null);

  const handleSelect = (opt: EventOption) => {
    const text = onChoose(opt);
    setResolutionText(text);
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
      <div className="bg-[#131B24] border border-white/15 rounded-xl max-w-lg w-full p-6 space-y-5">
        <div>
          <div className="text-xs font-medium text-emerald-400">
            Wochenereignis · {event.category}
          </div>
          <h3 className="text-xl font-bold text-white mt-1">{event.title}</h3>
        </div>

        <p className="text-sm text-slate-300 leading-relaxed">{event.description}</p>

        {resolutionText ? (
          <div className="space-y-4">
            <div className="p-4 rounded-lg bg-emerald-500/12 border border-emerald-500/35 text-sm text-emerald-100 leading-relaxed">
              {resolutionText}
            </div>
            <div className="flex justify-end">
              <button
                type="button"
                onClick={onClose}
                className="px-5 py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-white transition-colors"
              >
                Weiter
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-2.5 pt-1">
            {event.options.map((opt, idx) => (
              <button
                key={idx}
                type="button"
                onClick={() => handleSelect(opt)}
                className="w-full p-3.5 rounded-lg bg-[#0B1117] border border-white/12 hover:border-emerald-500 text-left transition-colors group"
              >
                <div className="text-sm font-semibold text-white group-hover:text-emerald-300 transition-colors">
                  {opt.label}
                </div>
                <div className="text-xs text-slate-400 mt-1">{opt.hint}</div>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
