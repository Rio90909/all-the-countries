import { useEffect, useState } from 'react';
import { ArrowRight, Check, RotateCcw, Trophy, X } from 'lucide-react';
import { JourneyState } from '../utils/journeyController';

interface PakistanChallengeProps {
  journeyState: JourneyState;
  onSelectAnswer: (option: string) => void;
  onNextQuestion: () => void;
  onReplayJourney: () => void;
  onExit: () => void;
}

export function PakistanChallenge({
  journeyState,
  onSelectAnswer,
  onNextQuestion,
  onReplayJourney,
  onExit,
}: PakistanChallengeProps) {
  const [submittingLock, setSubmittingLock] = useState(false);

  // Release rapid-tap guard cleanly on question change
  useEffect(() => {
    setSubmittingLock(false);
  }, [journeyState.questionIndex, journeyState.status]);

  if (journeyState.status === 'results') {
    const total = journeyState.questions.length || 3;
    const missedAny = journeyState.score < total;

    return (
      <div
        data-testid="pakistan-challenge-results"
        className="flex flex-col gap-4 rounded-2xl border border-emerald-500/35 bg-[#0C142B] p-5 text-center min-w-0"
      >
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-500/20 text-emerald-300">
          <Trophy className="h-6 w-6" aria-hidden="true" />
        </div>

        <div>
          <p className="text-xs font-semibold text-emerald-300 uppercase tracking-wider">
            Pakistan Challenge Complete
          </p>
          <h2
            data-testid="pakistan-challenge-score-heading"
            className="font-display text-2xl font-bold text-white mt-1 tabular-nums"
          >
            You scored {journeyState.score}/{total}
          </h2>
          <p className="text-xs text-slate-300 mt-1.5 leading-relaxed">
            {missedAny
              ? 'Pakistan was added to your Weak places so you can review it later in Quiz or Learn.'
              : 'Perfect score! Every stop in Pakistan stayed sharp in your memory.'}
          </p>
        </div>

        <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
          <button
            type="button"
            onClick={onReplayJourney}
            data-testid="pakistan-results-replay"
            className="flex-1 min-h-[46px] flex items-center justify-center gap-2 rounded-xl bg-sky-500 px-4 py-2.5 text-sm font-bold text-slate-950 hover:bg-sky-400"
          >
            <RotateCcw className="h-4 w-4" aria-hidden="true" />
            <span>Replay Journey</span>
          </button>
          <button
            type="button"
            onClick={onExit}
            data-testid="pakistan-results-exit"
            className="flex-1 min-h-[46px] rounded-xl border border-slate-700 bg-slate-800/85 px-4 py-2.5 text-sm font-semibold text-slate-200 hover:bg-slate-700"
          >
            Exit
          </button>
        </div>
      </div>
    );
  }

  const question = journeyState.questions[journeyState.questionIndex];
  const answerRecord = journeyState.answers[journeyState.questionIndex];

  if (!question) return null;

  const answered = answerRecord !== null;

  const handleTapOption = (opt: string) => {
    if (answered || submittingLock) return;
    setSubmittingLock(true);
    onSelectAnswer(opt);
  };

  return (
    <div
      data-testid="pakistan-challenge"
      className={`flex flex-col gap-2.5 min-w-0 ${
        answerRecord
          ? answerRecord.isCorrect
            ? 'animate-eq-pop'
            : 'animate-eq-shake'
          : ''
      }`}
    >
      {/* Header Strip */}
      <div className="flex items-center justify-between gap-2 text-xs tabular-nums min-w-0">
        <span className="font-semibold text-emerald-300 truncate">
          🇵🇰 Question {journeyState.questionIndex + 1} of {journeyState.questions.length}
        </span>
        <div className="flex items-center gap-2 shrink-0">
          <span className="font-mono font-semibold text-sky-300">
            {journeyState.score}/{journeyState.questions.length}
          </span>
          <button
            type="button"
            onClick={onExit}
            aria-label="Exit Pakistan challenge"
            data-testid="pakistan-challenge-exit"
            className="min-h-[38px] rounded-lg border border-slate-800 bg-[#0B1228] px-3 py-1 text-xs font-semibold text-slate-200 hover:border-slate-700 hover:text-white"
          >
            Exit
          </button>
        </div>
      </div>

      {/* Question Card */}
      <div className="rounded-2xl border border-slate-700/60 bg-[#0C142B] px-3.5 py-2.5 text-center">
        <p className="text-[11px] font-medium text-slate-400">Pakistan Earth Cinema</p>
        <h3 className="font-display text-base sm:text-lg font-bold text-white leading-snug mt-0.5">
          {question.prompt}
        </h3>
      </div>

      {/* 4 Tap Options */}
      <div className="grid grid-cols-1 gap-1.5">
        {question.shuffledOptions.map((opt) => {
          const isCorrectOption = opt === question.correctAnswer;
          const isChosen = answerRecord?.selectedOption === opt;

          let style =
            'border-slate-800 bg-[#0A1126] text-slate-100 hover:border-sky-500/50 hover:bg-slate-800/70';

          if (answered) {
            if (isCorrectOption) {
              style = 'border-emerald-400 bg-emerald-500/20 text-emerald-200';
            } else if (isChosen) {
              style = 'border-rose-400 bg-rose-500/20 text-rose-200';
            } else {
              style = 'border-slate-800/60 bg-[#090F20] text-slate-500';
            }
          }

          return (
            <button
              key={opt}
              type="button"
              disabled={answered}
              onClick={() => handleTapOption(opt)}
              data-testid={`pakistan-option-${opt.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`}
              className={`flex min-h-[44px] w-full items-center justify-between gap-2.5 rounded-xl border px-3.5 py-2 text-left text-sm font-semibold transition-colors ${style}`}
            >
              <span className="truncate">{opt}</span>
              {answered && isCorrectOption && (
                <Check className="h-4 w-4 text-emerald-300 shrink-0" aria-label="Correct option" />
              )}
              {answered && isChosen && !isCorrectOption && (
                <X className="h-4 w-4 text-rose-300 shrink-0" aria-label="Incorrect selection" />
              )}
            </button>
          );
        })}
      </div>

      {/* Immediate Feedback & Next Button */}
      {answered && (
        <div
          role="status"
          className="flex items-center justify-between gap-2.5 rounded-xl border border-slate-800 bg-[#0A1126] px-3 py-2"
        >
          <div className="text-xs min-w-0">
            {answerRecord.isCorrect ? (
              <span className="font-semibold text-emerald-300">
                Correct! {question.correctAnswer}
              </span>
            ) : (
              <span className="font-semibold text-rose-300">
                Wrong — Correct answer: {question.correctAnswer}
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={onNextQuestion}
            data-testid="pakistan-challenge-next"
            className="min-h-[44px] flex items-center gap-1.5 rounded-xl bg-sky-500 px-3.5 py-2 text-xs font-bold text-slate-950 hover:bg-sky-400 shrink-0"
          >
            <span>
              {journeyState.questionIndex + 1 >= journeyState.questions.length ? 'Finish' : 'Next'}
            </span>
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      )}
    </div>
  );
}
