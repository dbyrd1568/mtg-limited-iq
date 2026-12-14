import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { QuizQuestion, AnswerSubmission, QuizResult, Card } from '../../types/mtg';
import { CardObfuscator } from '../CardObfuscator';
import { CheckCircle2, XCircle, Clock, Flame, ArrowRight, Lightbulb, Volume2, VolumeX, Swords, ZoomIn, X, Layers, EyeOff } from 'lucide-react';
import { ManaCostRenderer } from '../UI/ManaSymbol';

interface QuizActiveProps {
  questions: QuizQuestion[];
  cards?: Card[];
  setCode: string;
  setName: string;
  timerSeconds: number;
  onFinishQuiz: (result: QuizResult) => void;
  onExitQuiz: () => void;
}

export const QuizActive: React.FC<QuizActiveProps> = ({
  questions,
  cards,
  setCode,
  setName,
  timerSeconds,
  onFinishQuiz,
  onExitQuiz,
}) => {
  const [currentIndex, setCurrentIndex] = useState<number>(0);
  const [selectedOptionId, setSelectedOptionId] = useState<string | null>(null);
  const [isAnswerSubmitted, setIsAnswerSubmitted] = useState<boolean>(false);
  const [answers, setAnswers] = useState<Record<string, AnswerSubmission>>({});
  const [timeLeft, setTimeLeft] = useState<number>(timerSeconds);
  const [startTime, setStartTime] = useState<number>(Date.now());
  const [quizStartTime] = useState<number>(Date.now());
  const [currentStreak, setCurrentStreak] = useState<number>(0);
  const [soundEnabled, setSoundEnabled] = useState<boolean>(true);
  const [zoomedCard, setZoomedCard] = useState<{ card: Card; label?: string; optionId?: string } | null>(null);
  const zoomDialogRef = useRef<HTMLDialogElement>(null);
  const pressedOutsideRef = useRef<boolean>(false);

  const currentQuestion = questions[currentIndex];
  const totalQuestions = questions.length;
  const isLastQuestion = currentIndex === totalQuestions - 1;
  const isHeadToHead = Boolean(currentQuestion && currentQuestion.type === 'head_to_head' && currentQuestion.comparisonCard);
  const isPackChoice = Boolean(
    currentQuestion &&
    currentQuestion.type === 'p1p1_pack' &&
    currentQuestion.packCards &&
    currentQuestion.packCards.length > 0
  );
  const isCardConcealedBeforeAnswer = Boolean(currentQuestion?.hideCardBeforeAnswer && !isAnswerSubmitted);
  const allowOptionCardZoom = Boolean(
    isAnswerSubmitted ||
    (!currentQuestion?.hideCardBeforeAnswer && currentQuestion?.obfuscation.target === 'none')
  );

  const cardMap = useMemo(() => {
    const map: Record<string, Card> = {};
    if (cards) {
      cards.forEach((c) => {
        map[c.id] = c;
      });
    }
    if (currentQuestion?.packCards) {
      currentQuestion.packCards.forEach((c) => {
        map[c.id] = c;
      });
    }
    if (currentQuestion?.card) {
      map[currentQuestion.card.id] = currentQuestion.card;
    }
    if (currentQuestion?.comparisonCard) {
      map[currentQuestion.comparisonCard.id] = currentQuestion.comparisonCard;
    }
    return map;
  }, [cards, currentQuestion]);

  // Sync native <dialog> modal state with zoomedCard
  useEffect(() => {
    const dialog = zoomDialogRef.current;
    if (!dialog) return;

    if (zoomedCard) {
      if (!dialog.open) {
        dialog.showModal();
      }
    } else if (dialog.open) {
      dialog.close();
    }
  }, [zoomedCard]);

  // Reset timer and zoom on question change
  useEffect(() => {
    setTimeLeft(timerSeconds);
    setStartTime(Date.now());
    setSelectedOptionId(null);
    setIsAnswerSubmitted(false);
    setZoomedCard(null);
  }, [currentIndex, timerSeconds]);

  // Audio cues
  const playSound = useCallback((isCorrect: boolean) => {
    if (!soundEnabled) return;
    try {
      const ctx = new (window.AudioContext || (window as any).webkitAudioContext)();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.connect(gain);
      gain.connect(ctx.destination);

      if (isCorrect) {
        osc.frequency.setValueAtTime(587.33, ctx.currentTime);
        osc.frequency.setValueAtTime(739.99, ctx.currentTime + 0.08);
        osc.frequency.setValueAtTime(880.00, ctx.currentTime + 0.16);
        gain.gain.setValueAtTime(0.15, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.35);
        osc.start(ctx.currentTime);
        osc.stop(ctx.currentTime + 0.35);
      } else {
        osc.frequency.setValueAtTime(220, ctx.currentTime);
        osc.frequency.setValueAtTime(174.61, ctx.currentTime + 0.1);
        gain.gain.setValueAtTime(0.15, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.25);
        osc.start(ctx.currentTime);
        osc.stop(ctx.currentTime + 0.25);
      }
    } catch {
      // Ignore audio errors on restricted environments
    }
  }, [soundEnabled]);

  const handleSelectOption = useCallback((optionId: string) => {
    if (isAnswerSubmitted || !currentQuestion) return;

    const timeSpentMs = Date.now() - startTime;
    const isCorrect = optionId === currentQuestion.correctAnswer;

    setSelectedOptionId(optionId);
    setIsAnswerSubmitted(true);

    if (isCorrect) {
      setCurrentStreak(prev => prev + 1);
    } else {
      setCurrentStreak(0);
    }

    playSound(isCorrect);

    setAnswers(prev => ({
      ...prev,
      [currentQuestion.id]: {
        questionId: currentQuestion.id,
        selectedAnswer: optionId,
        isCorrect,
        timeSpentMs,
      },
    }));
  }, [isAnswerSubmitted, startTime, currentQuestion, playSound]);

  // Timer countdown
  useEffect(() => {
    if (timerSeconds <= 0 || isAnswerSubmitted) return;

    const interval = setInterval(() => {
      setTimeLeft(prev => {
        if (prev <= 1) {
          clearInterval(interval);
          if (!isAnswerSubmitted) {
            handleSelectOption('TIMEOUT');
          }
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(interval);
  }, [timerSeconds, isAnswerSubmitted, handleSelectOption]);

  const handleNext = useCallback(() => {
    if (isLastQuestion) {
      const totalScore = Object.values(answers).filter(a => a.isCorrect).length;
      const percentage = totalQuestions > 0 ? Math.round((totalScore / totalQuestions) * 100) : 0;
      const totalTimeSpent = Math.round((Date.now() - quizStartTime) / 1000);

      const result: QuizResult = {
        id: `quiz_${Date.now()}`,
        setCode,
        setName,
        date: new Date().toISOString(),
        score: totalScore,
        totalQuestions,
        percentage,
        timeSpentSeconds: totalTimeSpent,
        questions,
        answers,
      };

      onFinishQuiz(result);
    } else {
      setCurrentIndex(prev => prev + 1);
    }
  }, [isLastQuestion, answers, totalQuestions, quizStartTime, setCode, setName, questions, onFinishQuiz]);

  // Keyboard shortcuts (ignored while zoom dialog is open)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (zoomedCard || !currentQuestion) return;
      if (isAnswerSubmitted) {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          handleNext();
        }
      } else if (['1', '2', '3', '4'].includes(e.key)) {
        const index = parseInt(e.key, 10) - 1;
        if (currentQuestion.options && currentQuestion.options[index]) {
          handleSelectOption(currentQuestion.options[index].id);
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isAnswerSubmitted, currentQuestion, handleSelectOption, handleNext, zoomedCard]);

  if (!currentQuestion) {
    return (
      <div className="max-w-xl mx-auto py-12 px-4 text-center space-y-4">
        <p className="text-sm font-semibold text-slate-600 dark:text-slate-300">
          No quiz questions could be generated for the selected filters.
        </p>
        <button
          type="button"
          onClick={onExitQuiz}
          className="px-4 py-2 rounded-xl bg-violet-600 text-white text-xs font-bold cursor-pointer"
        >
          Back to Quiz Setup
        </button>
      </div>
    );
  }

  const currentAnswer = answers[currentQuestion.id];
  const isCorrect = currentAnswer?.isCorrect;

  // Determine whether the zoomed card's name or mana cost must stay redacted in the zoom dialog header
  const isZoomingMaskedQuestionCard = Boolean(
    zoomedCard &&
    zoomedCard.card.id === currentQuestion.card.id &&
    !isAnswerSubmitted &&
    currentQuestion.obfuscation.target !== 'none'
  );
  const isZoomNameHidden = Boolean(
    isZoomingMaskedQuestionCard &&
    (currentQuestion.obfuscation.target === 'name_and_cost' || currentQuestion.obfuscation.target === 'art_only')
  );
  const isZoomManaHidden = Boolean(
    isZoomingMaskedQuestionCard &&
    (currentQuestion.obfuscation.target === 'mana_cost' ||
      currentQuestion.obfuscation.target === 'name_and_cost' ||
      currentQuestion.obfuscation.target === 'art_only')
  );

  const isOutsideDialog = (e: React.PointerEvent<HTMLDialogElement>, dialog: HTMLDialogElement) => {
    const r = dialog.getBoundingClientRect();
    return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
  };

  return (
    <div className="max-w-[1440px] mx-auto py-4 px-3 sm:px-6 space-y-4 animate-in fade-in duration-200">
      {/* Top Header Bar: Progress, Timer, Audio & Exit */}
      <div className="flex items-center justify-between gap-3 p-3 sm:p-4 rounded-2xl bg-white dark:bg-[#121316] border border-slate-200 dark:border-slate-800/80 shadow-xs">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onExitQuiz}
            className="text-xs font-semibold text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white transition-colors cursor-pointer"
          >
            ← Exit Quiz
          </button>
          <div className="h-4 w-px bg-slate-200 dark:bg-slate-800" />
          <div className="flex items-center gap-2">
            <span className="text-xs font-mono font-bold text-violet-700 dark:text-cyan-300">
              Q{currentIndex + 1}/{totalQuestions}
            </span>
            <div className="w-24 sm:w-32 h-2 rounded-full bg-slate-100 dark:bg-[#17181c] overflow-hidden border border-slate-200 dark:border-slate-800">
              <div
                className="h-full bg-gradient-to-r from-violet-600 to-cyan-500 transition-all duration-300"
                style={{ width: `${((currentIndex + 1) / totalQuestions) * 100}%` }}
              />
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          {/* Timer */}
          {timerSeconds > 0 && (
            <div
              className={`flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-mono font-bold border ${
                timeLeft <= 5
                  ? 'bg-rose-100 text-rose-700 border-rose-300 dark:bg-rose-500/20 dark:text-rose-400 dark:border-rose-500/50'
                  : 'bg-slate-100 dark:bg-[#17181c] text-violet-700 dark:text-cyan-300 border-slate-200 dark:border-slate-800'
              }`}
            >
              <Clock className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{timeLeft}s</span>
            </div>
          )}

          {/* Streak */}
          {currentStreak > 1 && (
            <div className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-100 text-amber-800 dark:bg-amber-500/15 border border-amber-300 dark:border-amber-500/30 dark:text-amber-300 text-xs font-bold">
              <Flame className="w-3.5 h-3.5 fill-amber-500 text-amber-500" aria-hidden="true" />
              <span>{currentStreak} Streak</span>
            </div>
          )}

          {/* Sound Toggle */}
          <button
            type="button"
            onClick={() => setSoundEnabled(!soundEnabled)}
            className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white bg-slate-100 dark:bg-[#17181c] border border-slate-200 dark:border-slate-800 transition-colors cursor-pointer"
            title={soundEnabled ? 'Mute Audio Cues' : 'Unmute Audio Cues'}
            aria-label={soundEnabled ? 'Mute Audio Cues' : 'Unmute Audio Cues'}
          >
            {soundEnabled ? <Volume2 className="w-4 h-4 text-violet-600 dark:text-cyan-400" aria-hidden="true" /> : <VolumeX className="w-4 h-4 text-slate-400" aria-hidden="true" />}
          </button>
        </div>
      </div>

      {/* Main Split Grid: Card Arena (Left) vs Question & Options (Right) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Column: Card Visual Arena */}
        <div className={`${isHeadToHead || isPackChoice ? 'lg:col-span-6' : 'lg:col-span-5'} flex flex-col items-center justify-center space-y-3 min-w-0`}>
          {isPackChoice && currentQuestion.packCards ? (
            /* 4-Card Pack / Quadrant Choice Grid (Shows all 4 choices cleanly, never spoiling the winner) */
            <div className="w-full bg-white dark:bg-[#121316] border border-slate-200 dark:border-slate-800/80 rounded-2xl p-2.5 sm:p-4 shadow-xs space-y-2.5 sm:space-y-3">
              <div className="flex items-center justify-between px-1 gap-2 flex-wrap">
                <span className="text-xs font-mono font-bold text-violet-700 dark:text-cyan-300 uppercase tracking-wider flex items-center gap-1.5">
                  <Layers className="w-3.5 h-3.5 text-amber-500" aria-hidden="true" />
                  {currentQuestion.category === 'p1p1_pick' ? 'Draft Pack Choices (4 Cards)' : 'Candidate Cards (4 Choices)'}
                </span>
                <span className="text-[11px] text-slate-500 dark:text-slate-400">Tap card to pick • Zoom to inspect</span>
              </div>

              <div className="grid grid-cols-2 gap-2 sm:gap-3 w-full">
                {currentQuestion.packCards.map((packCard, idx) => {
                  const matchingOption = currentQuestion.options.find(o => o.id === packCard.id);
                  const isCardSelected = selectedOptionId === packCard.id;
                  const isCardCorrect = packCard.id === currentQuestion.correctAnswer;

                  let cardFrameStyle = 'bg-slate-50/70 dark:bg-[#17181c]/70 border-slate-200 dark:border-slate-800 hover:border-violet-400 dark:hover:border-cyan-400/60';
                  if (isAnswerSubmitted) {
                    if (isCardCorrect) {
                      cardFrameStyle = 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-500 ring-2 ring-emerald-400/70';
                    } else if (isCardSelected) {
                      cardFrameStyle = 'bg-rose-50 dark:bg-rose-950/40 border-rose-500 ring-2 ring-rose-500/70';
                    } else {
                      cardFrameStyle = 'bg-slate-50/40 dark:bg-[#17181c]/30 border-slate-200/70 dark:border-slate-800/60 opacity-65';
                    }
                  } else if (isCardSelected) {
                    cardFrameStyle = 'bg-violet-100 dark:bg-violet-950/60 border-violet-500 ring-2 ring-violet-500';
                  }

                  return (
                    <div
                      key={packCard.id}
                      className={`flex flex-col items-center p-1.5 sm:p-2 rounded-2xl border transition-all relative select-none min-w-0 ${cardFrameStyle}`}
                    >
                      <div className="flex items-center justify-between w-full mb-1.5 px-0.5 gap-1">
                        <span className="text-[10px] sm:text-xs font-mono font-bold text-violet-700 dark:text-cyan-300 bg-white dark:bg-[#121316] px-1.5 py-0.5 rounded border border-slate-200 dark:border-slate-800 shrink-0">
                          #{idx + 1}
                        </span>
                        {isAnswerSubmitted && matchingOption?.revealNote && (
                          <span className={`text-[10px] font-mono font-bold px-1.5 py-0.5 rounded truncate ${
                            isCardCorrect
                              ? 'bg-emerald-100 dark:bg-emerald-900/70 text-emerald-800 dark:text-emerald-200'
                              : 'bg-slate-200/80 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                          }`}>
                            {matchingOption.revealNote}
                          </span>
                        )}
                        <button
                          type="button"
                          onClick={() => setZoomedCard({ card: packCard, label: `Option #${idx + 1}`, optionId: packCard.id })}
                          className="px-1.5 py-0.5 rounded-md text-[10px] font-semibold bg-white dark:bg-[#121316] hover:bg-violet-100 dark:hover:bg-violet-900/60 text-slate-600 dark:text-cyan-300 border border-slate-200 dark:border-slate-800 flex items-center gap-1 transition-all cursor-pointer shrink-0"
                          title={`Enlarge ${packCard.name} without choosing`}
                          aria-label={`Zoom ${packCard.name}`}
                        >
                          <ZoomIn className="w-3 h-3 text-violet-600 dark:text-cyan-400" aria-hidden="true" />
                          <span className="hidden sm:inline">Zoom</span>
                        </button>
                      </div>

                      <button
                        type="button"
                        disabled={isAnswerSubmitted}
                        onClick={() => handleSelectOption(packCard.id)}
                        className="w-full flex justify-center cursor-pointer disabled:cursor-default focus-visible:outline-2 focus-visible:outline-violet-500 rounded-xl"
                        aria-label={`Choose Option ${idx + 1}: ${packCard.name}`}
                      >
                        <CardObfuscator
                          card={packCard}
                          obfuscation={{ target: 'none', style: 'blur', isRevealed: isAnswerSubmitted }}
                          size="sm"
                          showSublabel={false}
                        />
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          ) : isHeadToHead && currentQuestion.comparisonCard ? (
            /* 17Lands Duel Arena (2 Cards Side-by-Side) */
            <div className="w-full bg-white dark:bg-[#121316] border border-slate-200 dark:border-slate-800/80 rounded-2xl p-2 sm:p-4 shadow-xs space-y-2.5 sm:space-y-3">
              <div className="flex items-center justify-between px-1 gap-2 flex-wrap">
                <span className="text-xs font-mono font-bold text-violet-700 dark:text-cyan-300 uppercase tracking-wider flex items-center gap-1.5">
                  <Swords className="w-3.5 h-3.5 text-amber-500" aria-hidden="true" />
                  17Lands Head-to-Head Duel
                </span>
                <span className="text-[11px] text-slate-500 dark:text-slate-400">Tap card to pick • Zoom to inspect</span>
              </div>

              <div className="flex flex-row items-center justify-center gap-1.5 sm:gap-4 w-full">
                {[
                  { card: currentQuestion.card, label: 'Option A (1)', shortLabel: 'Option A' },
                  { card: currentQuestion.comparisonCard, label: 'Option B (2)', shortLabel: 'Option B' },
                ].map((duelItem, dIdx) => {
                  const matchingOption = currentQuestion.options.find(o => o.id === duelItem.card.id);
                  const isCardSelected = selectedOptionId === duelItem.card.id;
                  const isCardCorrect = duelItem.card.id === currentQuestion.correctAnswer;

                  let duelStyle = 'hover:bg-slate-100 dark:hover:bg-[#1c1d22]';
                  if (isAnswerSubmitted) {
                    if (isCardCorrect) {
                      duelStyle = 'bg-emerald-50 dark:bg-emerald-950/40 ring-2 ring-emerald-500';
                    } else if (isCardSelected) {
                      duelStyle = 'bg-rose-50 dark:bg-rose-950/40 ring-2 ring-rose-500';
                    } else {
                      duelStyle = 'opacity-70';
                    }
                  } else if (isCardSelected) {
                    duelStyle = 'bg-violet-100 dark:bg-violet-950/60 ring-2 ring-violet-500 dark:ring-cyan-400';
                  }

                  return (
                    <React.Fragment key={duelItem.card.id}>
                      {dIdx === 1 && (
                        <div className="shrink-0 hidden sm:flex flex-col items-center justify-center px-0.5">
                          <div className="w-7 h-7 rounded-full bg-slate-100 dark:bg-[#1c1d22] border border-slate-300 dark:border-cyan-400/50 text-slate-800 dark:text-cyan-200 font-bold text-xs flex items-center justify-center font-mono shadow-xs">
                            VS
                          </div>
                        </div>
                      )}

                      <div className={`flex flex-col items-center transition-all p-1 sm:p-2 rounded-2xl relative select-none flex-1 min-w-0 sm:max-w-[215px] ${duelStyle}`}>
                        <div className="flex items-center justify-between w-full mb-1.5 px-0.5 gap-1">
                          <span className="text-[10px] sm:text-xs font-mono font-bold text-violet-700 dark:text-cyan-300 bg-slate-100 dark:bg-[#17181c] px-1.5 sm:px-2 py-0.5 rounded border border-slate-200 dark:border-slate-800">
                            {duelItem.label}
                          </span>
                          <button
                            type="button"
                            onClick={() => setZoomedCard({ card: duelItem.card, label: duelItem.shortLabel, optionId: duelItem.card.id })}
                            className="px-1.5 sm:px-2 py-0.5 rounded-md text-[10px] sm:text-[11px] font-semibold bg-slate-100 dark:bg-[#17181c] hover:bg-violet-100 dark:hover:bg-violet-900/60 text-slate-600 dark:text-cyan-300 border border-slate-200 dark:border-slate-800/80 flex items-center gap-1 transition-all cursor-pointer shadow-xs"
                            title={`Enlarge ${duelItem.shortLabel} without choosing`}
                            aria-label={`Zoom ${duelItem.card.name}`}
                          >
                            <ZoomIn className="w-3 h-3 text-violet-600 dark:text-cyan-400" aria-hidden="true" />
                            <span>Zoom</span>
                          </button>
                        </div>

                        <button
                          type="button"
                          disabled={isAnswerSubmitted}
                          onClick={() => handleSelectOption(duelItem.card.id)}
                          className="w-full flex justify-center cursor-pointer disabled:cursor-default focus-visible:outline-2 focus-visible:outline-violet-500 rounded-xl"
                          aria-label={`Choose ${duelItem.shortLabel}: ${duelItem.card.name}`}
                        >
                          <CardObfuscator
                            card={duelItem.card}
                            obfuscation={{ target: 'none', style: 'blur', isRevealed: isAnswerSubmitted }}
                            size="sm"
                          />
                        </button>

                        {isAnswerSubmitted && matchingOption?.revealNote && (
                          <span className={`mt-1.5 text-xs font-mono font-bold px-2.5 py-0.5 rounded-full border ${
                            isCardCorrect
                              ? 'bg-emerald-100 dark:bg-emerald-950/80 text-emerald-800 dark:text-emerald-200 border-emerald-400/60'
                              : 'bg-slate-100 dark:bg-[#17181c] text-slate-600 dark:text-slate-300 border-slate-300 dark:border-slate-700'
                          }`}>
                            {matchingOption.revealNote}
                          </span>
                        )}
                      </div>
                    </React.Fragment>
                  );
                })}
              </div>
            </div>
          ) : isCardConcealedBeforeAnswer ? (
            /* Open Mana Threat Concealed Card-Back (Prevents leaking art/text before answering) */
            <div className="flex flex-col items-center w-full">
              <div
                style={{ aspectRatio: '63 / 88' }}
                className="w-full max-w-[270px] sm:max-w-[305px] rounded-[18px] border-2 border-violet-500/50 dark:border-cyan-500/40 bg-gradient-to-br from-slate-900 via-[#151726] to-slate-950 shadow-xl p-6 flex flex-col items-center justify-center text-center space-y-5 relative overflow-hidden"
              >
                <div className="p-3.5 rounded-2xl bg-violet-500/15 border border-violet-400/30 text-cyan-300">
                  <EyeOff className="w-7 h-7" aria-hidden="true" />
                </div>

                <div className="space-y-1.5">
                  <span className="text-[11px] font-mono font-bold uppercase tracking-widest text-cyan-300">
                    Opponent Open Mana
                  </span>
                  {currentQuestion.manaFilterHint && (
                    <div className="flex items-center justify-center py-2">
                      <ManaCostRenderer manaCost={currentQuestion.manaFilterHint} size="md" />
                    </div>
                  )}
                </div>

                <p className="text-xs text-slate-300 leading-relaxed max-w-[220px]">
                  Card image & rules text are concealed until you lock in your answer.
                </p>

                <span className="text-[10px] font-mono uppercase tracking-wider px-2.5 py-1 rounded-full bg-white/5 border border-white/10 text-slate-400">
                  {setCode.toUpperCase()} Format Recall
                </span>
              </div>
            </div>
          ) : (
            /* Single Card Arena */
            <div className="flex flex-col items-center w-full">
              <div className="relative group w-full flex flex-col items-center">
                <CardObfuscator
                  card={currentQuestion.card}
                  obfuscation={{
                    ...currentQuestion.obfuscation,
                    isRevealed: isAnswerSubmitted,
                  }}
                  size="lg"
                />
                <button
                  type="button"
                  onClick={() => setZoomedCard({ card: currentQuestion.card })}
                  className="mt-2 px-3 py-1.5 rounded-xl text-xs font-semibold bg-white dark:bg-[#17181c] hover:bg-slate-100 dark:hover:bg-[#1f2026] text-violet-700 dark:text-cyan-300 border border-slate-200 dark:border-violet-500/40 flex items-center gap-1.5 shadow-xs transition-all cursor-pointer"
                  title="View card larger"
                >
                  <ZoomIn className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>View Larger</span>
                </button>
              </div>
            </div>
          )}

          {/* Category Tag */}
          <span className="px-3 py-1 rounded-full bg-white dark:bg-[#121316] border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 font-mono text-xs shadow-xs">
            {currentQuestion.title}
          </span>
        </div>

        {/* Right Column: Question Prompt, Options & Feedback */}
        <div className={`${isHeadToHead || isPackChoice ? 'lg:col-span-6' : 'lg:col-span-7'} space-y-4 min-w-0`}>
          {/* Question Prompt Card */}
          <div className="p-5 sm:p-6 rounded-2xl bg-white dark:bg-[#121316] border border-slate-200 dark:border-slate-800/80 space-y-3 shadow-xs">
            <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white font-heading leading-snug">
              {currentQuestion.prompt}
            </h2>
            <div className="p-3 rounded-xl bg-slate-50 dark:bg-[#17181c] border border-slate-200 dark:border-slate-800 text-xs text-slate-700 dark:text-slate-300 flex items-start gap-2.5">
              <Lightbulb className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" aria-hidden="true" />
              <p className="leading-relaxed">{currentQuestion.tacticalContext}</p>
            </div>
          </div>

          {/* Multiple Choice Options (Zero nested <button> elements!) */}
          <div className="space-y-2">
            {currentQuestion.options?.map((option, idx) => {
              const isSelected = selectedOptionId === option.id;
              const isOptionCorrect = option.id === currentQuestion.correctAnswer;
              const optionCard = allowOptionCardZoom ? cardMap[option.id] : undefined;
              const isPureManaCostOption = Boolean(option.manaCost && option.label === option.manaCost);

              let buttonStyle = 'bg-white dark:bg-[#121316] hover:bg-slate-50 dark:hover:bg-[#10163b] border-slate-200 dark:border-slate-800 text-slate-800 dark:text-slate-200';

              if (isAnswerSubmitted) {
                if (isOptionCorrect) {
                  buttonStyle = 'bg-emerald-50 text-emerald-950 border-emerald-500 dark:bg-emerald-950/40 dark:border-emerald-400 dark:text-emerald-100 ring-1 ring-emerald-400';
                } else if (isSelected && !isOptionCorrect) {
                  buttonStyle = 'bg-rose-50 text-rose-950 border-rose-500 dark:bg-rose-950/40 dark:border-rose-500 dark:text-rose-200 ring-1 ring-rose-500';
                } else {
                  buttonStyle = 'bg-slate-50 dark:bg-[#17181c]/30 border-slate-200 dark:border-slate-900 text-slate-400 dark:text-slate-500 opacity-65';
                }
              }

              return (
                <div key={option.id} className="flex items-stretch gap-1.5">
                  <button
                    type="button"
                    disabled={isAnswerSubmitted}
                    onClick={() => handleSelectOption(option.id)}
                    className={`flex-1 min-w-0 p-3.5 rounded-xl border text-left transition-all flex items-center justify-between gap-3 cursor-pointer disabled:cursor-default select-none shadow-xs ${buttonStyle}`}
                  >
                    <div className="flex items-center gap-3 overflow-hidden min-w-0 flex-1">
                      <span className="w-6 h-6 rounded-lg bg-slate-100 dark:bg-[#17181c] border border-slate-200 dark:border-slate-800 font-mono text-xs font-bold text-violet-700 dark:text-cyan-300 flex items-center justify-center shrink-0">
                        {idx + 1}
                      </span>
                      <div className="overflow-hidden min-w-0 flex-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          {isPureManaCostOption ? (
                            <span aria-label={`Mana cost ${option.manaCost}`} className="inline-flex items-center">
                              <ManaCostRenderer manaCost={option.manaCost} size="sm" />
                            </span>
                          ) : (
                            <>
                              <span className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white leading-snug">
                                {option.label}
                              </span>
                              {option.manaCost && (
                                <ManaCostRenderer manaCost={option.manaCost} size="xs" />
                              )}
                            </>
                          )}
                        </div>
                        {option.description && (
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 line-clamp-2 mt-0.5">
                            {option.description}
                          </p>
                        )}
                        {isAnswerSubmitted && option.revealNote && (
                          <p className={`text-[11px] font-mono font-semibold mt-1 leading-snug ${
                            isOptionCorrect
                              ? 'text-emerald-700 dark:text-emerald-300'
                              : 'text-slate-600 dark:text-slate-400'
                          }`}>
                            {option.revealNote}
                          </p>
                        )}
                      </div>
                    </div>

                    {isAnswerSubmitted && (
                      <div className="shrink-0">
                        {isOptionCorrect ? (
                          <CheckCircle2 className="w-5 h-5 text-emerald-500 dark:text-emerald-400" aria-hidden="true" />
                        ) : isSelected ? (
                          <XCircle className="w-5 h-5 text-rose-500 dark:text-rose-400" aria-hidden="true" />
                        ) : null}
                      </div>
                    )}
                  </button>

                  {optionCard && (
                    <button
                      type="button"
                      onClick={() => setZoomedCard({ card: optionCard, label: option.label, optionId: option.id })}
                      className="px-2.5 rounded-xl bg-white dark:bg-[#121316] hover:bg-slate-100 dark:hover:bg-[#17181c] border border-slate-200 dark:border-slate-800 text-slate-500 hover:text-violet-600 dark:hover:text-cyan-300 transition-colors cursor-pointer shrink-0 flex items-center justify-center shadow-xs"
                      title={`Enlarge "${option.label}" without choosing`}
                      aria-label={`Enlarge ${option.label}`}
                    >
                      <ZoomIn className="w-4 h-4" aria-hidden="true" />
                    </button>
                  )}
                </div>
              );
            })}
          </div>

          {/* Feedback Card & Primary NEXT QUESTION Action */}
          {isAnswerSubmitted && (
            <div
              className={`p-5 rounded-2xl border space-y-3.5 animate-in fade-in duration-200 shadow-sm ${
                isCorrect
                  ? 'bg-emerald-50 border-emerald-300 dark:bg-emerald-950/25 dark:border-emerald-500/40'
                  : 'bg-rose-50 border-rose-300 dark:bg-rose-950/25 dark:border-rose-500/40'
              }`}
            >
              <div className="flex items-center gap-2">
                {isCorrect ? (
                  <>
                    <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                    <span className="text-sm font-bold text-emerald-800 dark:text-emerald-200">
                      Correct Evaluation! +25 Draft XP
                    </span>
                  </>
                ) : (
                  <>
                    <XCircle className="w-5 h-5 text-rose-600 dark:text-rose-400" aria-hidden="true" />
                    <span className="text-sm font-bold text-rose-800 dark:text-rose-200">
                      Incorrect — Logged in Missed Practice Deck
                    </span>
                  </>
                )}
              </div>

              <div className="p-3 rounded-xl bg-white dark:bg-[#17181c] border border-slate-200 dark:border-slate-800 text-xs text-slate-800 dark:text-slate-300">
                <p className="leading-relaxed font-sans">{currentQuestion.explanation}</p>
              </div>

              {/* HIGH CONTRAST NEXT ACTION BUTTON */}
              <button
                type="button"
                onClick={handleNext}
                className="w-full py-3.5 px-6 rounded-xl bg-violet-600 hover:bg-violet-500 active:bg-violet-700 text-white font-black text-sm uppercase tracking-wider font-heading transition-all shadow-md flex items-center justify-center gap-2 cursor-pointer border border-violet-400/50"
              >
                <span>{isLastQuestion ? 'Finish Quiz & View Results' : 'Next Question'}</span>
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
                <span className="text-[10px] font-mono opacity-80">(Enter)</span>
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Native Modal Dialog for Card Zoom Inspection (Redacts masked fields to prevent leaks) */}
      <dialog
        ref={zoomDialogRef}
        aria-labelledby="quiz-zoom-dialog-title"
        {...({ closedby: 'any' } as any)}
        onClose={() => {
          if (zoomDialogRef.current) {
            zoomDialogRef.current.returnValue = '';
          }
          setZoomedCard(null);
        }}
        onPointerDown={(e) => {
          if (!('closedBy' in HTMLDialogElement.prototype) && zoomDialogRef.current) {
            pressedOutsideRef.current = isOutsideDialog(e, zoomDialogRef.current);
          }
        }}
        onPointerUp={(e) => {
          if (!('closedBy' in HTMLDialogElement.prototype) && zoomDialogRef.current) {
            if (pressedOutsideRef.current && isOutsideDialog(e, zoomDialogRef.current)) {
              zoomDialogRef.current.close();
            }
            pressedOutsideRef.current = false;
          }
        }}
        className="m-auto p-0 bg-transparent border-0 max-w-md sm:max-w-lg w-[calc(100%-1rem)] max-h-[94dvh] overflow-visible backdrop:bg-black/85 backdrop:backdrop-blur-md"
      >
        {zoomedCard && (
          <div className="w-full max-h-[94dvh] overflow-y-auto bg-white dark:bg-[#17181c] border border-slate-200 dark:border-slate-800 rounded-3xl p-3 sm:p-6 shadow-2xl space-y-3 sm:space-y-4 flex flex-col items-center select-none">
            {/* Header: Redacts card name & mana cost when masked */}
            <div className="w-full flex items-center justify-between gap-3 pb-3 border-b border-slate-200 dark:border-slate-800">
              <div className="flex items-center gap-2 overflow-hidden min-w-0">
                <div className="p-1.5 rounded-xl bg-violet-100 dark:bg-violet-950 text-violet-600 dark:text-cyan-400 shrink-0">
                  <ZoomIn className="w-4 h-4" aria-hidden="true" />
                </div>
                <div className="truncate">
                  <div className="flex items-center gap-2">
                    <h1 id="quiz-zoom-dialog-title" className="text-sm sm:text-base font-black text-slate-900 dark:text-white truncate font-heading">
                      {isZoomNameHidden ? 'Concealed Card' : zoomedCard.card.name}
                    </h1>
                    {zoomedCard.label && !isZoomNameHidden && (
                      <span className="text-[11px] font-mono font-bold px-2 py-0.5 rounded-md bg-violet-100 dark:bg-violet-950/90 text-violet-700 dark:text-cyan-300 border border-violet-200 dark:border-violet-800 shrink-0">
                        {zoomedCard.label}
                      </span>
                    )}
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono flex items-center gap-1.5">
                    <span className="uppercase font-bold text-violet-600 dark:text-cyan-300">{zoomedCard.card.set}</span>
                    <span>•</span>
                    <span className="capitalize">{zoomedCard.card.rarity}</span>
                    {!isZoomManaHidden && zoomedCard.card.mana_cost && (
                      <>
                        <span>•</span>
                        <ManaCostRenderer manaCost={zoomedCard.card.mana_cost} size="xs" />
                      </>
                    )}
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setZoomedCard(null)}
                className="p-1.5 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 hover:text-slate-900 dark:hover:text-white transition-colors cursor-pointer shrink-0"
                title="Close zoom view (Esc)"
                aria-label="Close card preview"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>

            {/* Enlarged Card Image Arena (Respects active question masking) */}
            <div className="flex flex-col items-center justify-center my-1 w-full">
              <CardObfuscator
                card={zoomedCard.card}
                obfuscation={
                  zoomedCard.card.id === currentQuestion.card.id
                    ? { ...currentQuestion.obfuscation, isRevealed: isAnswerSubmitted }
                    : { target: 'none', style: 'blur', isRevealed: isAnswerSubmitted }
                }
                size="2xl"
              />
            </div>

            {/* Footer Navigation & Choice Actions */}
            <div className="w-full flex items-center justify-between gap-3 pt-3 border-t border-slate-200 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setZoomedCard(null)}
                className="px-4 py-2 rounded-xl text-xs font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
              >
                Close (Keep Thinking)
              </button>

              {zoomedCard.optionId && !isAnswerSubmitted ? (
                <button
                  type="button"
                  onClick={() => {
                    handleSelectOption(zoomedCard.optionId!);
                    setZoomedCard(null);
                  }}
                  className="px-4 py-2 rounded-xl text-xs font-bold bg-violet-600 hover:bg-violet-500 active:bg-violet-700 text-white shadow-md flex items-center gap-1.5 transition-all cursor-pointer"
                >
                  <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                  <span>Choose as Answer</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setZoomedCard(null)}
                  className="px-4 py-2 rounded-xl text-xs font-bold bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors cursor-pointer"
                >
                  Close
                </button>
              )}
            </div>
          </div>
        )}
      </dialog>
    </div>
  );
};

export default QuizActive;
