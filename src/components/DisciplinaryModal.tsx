import React, { useState } from 'react';
import { Gavel, Scale, ShieldAlert, Users } from 'lucide-react';
import { DISCIPLINARY_CONFIG } from '../data/balanceConfig';
import { formatEuro } from '../data/database';
import { DisciplinaryCase } from '../types/game';

interface DisciplinaryModalProps {
  cCase: DisciplinaryCase;
  resolutionTextProp?: string | null;
  onResolve: (action: 'ACCEPT' | 'APPEAL' | 'PREVENTION') => string;
  onClose: () => void;
}

export const DisciplinaryModal: React.FC<DisciplinaryModalProps> = ({
  cCase,
  resolutionTextProp,
  onResolve,
  onClose,
}) => {
  const [resolutionText, setResolutionText] = useState<string | null>(null);
  const effectiveResolutionText = resolutionTextProp ?? resolutionText;

  const handleSelect = (action: 'ACCEPT' | 'APPEAL' | 'PREVENTION') => {
    const text = onResolve(action);
    setResolutionText(text);
  };

  const severityBadge =
    cCase.severity === 'SCHWER'
      ? 'bg-red-500/20 border-red-500/40 text-red-300'
      : cCase.severity === 'MITTEL'
      ? 'bg-amber-500/20 border-amber-500/40 text-amber-300'
      : 'bg-emerald-500/20 border-emerald-500/40 text-emerald-300';

  const sanctionLabel =
    cCase.sanctionType === 'TEILAUSSCHLUSS'
      ? '2 Heimspiele Teilausschluss (-35% Kapazität)'
      : cCase.sanctionType === 'GEISTERSPIEL'
      ? '1 Heimspiel unter Ausschluss der Öffentlichkeit'
      : cCase.sanctionType === 'POKAL_AUSSCHLUSS'
      ? 'Ausschluss vom DFB-Pokal für kommende Saison'
      : 'Geldstrafe ohne Zuschauerausschluss';

  return (
    <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4">
      <div className="bg-[#131B24] border border-white/15 rounded-xl max-w-xl w-full p-6 space-y-5 shadow-2xl">
        <div className="flex items-start justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 text-xs font-medium text-red-400">
              <Gavel className="w-4 h-4 shrink-0" />
              <span>DFB-Sportgericht & Sicherheitsausschuss</span>
            </div>
            <h3 className="text-xl font-bold text-white mt-1">{cCase.title}</h3>
          </div>
          <span className={`px-2.5 py-1 text-[11px] font-semibold rounded-md border shrink-0 ${severityBadge}`}>
            Schweregrad: {cCase.severity}
          </span>
        </div>

        <div className="p-3 rounded-lg bg-[#0B1117] border border-white/10 text-xs space-y-1.5 text-slate-300">
          <div className="flex items-center justify-between">
            <span className="text-slate-400">Verursachende Fangruppe:</span>
            <span className="font-semibold text-white">„{cCase.groupName}“</span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-slate-400">Spielort:</span>
            <span className="text-white">{cCase.isHome ? 'Heimspiel' : 'Auswärtsspiel'}</span>
          </div>
        </div>

        <p className="text-xs sm:text-sm text-slate-300 leading-relaxed bg-white/5 p-3.5 rounded-lg border border-white/8">
          {cCase.description}
        </p>

        {/* Strafausmaß Übersicht */}
        <div className="grid grid-cols-2 gap-3 p-3.5 rounded-lg bg-red-950/25 border border-red-500/30 text-xs">
          <div>
            <div className="text-slate-400">Verhängte Geldstrafe:</div>
            <div className="text-base font-bold font-mono text-red-300 mt-0.5">
              {formatEuro(cCase.fine)}
            </div>
          </div>
          <div>
            <div className="text-slate-400">Sportgerichtliche Sanktion:</div>
            <div className="text-xs font-semibold text-white mt-0.5">
              {sanctionLabel}
            </div>
          </div>
        </div>

        {effectiveResolutionText ? (
          <div className="space-y-4 pt-2">
            <div className="p-4 rounded-lg bg-emerald-500/12 border border-emerald-500/35 text-xs sm:text-sm text-emerald-100 leading-relaxed">
              {effectiveResolutionText}
            </div>
            <div className="flex justify-end">
              <button
                type="button"
                onClick={onClose}
                className="px-5 py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-white transition-colors"
              >
                Urteil bestätigen & fortfahren
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-2.5 pt-1">
            <div className="text-xs font-semibold text-slate-400 uppercase tracking-wider">
              Rechtliche & organisatorische Entscheidung des Vorstands:
            </div>

            {/* Option 1: Akzeptieren */}
            <button
              type="button"
              onClick={() => handleSelect('ACCEPT')}
              className="w-full p-3.5 rounded-lg bg-[#0B1117] border border-white/12 hover:border-emerald-500 text-left transition-colors group flex items-start gap-3"
            >
              <Scale className="w-5 h-5 text-slate-400 group-hover:text-emerald-400 shrink-0 mt-0.5" />
              <div className="min-w-0 flex-1">
                <div className="text-sm font-semibold text-white group-hover:text-emerald-300 transition-colors">
                  Urteil annehmen & Geldstrafe begleichen
                </div>
                <div className="text-xs text-slate-400 mt-0.5 leading-relaxed">
                  Zahlt {formatEuro(cCase.fine)}. Die verhängten Auflagen ({sanctionLabel}) treten sofort in Kraft.
                </div>
              </div>
            </button>

            {/* Option 2: Einspruch */}
            <button
              type="button"
              onClick={() => handleSelect('APPEAL')}
              className="w-full p-3.5 rounded-lg bg-[#0B1117] border border-white/12 hover:border-amber-500 text-left transition-colors group flex items-start gap-3"
            >
              <ShieldAlert className="w-5 h-5 text-slate-400 group-hover:text-amber-400 shrink-0 mt-0.5" />
              <div className="min-w-0 flex-1">
                <div className="text-sm font-semibold text-white group-hover:text-amber-300 transition-colors">
                  Einspruch beim DFB-Bundesgericht einlegen ({formatEuro(DISCIPLINARY_CONFIG.APPEAL_COST)})
                </div>
                <div className="text-xs text-slate-400 mt-0.5 leading-relaxed">
                  45 % Erfolgschance: Bei Erfolg halbiert das Bundesgericht die Geldstrafe und mildert Tribünensperren zur Bewährung ab. Bei Abweisung bleiben Strafe & Zusatzkosten bestehen.
                </div>
              </div>
            </button>

            {/* Option 3: Prävention */}
            <button
              type="button"
              onClick={() => handleSelect('PREVENTION')}
              className="w-full p-3.5 rounded-lg bg-[#0B1117] border border-white/12 hover:border-blue-500 text-left transition-colors group flex items-start gap-3"
            >
              <Users className="w-5 h-5 text-slate-400 group-hover:text-blue-400 shrink-0 mt-0.5" />
              <div className="min-w-0 flex-1">
                <div className="text-sm font-semibold text-white group-hover:text-blue-300 transition-colors">
                  Sofortprogramm Fan-Dialog & Prävention ({formatEuro(DISCIPLINARY_CONFIG.PREVENTION_COST)})
                </div>
                <div className="text-xs text-slate-400 mt-0.5 leading-relaxed">
                  Begleicht die Strafe und beruft einen Runden Tisch mit Fangruppen ein. Vorstand (+4) und Fans (+4) honorieren die Deeskalation, Teilausschluss wird auf 1 Spiel reduziert.
                </div>
              </div>
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
