import { ArrowRight, Check, Flame, RotateCcw, Trophy, X } from 'lucide-react';
import { Difficulty, Place, QuizMode } from '../types/earthquest';
import { QuizSessionState } from '../utils/quizEngine';

interface QuizViewProps {
  weakIds: string[];
  mode: QuizMode;
  difficulty: Difficulty;
  session: QuizSessionState | null;
  selectedOptionId: string | null;
  feedbackState: 'idle' | 'correct' | 'wrong';
  currentStreak: number;
  onChangeMode: (mode: QuizMode) => void;
  onChangeDifficulty: (difficulty: Difficulty) => void;
  onStartQuiz: () => void;
  onSelectOption: (option: Place) => void;
  onNextQuestion: () => void;
  onQuitQuiz: () => void;
}

const MODES: { id: QuizMode; label: string; desc: string }[] = [
  { id: 'flag', label: 'Guess the Flag', desc: 'Match flags to countries' },
  { id: 'capital', label: 'Guess the Capital', desc: 'Name the capital city' },
  { id: 'country', label: 'Guess the Country', desc: 'Match capital back to country' },
];

const DIFFICULTIES: { id: Difficulty; label: string }[] = [
  { id: 'easy', label: 'Easy' },
  { id: 'medium', label: 'Medium' },
  { id: 'hard', label: 'Hard' },
];

export function QuizView({
  weakIds,
  mode,
  difficulty,
  session,
  selectedOptionId,
  feedbackState,
  currentStreak,
  onChangeMode,
  onChangeDifficulty,
  onStartQuiz,
  onSelectOption,
  onNextQuestion,
  onQuitQuiz,
}: QuizViewProps) {
  // Setup screen
  if (!session) {
    return (
      <div className="flex flex-col gap-3.5 min-w-0">
        <div>
          <h2 className="font-display text-xl font-bold text-white">Geography Quiz</h2>
          <p className="text-xs text-slate-400 mt-1">
            Missed countries automatically repeat later so you memorize them fast.
          </p>
        </div>

        <div>
          <p className="text-xs font-semibold text-slate-300 mb-2">Quiz Mode</p>
          <div className="grid grid-cols-1 gap-2">
            {MODES.map((m) => {
              const active = mode === m.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => onChangeMode(m.id)}
                  aria-pressed={active}
                  className={`flex min-h-[50px] items-center justify-between rounded-xl border px-3.5 py-2 text-left transition-colors ${
                    active
                      ? 'border-sky-400 bg-sky-500/15 text-white'
                      : 'border-slate-800 bg-[#0B1228] text-slate-300 hover:border-slate-700'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="text-sm font-semibold">{m.label}</div>
                    <div className="text-xs text-slate-400">{m.desc}</div>
                  </div>
                  {active && <Check className="h-4 w-4 text-sky-300 shrink-0" />}
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <p className="text-xs font-semibold text-slate-300 mb-2">Difficulty</p>
          <div className="grid grid-cols-3 gap-2">
            {DIFFICULTIES.map((d) => {
              const active = difficulty === d.id;
              return (
                <button
                  key={d.id}
                  type="button"
                  onClick={() => onChangeDifficulty(d.id)}
                  aria-pressed={active}
                  className={`min-h-[44px] rounded-xl border px-3 py-2 text-sm font-semibold transition-colors ${
                    active
                      ? 'border-sky-400 bg-sky-500 text-slate-950'
                      : 'border-slate-800 bg-[#0B1228] text-slate-300 hover:border-slate-700'
                  }`}
                >
                  {d.label}
                </button>
              );
            })}
          </div>
        </div>

        {weakIds.length > 0 && (
          <p className="text-xs text-amber-300">
            {weakIds.length} weak {weakIds.length === 1 ? 'country' : 'countries'} prioritized in your deck.
          </p>
        )}

        <button
          type="button"
          onClick={onStartQuiz}
          className="min-h-[48px] w-full rounded-xl bg-sky-500 px-5 py-2.5 font-display text-base font-bold text-slate-950 hover:bg-sky-400 active:scale-[0.99] transition-all"
        >
          Start Quiz
        </button>
      </div>
    );
  }

  // Results screen
  if (session.finished) {
    const accuracy = session.answeredCount > 0
      ? Math.round((session.correctCount / session.answeredCount) * 100)
      : 0;

    return (
      <div data-testid="quiz-results" className="flex flex-col gap-4 rounded-2xl border border-slate-700/60 bg-[#0C142B] p-5 text-center min-w-0">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-500/20 text-amber-300">
          <Trophy className="h-6 w-6" />
        </div>
        <div>
          <h2 className="font-display text-2xl font-bold text-white">Round Complete</h2>
          <p className="text-xs text-slate-400 mt-1">
            {session.wrongPlaceIds.length > 0
              ? `${session.wrongPlaceIds.length} missed places saved for extra practice.`
              : 'Clean sweep! Zero mistakes.'}
          </p>
        </div>

        <div className="grid grid-cols-3 gap-2 tabular-nums">
          <div className="rounded-xl border border-slate-800 bg-[#080E20] p-3">
            <div className="text-xs text-slate-400">Score</div>
            <div className="font-mono text-xl font-bold text-sky-300 mt-0.5">{session.score}</div>
          </div>
          <div className="rounded-xl border border-slate-800 bg-[#080E20] p-3">
            <div className="text-xs text-slate-400">Accuracy</div>
            <div className="font-mono text-xl font-bold text-emerald-300 mt-0.5">{accuracy}%</div>
          </div>
          <div className="rounded-xl border border-slate-800 bg-[#080E20] p-3">
            <div className="text-xs text-slate-400">Best Streak</div>
            <div className="font-mono text-xl font-bold text-amber-300 mt-0.5">{session.bestSessionStreak}</div>
          </div>
        </div>

        <div className="flex gap-2.5 mt-1">
          <button
            type="button"
            onClick={onStartQuiz}
            className="flex-1 min-h-[48px] flex items-center justify-center gap-2 rounded-xl bg-sky-500 px-4 py-2.5 text-sm font-bold text-slate-950 hover:bg-sky-400"
          >
            <RotateCcw className="h-4 w-4" />
            <span>Play Again</span>
          </button>
          <button
            type="button"
            onClick={onQuitQuiz}
            className="min-h-[48px] rounded-xl border border-slate-700 bg-slate-800/80 px-4 py-2.5 text-sm font-semibold text-slate-200 hover:bg-slate-700"
          >
            Settings
          </button>
        </div>
      </div>
    );
  }

  // Active question — compact layout so all 4 options + Quit + Feedback fit on phone without scrolling
  const current = session.deck[session.currentIndex];
  const answered = selectedOptionId !== null;

  return (
    <div
      data-testid="quiz-active"
      className={`flex flex-col gap-2.5 min-w-0 ${
        feedbackState === 'correct'
          ? 'animate-eq-pop'
          : feedbackState === 'wrong'
            ? 'animate-eq-shake'
            : ''
      }`}
    >
      {/* Progress & Score Strip */}
      <div className="flex items-center justify-between gap-2 text-xs tabular-nums min-w-0">
        <span className="font-medium text-slate-300 truncate">
          Question {session.currentIndex + 1} / {session.deck.length}
          {current.isReview && <span className="ml-1.5 text-amber-300">· Repeat Review</span>}
        </span>
        <div className="flex items-center gap-2.5 shrink-0">
          <span className="flex items-center gap-1 font-mono font-semibold text-amber-300">
            <Flame className="h-3.5 w-3.5" aria-hidden="true" />
            <span data-testid="quiz-streak">{currentStreak}</span>
          </span>
          <span data-testid="quiz-score" className="font-mono font-semibold text-sky-300">
            {session.score} pts
          </span>
          <button
            type="button"
            onClick={onQuitQuiz}
            aria-label="Quit quiz"
            className="min-h-[34px] rounded-lg border border-slate-800 bg-[#0B1228] px-2.5 py-1 text-xs font-medium text-slate-300 hover:border-slate-700 hover:text-white"
          >
            Quit
          </button>
        </div>
      </div>

      {/* Question Card */}
      <div className="rounded-2xl border border-slate-700/60 bg-[#0C142B] px-3.5 py-2.5 text-center">
        {current.mode === 'flag' ? (
          <div className="py-1">
            <div className="text-5xl leading-none select-none" role="img" aria-label="Mystery flag">
              {current.place.flag}
            </div>
            <p className="mt-2 text-xs sm:text-sm font-medium text-slate-200">{current.prompt}</p>
          </div>
        ) : (
          <div className="py-1">
            <p className="text-xs text-slate-400 mb-0.5">
              {current.mode === 'capital' ? `${current.place.flag} ${current.place.continent}` : 'World Capitals'}
            </p>
            <h3 className="font-display text-lg sm:text-xl font-bold text-white leading-snug">
              {current.prompt}
            </h3>
          </div>
        )}
      </div>

      {/* 4 Tap Options */}
      <div className="grid grid-cols-1 gap-1.5">
        {current.options.map((opt) => {
          const isThisCorrect = opt.id === current.correctId;
          const isThisSelected = opt.id === selectedOptionId;

          let btnStyle =
            'border-slate-800 bg-[#0A1126] text-slate-100 hover:border-sky-500/50 hover:bg-slate-800/70';

          if (answered) {
            if (isThisCorrect) {
              btnStyle = 'border-emerald-400 bg-emerald-500/20 text-emerald-200';
            } else if (isThisSelected) {
              btnStyle = 'border-rose-400 bg-rose-500/20 text-rose-200';
            } else {
              btnStyle = 'border-slate-800/60 bg-[#090F20] text-slate-500';
            }
          }

          const optionText = current.mode === 'capital' ? opt.capital : opt.name;

          return (
            <button
              key={opt.id}
              type="button"
              disabled={answered}
              onClick={() => onSelectOption(opt)}
              data-testid={`quiz-option-${opt.id}`}
              className={`flex min-h-[44px] w-full items-center justify-between gap-2.5 rounded-xl border px-3.5 py-2 text-left text-sm font-semibold transition-colors ${btnStyle}`}
            >
              <span className="truncate">{optionText}</span>
              {answered && isThisCorrect && <Check className="h-4 w-4 text-emerald-300 shrink-0" />}
              {answered && isThisSelected && !isThisCorrect && (
                <X className="h-4 w-4 text-rose-300 shrink-0" />
              )}
            </button>
          );
        })}
      </div>

      {/* Immediate Feedback + Next Button */}
      {answered && (
        <div className="flex items-center justify-between gap-2.5 rounded-xl border border-slate-800 bg-[#0A1126] px-3 py-2">
          <div className="text-xs min-w-0">
            {feedbackState === 'correct' ? (
              <span className="font-semibold text-emerald-300">
                Correct! {current.place.flag} {current.place.name} ({current.place.capital})
              </span>
            ) : (
              <span className="font-semibold text-rose-300">
                Answer: {current.place.flag} {current.place.name} · Repeating soon
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={onNextQuestion}
            className="min-h-[44px] flex items-center gap-1.5 rounded-xl bg-sky-500 px-3.5 py-2 text-xs font-bold text-slate-950 hover:bg-sky-400 shrink-0"
          >
            <span>{session.currentIndex + 1 >= session.deck.length ? 'Finish' : 'Next'}</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>
      )}
    </div>
  );
}
