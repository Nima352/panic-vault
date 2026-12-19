import React from 'react';
import { HeistSummary, LeaderboardEntry, SUIT_PALETTES } from '../game/types';

interface NewspaperModalProps {
  summary: HeistSummary;
  leaderboard: LeaderboardEntry[];
  onPlayAgain: () => void;
  onReturnToTitle: () => void;
}

export const NewspaperModal: React.FC<NewspaperModalProps> = ({
  summary,
  leaderboard,
  onPlayAgain,
  onReturnToTitle,
}) => {
  const rankColor =
    summary.rank === 'S+' || summary.rank === 'S'
      ? '#b91c1c'
      : summary.rank === 'A' || summary.rank === 'B'
      ? '#15803d'
      : '#3f3f46';

  return (
    <div
      className="fixed inset-0 z-30 flex items-center justify-center p-3 md:p-6 bg-black/82 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label="The Daily Pixel Post-Heist Newspaper"
    >
      <div className="w-full max-w-4xl max-h-[94vh] overflow-y-auto newsprint-paper text-stone-900 border-4 border-stone-900 shadow-[0_14px_45px_rgba(0,0,0,0.85)] p-5 md:p-7">
        {/* Masthead */}
        <div className="border-b-4 border-double border-stone-900 pb-2.5 mb-4">
          <div className="flex items-center justify-between text-[11px] font-mono-num uppercase tracking-wider text-stone-700 border-b border-stone-800/50 pb-1 mb-2">
            <span>Midnight Crime Edition</span>
            <span>{summary.editionDate} · Price: 25¢</span>
            <span>{summary.mapName}</span>
          </div>
          <h1 className="font-display text-4xl md:text-6xl font-extrabold text-center tracking-[0.14em] uppercase leading-none text-stone-950">
            THE DAILY PIXEL
          </h1>
        </div>

        {/* Breaking Headline + Giant Ink Rank Stamp */}
        <div className="flex flex-col md:flex-row items-start justify-between gap-4 border-b-2 border-stone-900 pb-4 mb-5">
          <div className="flex-1">
            <div className="text-xs font-bold uppercase tracking-widest text-red-800 mb-1">
              Breaking News ·{' '}
              {summary.stealthCleared
                ? 'Zero Alarms Tripped'
                : `${summary.alarmsTripped} ${summary.alarmsTripped === 1 ? 'Alarm' : 'Alarms'} Blared`}
            </div>
            <h2 className="font-display text-3xl md:text-4xl font-extrabold leading-tight uppercase text-stone-950">
              {summary.headline}
            </h2>
            <p className="text-sm text-stone-800 mt-1.5 leading-snug font-medium">
              {summary.subheadline}
            </p>
          </div>

          {/* Red Ink Heist Rank Stamp */}
          <div
            className="shrink-0 w-24 h-24 border-4 flex flex-col items-center justify-center -rotate-6 bg-[#ede4cf]/80"
            style={{ borderColor: rankColor, color: rankColor }}
          >
            <span className="text-[10px] font-mono-num font-bold uppercase tracking-widest">
              RANK
            </span>
            <span className="font-display text-5xl font-extrabold leading-none">
              {summary.rank}
            </span>
          </div>
        </div>

        {/* Key Heist Metrics Strip */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-5 border-b border-stone-800/40 pb-4">
          <div>
            <div className="text-[11px] font-bold uppercase text-stone-600">Total Cash Hauled</div>
            <div className="font-mono-num text-2xl font-extrabold text-stone-950">
              ${summary.totalCash.toLocaleString()}
            </div>
            <div className="text-[11px] font-mono-num text-stone-600">
              Goal ${summary.targetCash.toLocaleString()}
            </div>
          </div>
          <div>
            <div className="text-[11px] font-bold uppercase text-stone-600">Crew Escaped</div>
            <div className="font-mono-num text-2xl font-extrabold text-stone-950">
              {summary.extractedCount} / {summary.totalCrew}
            </div>
            <div className="text-[11px] text-stone-600">
              {summary.extractedCount === summary.totalCrew ? 'Clean Getaway' : 'Left Behind'}
            </div>
          </div>
          <div>
            <div className="text-[11px] font-bold uppercase text-stone-600">Property Damage</div>
            <div className="font-mono-num text-2xl font-extrabold text-stone-950 whitespace-nowrap">
              {summary.glassShattered} Glass
            </div>
            <div className="text-[11px] text-stone-600">
              {summary.vasesShattered} relics · {summary.guardsKnockedOut} guards KO
            </div>
          </div>
          <div>
            <div className="text-[11px] font-bold uppercase text-stone-600">Heist Duration</div>
            <div className="font-mono-num text-2xl font-extrabold text-stone-950">
              {summary.durationSeconds}s
            </div>
            <div className="text-[11px] text-stone-600">
              {summary.stealthCleared ? 'Ghost Rating' : 'Loud & Chaotic'}
            </div>
          </div>
        </div>

        {/* Two-Column Editorial Body: Comedy Awards + Local Leaderboard */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-5 mb-6">
          <div className="md:col-span-2">
            <h3 className="font-display text-xl font-extrabold uppercase tracking-wider border-b-2 border-stone-900 pb-1 mb-3">
              Suspect Comedy Awards
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {summary.awards.map((award) => (
                <div
                  key={award.id}
                  className="border border-stone-800/60 bg-[#e6dbc2] p-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-display text-lg font-extrabold uppercase tracking-wide text-stone-950">
                      {award.title}
                    </span>
                    <span
                      className="text-xs font-bold px-1.5 py-0.5 text-white"
                      style={{ backgroundColor: SUIT_PALETTES[award.winnerSuit].body }}
                    >
                      {award.winnerName}
                    </span>
                  </div>
                  <div className="font-mono-num text-xs font-bold text-red-900 mt-1">
                    {award.statText}
                  </div>
                  <p className="text-xs text-stone-700 mt-0.5 italic">{award.quip}</p>
                </div>
              ))}
            </div>
          </div>

          {/* Persistent Most-Wanted Leaderboard */}
          <div>
            <h3 className="font-display text-xl font-extrabold uppercase tracking-wider border-b-2 border-stone-900 pb-1 mb-3">
              Most Wanted Board
            </h3>
            {leaderboard.length === 0 ? (
              <p className="text-xs text-stone-700">No heists on file yet.</p>
            ) : (
              <div className="space-y-1.5">
                {leaderboard.slice(0, 6).map((row, idx) => (
                  <div
                    key={row.id}
                    className="flex items-center justify-between text-xs border-b border-stone-800/30 pb-1"
                  >
                    <div className="truncate pr-2">
                      <span className="font-mono-num font-bold mr-1.5">#{idx + 1}</span>
                      <span className="font-bold text-stone-950">{row.leadName}</span>
                      <span className="text-stone-600"> · {row.rank}</span>
                    </div>
                    <span className="font-mono-num font-extrabold text-stone-950 shrink-0">
                      ${row.totalCash.toLocaleString()}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Action Row */}
        <div className="flex flex-wrap items-center justify-end gap-3 border-t-2 border-stone-900 pt-4">
          <button
            type="button"
            onClick={(e) => {
              e.currentTarget.blur();
              onReturnToTitle();
            }}
            className="px-5 py-2.5 bg-stone-800 hover:bg-stone-700 text-stone-100 text-sm font-semibold border border-stone-950 cursor-pointer whitespace-nowrap shrink-0"
          >
            Change Map / Crew
          </button>
          <button
            type="button"
            data-start="true"
            onClick={(e) => {
              e.currentTarget.blur();
              onPlayAgain();
            }}
            className="px-6 py-2.5 bg-red-800 hover:bg-red-700 text-amber-100 font-display font-extrabold text-xl uppercase tracking-wide border-2 border-stone-950 cursor-pointer whitespace-nowrap shrink-0 shadow-[0_3px_0_#1c1917]"
          >
            Play Again
          </button>
        </div>
      </div>
    </div>
  );
};
