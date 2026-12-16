import React, { useState, useEffect, useCallback, useRef } from 'react';
import { Card, QuestionCategory, QuizOption, QuizQuestion, QuizResult, QuizSettings, SetInfo, SeventeenLandsSetData, UserCardEvaluation, UserArchetypeEvaluation, UserColorEvaluation, UserProfileStats, UserAccount } from './types/mtg';
import { fetchCardsForSet, fetchAllSets, POPULAR_LIMITED_SETS, deduplicateCards } from './services/scryfall';
import { fetch17LandsSetData, is17LandsEligibleForSet, getPreloaded17LandsData, get17LandsCardRating, canQuery17Lands, getSetDraftStatus } from './services/seventeenLands';
import { loadProRatingsForSet } from './services/lsvRatings';
import { loadSetArchetypes } from './services/wotcArchetypes';
import { loadUserStats, loadUserEvaluations, saveUserEvaluation, deleteUserEvaluation, clearUserEvaluationsForSet, loadUserArchetypeEvaluations, saveUserArchetypeEvaluation, deleteUserArchetypeEvaluation, clearUserArchetypeEvaluationsForSet, loadUserColorEvaluations, saveUserColorEvaluation, deleteUserColorEvaluation, clearUserColorEvaluationsForSet, recordQuizCompletion, defaultStats, normalizeUserProfileStats, getLastSelectedSetCode, saveLastSelectedSetCode, getActiveUser, setActiveUser, clearActiveUser, getBlindGradingForSet, setBlindGradingForSet, hasSeenWelcomeTour } from './services/storage';

import { generateQuiz } from './services/quizGenerator';
import { supabase, isSupabaseConfigured } from './services/supabase';
import { supabaseUserToUserAccount } from './services/auth';
import { pullRemoteUserData, migrateLocalDataToCloud } from './services/cloudSync';
import { isCloudUUID, isProdEnvironment } from './services/environment';
import { checkIsAdmin } from './services/admin';
import { trackFeature, trackLogin, KNOWN_FEATURES } from './services/telemetry';

// Components
import { Navbar, ActiveTab } from './components/Navbar';
import { SetSelectorModal } from './components/SetSelectorModal';
import { AuthModal } from './components/Auth/AuthModal';
import { LoginGate } from './components/Auth/LoginGate';
import { AdminDashboard } from './components/Admin/AdminDashboard';
import { AdminAccessDenied } from './components/Admin/AdminAccessDenied';
import { WelcomeTourModal } from './components/UI/WelcomeTourModal';
import { EmptySetPlaceholder } from './components/UI/EmptySetPlaceholder';
import { QuizSetup } from './components/Quiz/QuizSetup';
import { QuizActive } from './components/Quiz/QuizActive';
import { QuizSummary } from './components/Quiz/QuizSummary';
import { DraftDrillsHub } from './components/Draft/DraftDrillsHub';
import { EvaluationHub } from './components/Evaluation/EvaluationHub';
import { ExportGradesModal } from './components/Evaluation/ExportGradesModal';
import { StatsDashboard } from './components/Stats/StatsDashboard';
import { ThreatMatrixView } from './components/Explorer/ThreatMatrixView';
import { QuickRateModal } from './components/Evaluation/QuickRateModal';
import { SimilarCardsModal } from './components/Evaluation/SimilarCardsModal';
import { SharedGradesView } from './components/Shared/SharedGradesView';
import { parseAppUrlParams, updateAppUrlParams } from './services/urlParams';
import { Brain, Flame, Layers, ShieldAlert } from 'lucide-react';
import { PlaneswalkerSymbol } from './components/UI/PlaneswalkerSymbol';
import { SetBadge, SetSymbol } from './components/UI/SetSymbol';
import { LegalModal, LegalDocType } from './components/Legal/LegalModal';
import { ContextualTourProvider } from './context/ContextualTourContext';
import { ContextualTourTooltip } from './components/UI/ContextualTourTooltip';
import { MobileBottomNav } from './components/UI/MobileBottomNav';
import { ErrorBoundary } from './components/UI/ErrorBoundary';

const AppContent: React.FC = () => {
  // Navigation & Modal State (Parsed from URL query parameters)
  const [activeTab, setActiveTab] = useState<ActiveTab>(() => {
    const params = parseAppUrlParams();
    return params.tab || 'evaluation';
  });
  const [quizSubTab, setQuizSubTab] = useState<'take' | 'draft' | 'threats' | 'stats'>(() => {
    const params = parseAppUrlParams();
    return params.quiz_subtab || 'take';
  });
  const [isSetSelectorOpen, setIsSetSelectorOpen] = useState<boolean>(() => {
    const params = parseAppUrlParams();
    const savedCode = getLastSelectedSetCode();
    return !params.set && !savedCode;
  });
  const [isAuthModalOpen, setIsAuthModalOpen] = useState<boolean>(false);
  const [isWelcomeTourOpen, setIsWelcomeTourOpen] = useState<boolean>(false);
  const [isGlobalExportModalOpen, setIsGlobalExportModalOpen] = useState<boolean>(false);
  const [shareId, setShareId] = useState<string | null>(() => {
    const params = parseAppUrlParams();
    return params.share || null;
  });
  const [legalDoc, setLegalDoc] = useState<LegalDocType | null>(() => {
    if (typeof window === 'undefined') return null;
    const path = window.location.pathname.toLowerCase();
    if (path === '/privacy' || path.startsWith('/privacy')) return 'privacy';
    if (path === '/terms' || path.startsWith('/terms')) return 'terms';
    return null;
  });

  const isProd = isProdEnvironment();

  // User Accounts State (Nullable when unauthenticated - Mandatory sign-in, No Guest Mode)
  const [currentUser, setCurrentUser] = useState<UserAccount | null>(null);
  const [isAdmin, setIsAdmin] = useState<boolean>(false);
  const [isAuthInitializing, setIsAuthInitializing] = useState<boolean>(() => isSupabaseConfigured());

  // Check administrator permissions whenever currentUser changes
  useEffect(() => {
    checkIsAdmin(currentUser).then((res) => setIsAdmin(res));
  }, [currentUser]);

  // Set & Cards State: Only set if specified in URL or previously saved by user (otherwise null)
  const [allSets, setAllSets] = useState<SetInfo[]>(POPULAR_LIMITED_SETS);
  const [currentSet, setCurrentSet] = useState<SetInfo | null>(() => {
    const params = parseAppUrlParams();
    if (params.set) {
      const match = POPULAR_LIMITED_SETS.find((p) => p.code.toUpperCase() === params.set?.toUpperCase());
      if (match) return match;
      return {
        code: params.set.toUpperCase(),
        name: `Set (${params.set.toUpperCase()})`,
        card_count: 270,
        set_type: 'expansion',
      };
    }
    const savedCode = getLastSelectedSetCode();
    if (savedCode) {
      const match = POPULAR_LIMITED_SETS.find((p) => p.code.toUpperCase() === savedCode.toUpperCase());
      if (match) return match;
      return {
        code: savedCode.toUpperCase(),
        name: `Set (${savedCode.toUpperCase()})`,
        card_count: 270,
        set_type: 'expansion',
      };
    }
    return null;
  });

  const [cards, setCards] = useState<Card[]>([]);
  const [isLoadingCards, setIsLoadingCards] = useState<boolean>(false);
  const [downloadProgress, setDownloadProgress] = useState<{ loaded: number; total: number } | null>(null);

  // 17Lands Data State (Preloaded immediately on frame 0 to eliminate "Data Unavailable" delay)
  const [seventeenLandsData, setSeventeenLandsData] = useState<SeventeenLandsSetData | null>(() => {
    const params = parseAppUrlParams();
    const targetCode = currentSet?.code || params.set || getLastSelectedSetCode() || 'HOB';
    return getPreloaded17LandsData(targetCode);
  });


  // User Stats & Evaluations State (Scoped to currentUser)
  const [userStats, setUserStats] = useState<UserProfileStats>(() => loadUserStats(currentUser?.id || 'guest'));
  const [userEvaluations, setUserEvaluations] = useState<Record<string, UserCardEvaluation>>(() => loadUserEvaluations(currentUser?.id || 'guest'));
  const [userArchetypeEvaluations, setUserArchetypeEvaluations] = useState<Record<string, UserArchetypeEvaluation>>(() => loadUserArchetypeEvaluations(currentUser?.id || 'guest'));
  const [userColorEvaluations, setUserColorEvaluations] = useState<Record<string, UserColorEvaluation>>(() => loadUserColorEvaluations(currentUser?.id || 'guest'));

  // Blind Grading Preference (Shared between Grading Hub and Cards Explorer)
  const [isBlindGrading, setIsBlindGrading] = useState<boolean>(() => {
    if (!currentSet) return true;
    return getBlindGradingForSet(currentSet.code, currentUser?.id || 'guest', currentSet.card_count);
  });

  // Shared Card Filter State (persists across Grading ↔ Cards tab switches)
  const [sharedSearchQuery, setSharedSearchQuery] = useState<string>('');
  const [sharedSelectedColors, setSharedSelectedColors] = useState<string[]>(['ALL']);
  const [sharedSelectedRarities, setSharedSelectedRarities] = useState<string[]>(['ALL']);
  const [sharedSelectedRoles, setSharedSelectedRoles] = useState<string[]>(['ALL']);

  useEffect(() => {
    if (currentSet) {
      setIsBlindGrading(getBlindGradingForSet(currentSet.code, currentUser?.id || 'guest', cards.length || currentSet.card_count));
    }
  }, [currentSet?.code, currentUser?.id, cards.length, currentSet?.card_count]);

  const handleToggleBlindGrading = useCallback(() => {
    if (!currentSet) return;
    setIsBlindGrading((prev) => {
      const next = !prev;
      setBlindGradingForSet(currentSet.code, next, currentUser?.id || 'guest');
      trackFeature('blind_grading', { set: currentSet.code, enabled: next }, currentUser);
      return next;
    });
  }, [currentSet, currentUser]);

  // Quiz Workflow State
  const [quizState, setQuizState] = useState<'setup' | 'active' | 'summary'>('setup');
  const [activeQuestions, setActiveQuestions] = useState<QuizQuestion[]>([]);
  const [activeSettings, setActiveSettings] = useState<QuizSettings | null>(null);
  const [lastResult, setLastResult] = useState<QuizResult | null>(null);
  const [selectedThreatCardForModal, setSelectedThreatCardForModal] = useState<Card | null>(null);
  const [threatSimilarCardsModalCard, setThreatSimilarCardsModalCard] = useState<Card | null>(null);

  // Supabase Auth Listener on Startup
  useEffect(() => {
    if (!isSupabaseConfigured()) {
      setIsAuthInitializing(false);
      return;
    }

    // Strict safety timeout: ensure auth initialization NEVER hangs indefinitely on a loading screen
    const safetyTimeout = setTimeout(() => {
      setIsAuthInitializing(false);
    }, 1500);

    let isProcessingSession = false;
    const handleUserSession = async (user: any) => {
      if (!user || isProcessingSession) return;
      isProcessingSession = true;

      try {
        const cloudUser = supabaseUserToUserAccount(user);
        setActiveUser(cloudUser);
        setCurrentUser(cloudUser);

        // Track real user login in telemetry
        trackLogin(cloudUser);

        // Ensure user profile in Supabase includes verified email and name
        if (isCloudUUID(cloudUser.id)) {
          supabase
            .from('profiles')
            .upsert({
              id: cloudUser.id,
              display_name: cloudUser.name,
              email: cloudUser.email || user.email,
              avatar_url: cloudUser.avatarUrl,
              updated_at: new Date().toISOString(),
            })
            .then(
              () => {},
              () => {}
            );
        }

        // 1. Pull existing remote cloud data with graceful race fallback
        const pullPromise = pullRemoteUserData(cloudUser.id);
        const timeoutPromise = new Promise<{ stats: null; evaluations: Record<string, any> }>((resolve) =>
          setTimeout(() => resolve({ stats: null, evaluations: loadUserEvaluations(cloudUser.id) }), 4000)
        );
        const { stats, evaluations } = await Promise.race([pullPromise, timeoutPromise]);

        // Background handler for async sync completion
        pullPromise
          .then((refreshed) => {
            if (refreshed.evaluations && Object.keys(refreshed.evaluations).length > 0) {
              setUserEvaluations(refreshed.evaluations);
            }
            if (refreshed.stats) {
              setUserStats(normalizeUserProfileStats(refreshed.stats));
            }
          })
          .catch(() => {});

        // 2. Check if local guest has progress and cloud is fresh
        const localStats = loadUserStats('guest');
        const localEvals = loadUserEvaluations('guest');
        const hasLocalProgress = localStats.totalQuizzes > 0 || Object.keys(localEvals).length > 0;

        if ((!stats || stats.totalQuizzes === 0) && hasLocalProgress) {
          await migrateLocalDataToCloud(cloudUser.id, 'guest');
          const refreshed = await pullRemoteUserData(cloudUser.id);
          if (refreshed.stats) setUserStats(normalizeUserProfileStats(refreshed.stats));
          if (refreshed.evaluations && Object.keys(refreshed.evaluations).length > 0) {
            setUserEvaluations(refreshed.evaluations);
          }
        } else {
          if (stats) setUserStats(normalizeUserProfileStats(stats));
          const finalEvals =
            evaluations && Object.keys(evaluations).length > 0
              ? evaluations
              : loadUserEvaluations(cloudUser.id);
          if (Object.keys(finalEvals).length > 0) {
            setUserEvaluations(finalEvals);
          }
        }
      } catch (err) {
        console.warn('Error handling user session:', err);
      } finally {
        isProcessingSession = false;
        setIsAuthInitializing(false);
        clearTimeout(safetyTimeout);
      }
    };

    const isOAuthRedirectCallback =
      typeof window !== 'undefined' &&
      (window.location.search.includes('code=') ||
        window.location.hash.includes('access_token=') ||
        window.location.search.includes('error='));

    supabase.auth.getSession().then(({ data: { session } }) => {
      if (session?.user) {
        handleUserSession(session.user);
      } else if (isOAuthRedirectCallback && !window.location.search.includes('error=')) {
        // Supabase PKCE exchange is in flight; wait for onAuthStateChange('SIGNED_IN')
        setTimeout(() => {
          setIsAuthInitializing(false);
        }, 3000);
      } else {
        clearActiveUser();
        setCurrentUser(null);
        setIsAuthInitializing(false);
      }
    }).catch(() => {
      clearActiveUser();
      setCurrentUser(null);
      setIsAuthInitializing(false);
    });

    const { data: { subscription } } = supabase.auth.onAuthStateChange(async (event, session) => {
      if ((event === 'SIGNED_IN' || event === 'INITIAL_SESSION') && session?.user) {
        await handleUserSession(session.user);
      } else if (event === 'SIGNED_OUT') {
        clearActiveUser();
        setCurrentUser(null);
        setUserStats(defaultStats);
        setUserEvaluations({});
        setUserArchetypeEvaluations({});
        setUserColorEvaluations({});
      }
    });

    return () => {
      clearTimeout(safetyTimeout);
      subscription.unsubscribe();
    };
  }, []);


  // Initial Data Load (Stats, Evaluations, Sets)
  useEffect(() => {
    if (!currentUser) return;
    const loadedStats = loadUserStats(currentUser.id);
    setUserStats(loadedStats);

    const loadedEvals = loadUserEvaluations(currentUser.id);
    setUserEvaluations(loadedEvals);

    const loadedArchEvals = loadUserArchetypeEvaluations(currentUser.id);
    setUserArchetypeEvaluations(loadedArchEvals);

    const loadedColorEvals = loadUserColorEvaluations(currentUser.id);
    setUserColorEvaluations(loadedColorEvals);

    fetchAllSets()
      .then((sets) => {
        if (sets && sets.length > 0) {
          const sorted = [...sets].sort((a, b) => (b.released_at || '').localeCompare(a.released_at || ''));
          setAllSets(sorted);

          const savedCode = getLastSelectedSetCode(currentUser.id);
          if (savedCode) {
            const match = sorted.find(s => s.code.toUpperCase() === savedCode.toUpperCase());
            if (match) {
              setCurrentSet(prev => (prev && prev.code.toUpperCase() === match.code.toUpperCase() ? prev : match));
            }
          }
        }
      })
      .catch((err) => console.warn('Could not load all sets list:', err));
  }, [currentUser?.id]);

  // Handle User Switch
  const handleUserChanged = (newUser: UserAccount | null) => {
    setCurrentUser(newUser);
    if (newUser) {
      setUserStats(loadUserStats(newUser.id));
      setUserEvaluations(loadUserEvaluations(newUser.id));
      setUserArchetypeEvaluations(loadUserArchetypeEvaluations(newUser.id));
      setUserColorEvaluations(loadUserColorEvaluations(newUser.id));
    }
  };

  // Fetch cards and 17lands data whenever currentSet changes
  const loadSetData = useCallback(async (set: SetInfo | null, options?: { forceRefresh?: boolean }) => {
    if (!set) {
      setCards([]);
      setSeventeenLandsData(null);
      setIsLoadingCards(false);
      setDownloadProgress(null);
      return;
    }

    setIsLoadingCards(true);
    setDownloadProgress(null);

    // Instantly populate preloaded 17Lands data so all 17Lands features are immediately active
    const preloaded = getPreloaded17LandsData(set.code);
    if (preloaded && !options?.forceRefresh) {
      setSeventeenLandsData(preloaded);
    } else if (!options?.forceRefresh) {
      setSeventeenLandsData(null);
    }

    // Concurrently fetch cards and latest 17Lands telemetry
    const cardsPromise = fetchCardsForSet(
      set.code,
      (loaded, total) => {
        setDownloadProgress({ loaded, total });
      },
      (cachedCards) => {
        if (!options?.forceRefresh) {
          // Immediately populate cached cards to eliminate blank screen while checking Scryfall
          const dedupedCached = deduplicateCards(cachedCards);
          setCards(dedupedCached);
          // Only dismiss loading state early if the cached cards count already matches or exceeds expected set count
          if (dedupedCached.length >= (set.card_count || 200)) {
            setIsLoadingCards(false);
          }
        }
      },
      { forceRefresh: options?.forceRefresh }
    );

    const landsPromise = fetch17LandsSetData(set.code, { forceRefresh: options?.forceRefresh });

    const ratingsPromise = loadProRatingsForSet(set.code, { forceRefresh: options?.forceRefresh });
    const archetypesPromise = loadSetArchetypes(set.code);

    try {
      const [fetchedCards, landsData] = await Promise.all([cardsPromise, landsPromise, ratingsPromise, archetypesPromise]);
      const dedupedFetched = deduplicateCards(fetchedCards);
      setCards((prev) => {
        if (
          prev.length === dedupedFetched.length &&
          prev.length > 0 &&
          prev[0]?.id === dedupedFetched[0]?.id &&
          prev[prev.length - 1]?.id === dedupedFetched[dedupedFetched.length - 1]?.id
        ) {
          return prev;
        }
        return dedupedFetched;
      });

      // Keep currentSet and allSets card_count and preview_count aligned with the deduplicated card catalog count
      if (dedupedFetched && dedupedFetched.length > 0) {
        const isSetUpcoming = getSetDraftStatus(set.code) === 'upcoming';
        setCurrentSet((prev) => {
          if (!prev || prev.code.toUpperCase() !== set.code.toUpperCase()) return prev;
          const plannedTotal = prev.total_cards || (prev.card_count >= 100 ? prev.card_count : undefined);
          if (isSetUpcoming) {
            return { ...prev, total_cards: plannedTotal, preview_count: dedupedFetched.length };
          }
          const total = plannedTotal || dedupedFetched.length;
          if (prev.card_count === dedupedFetched.length && prev.total_cards === total) return prev;
          return { ...prev, total_cards: total, card_count: dedupedFetched.length };
        });
        setAllSets((prev) => {
          return prev.map((s) => {
            if (s.code.toUpperCase() !== set.code.toUpperCase()) return s;
            const plannedTotal = s.total_cards || (s.card_count >= 100 ? s.card_count : undefined);
            if (isSetUpcoming) {
              return { ...s, total_cards: plannedTotal, preview_count: dedupedFetched.length };
            }
            const total = plannedTotal || dedupedFetched.length;
            return { ...s, total_cards: total, card_count: dedupedFetched.length };
          });
        });
      }

      // Determine the best 17Lands dataset between fresh network/cached fetch and bundled preloaded data
      let bestLandsData: SeventeenLandsSetData | null = null;
      const landsCount = landsData?.cards ? Object.keys(landsData.cards).length : 0;
      const preloadedCount = preloaded?.cards ? Object.keys(preloaded.cards).length : 0;

      if (
        landsData &&
        landsData.setCode?.toUpperCase() === set.code.toUpperCase() &&
        (landsData.sampleSize || 0) > 500 &&
        landsCount >= 20 &&
        landsCount >= preloadedCount
      ) {
        bestLandsData = landsData;
      } else if (preloaded && preloadedCount > 0) {
        bestLandsData = preloaded;
      } else if (landsData && landsCount > 0) {
        bestLandsData = landsData;
      }
      setSeventeenLandsData(bestLandsData);
    } catch (err) {
      console.error(`Error loading data for set ${set.code}:`, err);
      if (!preloaded) {
        setSeventeenLandsData(null);
      }
    } finally {
      setIsLoadingCards(false);
      setDownloadProgress(null);
    }
  }, []);


  const loadedSetCodeRef = useRef<string | null>(null);

  useEffect(() => {
    if (!currentSet) {
      loadedSetCodeRef.current = null;
      loadSetData(null);
      return;
    }
    if (loadedSetCodeRef.current !== currentSet.code.toUpperCase()) {
      loadedSetCodeRef.current = currentSet.code.toUpperCase();
      loadSetData(currentSet);
    }
  }, [currentSet, loadSetData]);

  // Sync URL query params whenever activeTab or currentSet changes
  useEffect(() => {
    if (activeTab === 'admin') {
      const currentSubtab = parseAppUrlParams().subtab;
      const validAdminSubtab = ['overview', 'users', 'features', 'grading', 'access', 'precedents'].includes(currentSubtab as any)
        ? currentSubtab
        : 'overview';
      updateAppUrlParams({
        tab: 'admin',
        subtab: validAdminSubtab,
      });
    } else {
      updateAppUrlParams({
        tab: activeTab,
        set: currentSet ? currentSet.code : undefined,
      });
    }
  }, [activeTab, currentSet]);

  // Handle browser back/forward history navigation
  useEffect(() => {
    const handlePopState = () => {
      const params = parseAppUrlParams();
      if (params.tab && params.tab !== activeTab) {
        setActiveTab(params.tab);
      }
      if (params.set && params.set.toUpperCase() !== currentSet?.code.toUpperCase()) {
        const found = allSets.find(s => s.code.toUpperCase() === params.set?.toUpperCase());
        if (found) setCurrentSet(found);
      }
    };

    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, [activeTab, currentSet?.code, allSets]);

  // Handle Set Change
  const handleSelectSet = (set: SetInfo) => {
    saveLastSelectedSetCode(set.code, currentUser?.id || 'guest');
    setCurrentSet((prev) => (prev && prev.code.toUpperCase() === set.code.toUpperCase() ? prev : set));
    setIsSetSelectorOpen(false);
    setQuizState('setup');
    trackFeature('set_switcher', { set: set.code }, currentUser);
  };

  // Quiz Handlers
  const handleStartQuiz = (settings: QuizSettings) => {
    if (cards.length === 0 || !currentSet) return;

    const missedKeys = new Set(Object.keys(userStats.missedCards || {}));
    const generatedQuestions = generateQuiz(cards, settings, seventeenLandsData, missedKeys, currentSet.released_at);

    if (generatedQuestions.length === 0) {
      alert('Not enough cards in this set matching your selected filters. Please adjust question categories or rarities.');
      return;
    }

    setActiveSettings(settings);
    setActiveQuestions(generatedQuestions);
    setQuizState('active');
  };

  const handleFinishQuiz = (result: QuizResult) => {
    const updatedStats = recordQuizCompletion(result, currentUser?.id || 'guest');
    setUserStats(updatedStats);
    setLastResult(result);
    setQuizState('summary');
    trackFeature('card_quiz', {
      set: result.setCode,
      score: result.score,
      total: result.totalQuestions,
      pct: result.percentage,
    }, currentUser);
  };

  const handleCompleteDraftDrill = useCallback((metadata: Record<string, unknown>) => {
    trackFeature(KNOWN_FEATURES.DRAFT_DRILLS, metadata, currentUser);
  }, [currentUser]);

  const handleRetakeQuiz = () => {
    if (activeSettings) {
      handleStartQuiz(activeSettings);
    } else {
      setQuizState('setup');
    }
  };

  const handlePracticeMissedCards = () => {
    if (cards.length === 0 || !currentSet) return;
    const is17Eligible = is17LandsEligibleForSet(currentSet.released_at, seventeenLandsData, currentSet.code, cards);
    const availableCats: QuestionCategory[] = [
      'p1p1_pick',
      'quadrant_role',
      'combat_tricks',
      'instant_speed',
      'mana_cost_and_splash',
      'power_toughness',
      'archetype_engine',
      'removal_to_play_around',
    ];
    if (is17Eligible) {
      availableCats.push('trap_or_sleeper', 'card_evaluation');
    }
    const settings: QuizSettings = {
      setCode: currentSet.code,
      setName: currentSet.name,
      releasedAt: currentSet.released_at,
      questionCount: 10,
      categories: availableCats,
      rarities: ['common', 'uncommon', 'rare', 'mythic'],
      timerSeconds: 0,
      mode: 'quiz',
      onlyMissedCards: true,
    };
    setQuizSubTab('take');
    handleStartQuiz(settings);
  };

  // Evaluation Handlers (Grading is strictly disallowed without an active authenticated account)
  const handleSaveEvaluation = (evaluation: UserCardEvaluation) => {
    if (!currentUser) return;
    if (isProdEnvironment() && !isCloudUUID(currentUser.id)) return;
    saveUserEvaluation(evaluation, currentUser.id);
    setUserEvaluations((prev) => ({
      ...prev,
      [`${evaluation.setCode.toLowerCase()}_${evaluation.cardName.toLowerCase()}`]: evaluation,
    }));
    trackFeature('card_grading', {
      set: evaluation.setCode,
      card: evaluation.cardName,
      grade: evaluation.userGrade,
      score: evaluation.userScore,
    }, currentUser);
  };

  const handleDeleteEvaluation = (setCode: string, cardName: string) => {
    if (!currentUser) return;
    deleteUserEvaluation(setCode, cardName, currentUser.id);
    const key = `${setCode.toLowerCase()}_${cardName.toLowerCase()}`;
    setUserEvaluations((prev) => {
      const copy = { ...prev };
      delete copy[key];
      return copy;
    });
  };

  const handleSaveArchetypeEvaluation = (evaluation: UserArchetypeEvaluation) => {
    if (!currentUser) return;
    if (isProdEnvironment() && !isCloudUUID(currentUser.id)) return;
    saveUserArchetypeEvaluation(evaluation, currentUser.id);
    const key = `${evaluation.setCode.toLowerCase()}_${evaluation.archetypeCode.toUpperCase()}`;
    setUserArchetypeEvaluations((prev) => ({
      ...prev,
      [key]: evaluation,
    }));
    trackFeature('archetype_grading', {
      set: evaluation.setCode,
      archetype: evaluation.archetypeCode,
      grade: evaluation.userGrade,
      score: evaluation.userScore,
      role: evaluation.roleInMetagame,
    }, currentUser);
  };

  const handleDeleteArchetypeEvaluation = (setCode: string, archetypeCode: string) => {
    if (!currentUser) return;
    deleteUserArchetypeEvaluation(setCode, archetypeCode, currentUser.id);
    const key = `${setCode.toLowerCase()}_${archetypeCode.toUpperCase()}`;
    setUserArchetypeEvaluations((prev) => {
      const copy = { ...prev };
      delete copy[key];
      return copy;
    });
  };

  const handleSaveColorEvaluation = (evaluation: UserColorEvaluation) => {
    if (!currentUser) return;
    if (isProdEnvironment() && !isCloudUUID(currentUser.id)) return;
    saveUserColorEvaluation(evaluation, currentUser.id);
    const key = `${evaluation.setCode.toLowerCase()}_${evaluation.color.toUpperCase()}`;
    setUserColorEvaluations((prev) => ({
      ...prev,
      [key]: evaluation,
    }));
    trackFeature('color_grading', {
      set: evaluation.setCode,
      color: evaluation.color,
      grade: evaluation.userGrade,
      score: evaluation.userScore,
    }, currentUser);
  };

  const handleDeleteColorEvaluation = (setCode: string, color: string) => {
    if (!currentUser) return;
    deleteUserColorEvaluation(setCode, color, currentUser.id);
    const key = `${setCode.toLowerCase()}_${color.toUpperCase()}`;
    setUserColorEvaluations((prev) => {
      const copy = { ...prev };
      delete copy[key];
      return copy;
    });
  };

  const handleClearEvaluationsForSet = (setCode: string) => {
    if (!currentUser) return;
    if (isProdEnvironment() && !isCloudUUID(currentUser.id)) return;
    const updated = clearUserEvaluationsForSet(setCode, currentUser.id);
    setUserEvaluations(updated);
    const updatedArch = clearUserArchetypeEvaluationsForSet(setCode, currentUser.id);
    setUserArchetypeEvaluations(updatedArch);
    const updatedCol = clearUserColorEvaluationsForSet(setCode, currentUser.id);
    setUserColorEvaluations(updatedCol);
  };

  const missedCountForCurrentSet = currentSet
    ? Object.values(userStats.missedCards || {}).filter(
        (m) => m.setCode.toUpperCase() === currentSet.code.toUpperCase()
      ).length
    : 0;

  // Sync URL share parameter on popstate
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handlePopState = () => {
      const params = parseAppUrlParams();
      setShareId(params.share || null);
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  // Public Stripped-Down Share Viewer (Zero-Authentication Bypass)
  if (shareId) {
    return (
      <SharedGradesView
        shareId={shareId}
        onExitShare={() => {
          setShareId(null);
          updateAppUrlParams({ share: undefined });
        }}
      />
    );
  }

  // Show loading state while checking initial session
  if (isAuthInitializing) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-slate-100 dark:bg-[#090a0d] text-slate-900 dark:text-slate-100">
        <div className="flex flex-col items-center gap-4">
          <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-violet-600 via-indigo-600 to-amber-500 dark:from-violet-500 dark:via-indigo-500 dark:to-cyan-400 flex items-center justify-center text-white shadow-xl shadow-violet-500/20 p-2.5 animate-pulse">
            <PlaneswalkerSymbol className="w-full h-full text-white drop-shadow-xs" />
          </div>
          <div className="flex items-center gap-2 text-xs font-mono font-bold text-slate-600 dark:text-slate-400 animate-pulse">
            <span>Loading MTG Limited IQ...</span>
          </div>
        </div>
      </div>
    );
  }

  // Require Authentication Gate (Enforced on all environments, including localhost)
  if (!currentUser) {
    return (
      <LoginGate
        onAuthenticated={(user) => {
          setCurrentUser(user);
          setUserStats(loadUserStats(user.id));
          setUserEvaluations(loadUserEvaluations(user.id));
          setUserArchetypeEvaluations(loadUserArchetypeEvaluations(user.id));
          setUserColorEvaluations(loadUserColorEvaluations(user.id));
        }}
      />
    );
  }

  return (
    <div className="min-h-screen flex flex-col bg-slate-100 dark:bg-[#090a0d] text-slate-900 dark:text-slate-100 font-sans transition-colors duration-200">
      {/* Top Navigation Bar */}
      <Navbar
        activeTab={activeTab}
        onTabChange={(tab) => {
          setActiveTab(tab);
          trackFeature('tab_navigation', { tab }, currentUser);
          if (tab === 'admin') {
            updateAppUrlParams({ tab: 'admin', subtab: 'overview' });
          } else if (tab === 'quiz') {
            setQuizState('setup');
          }
        }}
        currentSet={currentSet}
        onOpenSetSelector={() => setIsSetSelectorOpen(true)}
        userStats={userStats}
        currentUser={currentUser}
        isAdmin={isAdmin}
        onOpenAuthModal={() => setIsAuthModalOpen(true)}
        onOpenWelcomeTour={() => setIsWelcomeTourOpen(true)}
        onOpenExportModal={() => setIsGlobalExportModalOpen(true)}
      />

      {/* Main Content Area */}
      <main className="flex-1 pb-24 md:pb-16">
        {activeTab === 'admin' ? (
          isAdmin ? (
            <AdminDashboard
              currentUser={currentUser}
              onOpenAuthModal={() => setIsAuthModalOpen(true)}
              onReturnHome={() => setActiveTab('evaluation')}
              onDataReload={async () => {
                const refreshedSets = await fetchAllSets({ forceRefresh: true });
                if (refreshedSets && refreshedSets.length > 0) {
                  const sorted = [...refreshedSets].sort((a, b) => (b.released_at || '').localeCompare(a.released_at || ''));
                  setAllSets(sorted);
                  if (currentSet) {
                    const updatedCurrent = sorted.find(s => s.code.toUpperCase() === currentSet.code.toUpperCase()) || currentSet;
                    setCurrentSet(updatedCurrent);
                    await loadSetData(updatedCurrent, { forceRefresh: true });
                  }
                }
              }}
              initialSubTab={
                (['overview', 'users', 'features', 'grading', 'access', 'precedents'].includes(parseAppUrlParams().subtab as any)
                  ? (parseAppUrlParams().subtab as any)
                  : 'overview')
              }
            />
          ) : (
            <AdminAccessDenied
              currentUser={currentUser}
              onOpenAuthModal={() => setIsAuthModalOpen(true)}
              onReturnHome={() => setActiveTab('evaluation')}
            />
          )
        ) : !currentSet ? (
          <EmptySetPlaceholder
            onOpenSetSelector={() => setIsSetSelectorOpen(true)}
            onSelectSet={handleSelectSet}
            popularSets={allSets.slice(0, 6)}
          />
        ) : (
          <>
            {activeTab === 'quiz' && (
              <>
                {quizState === 'active' && activeQuestions.length > 0 ? (
                  <QuizActive
                    questions={activeQuestions}
                    cards={cards}
                    setCode={currentSet.code}
                    setName={currentSet.name}
                    timerSeconds={activeSettings?.timerSeconds || 0}
                    onFinishQuiz={handleFinishQuiz}
                    onExitQuiz={() => setQuizState('setup')}
                  />
                ) : (
                  <div className="max-w-[1440px] mx-auto pb-4 px-2.5 sm:px-6 space-y-3.5 sm:space-y-4 animate-in fade-in duration-200">
                    {/* UNIFIED TOP-DOCKED CONTROL BAR (Matching Grading Hub layout) */}
                    <div className="sticky top-under-header z-30 -mx-2.5 sm:-mx-6 px-2.5 sm:px-6 py-2 sm:py-2.5 bg-slate-100/95 dark:bg-[#090a0d]/95 backdrop-blur-md border-b border-slate-200/60 dark:border-slate-800/60 transition-colors">
                      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-1.5 sm:gap-2 p-1.5 sm:p-2 rounded-2xl bg-white dark:bg-[#121316] border border-slate-200 dark:border-slate-800/80 shadow-xs">
                        {/* Left: Sub-tabs pill container */}
                        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar py-0.5">
                          <div className="flex items-center gap-1 bg-slate-100/90 dark:bg-[#17181c] p-1 rounded-xl border border-slate-200/90 dark:border-slate-800/80 shadow-xs shrink-0">
                            <button
                              type="button"
                              onClick={() => {
                                setQuizSubTab('take');
                                updateAppUrlParams({ tab: 'quiz', subtab: undefined });
                              }}
                              className={`px-2.5 sm:px-3 py-1 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                                quizSubTab === 'take'
                                  ? 'bg-violet-600 text-white shadow-xs font-bold'
                                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 hover:bg-slate-200/60 dark:hover:bg-slate-800/60'
                              }`}
                            >
                              Take Quiz
                            </button>

                            <button
                              type="button"
                              onClick={() => {
                                setQuizSubTab('draft');
                                updateAppUrlParams({ tab: 'quiz', subtab: 'draft' });
                              }}
                              className={`px-2.5 sm:px-3 py-1 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap flex items-center gap-1.5 ${
                                quizSubTab === 'draft'
                                  ? 'bg-violet-600 text-white shadow-xs font-bold'
                                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 hover:bg-slate-200/60 dark:hover:bg-slate-800/60'
                              }`}
                            >
                              <Layers className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>Draft Drills</span>
                            </button>

                            <button
                              onClick={() => {
                                setQuizSubTab('threats');
                                updateAppUrlParams({ tab: 'quiz', subtab: 'threats' });
                              }}
                              className={`px-2.5 sm:px-3 py-1 rounded-lg text-xs font-semibold transition-all cursor-pointer whitespace-nowrap flex items-center gap-1.5 ${
                                quizSubTab === 'threats'
                                  ? 'bg-violet-600 text-white shadow-xs font-bold'
                                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 hover:bg-slate-200/60 dark:hover:bg-slate-800/60'
                              }`}
                            >
                              <ShieldAlert className="w-3.5 h-3.5" />
                              <span>Threat Matrix</span>
                            </button>

                            <button
                              onClick={() => {
                                setQuizSubTab('stats');
                                updateAppUrlParams({ tab: 'quiz', subtab: 'stats' });
                              }}
                              className={`px-2.5 sm:px-3 py-1 rounded-lg text-xs font-semibold transition-all cursor-pointer whitespace-nowrap ${
                                quizSubTab === 'stats'
                                  ? 'bg-violet-600 text-white shadow-xs font-bold'
                                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 hover:bg-slate-200/60 dark:hover:bg-slate-800/60'
                              }`}
                            >
                              Mastery Stats
                            </button>
                          </div>
                        </div>

                        {/* Right: Streak Badge aligned like the action buttons in Grading */}
                        <div className="flex items-center justify-end gap-1.5 shrink-0 flex-wrap">
                          <div
                            className="px-2.5 py-1 rounded-lg text-xs font-semibold text-amber-700 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-700/50 flex items-center gap-1.5 whitespace-nowrap shadow-2xs"
                            title={`Current Streak: ${userStats?.currentStreak || 0}`}
                          >
                            <Flame className="w-3.5 h-3.5 fill-amber-500 text-amber-500 shrink-0" />
                            <span>{userStats?.currentStreak || 0} Streak</span>
                          </div>
                        </div>
                      </div>
                    </div>

                    {quizSubTab === 'take' && (
                      <>
                        {quizState === 'setup' && (
                          <QuizSetup
                            currentSet={currentSet}
                            onStartQuiz={handleStartQuiz}
                            onOpenSetSelector={() => setIsSetSelectorOpen(true)}
                            availableCardsCount={cards.length}
                            missedCardsCount={missedCountForCurrentSet}
                            seventeenLandsData={seventeenLandsData}
                            cards={cards}
                          />

                        )}

                        {quizState === 'summary' && lastResult && (
                          <QuizSummary
                            result={lastResult}
                            onRetakeQuiz={handleRetakeQuiz}
                            onPracticeMissed={handlePracticeMissedCards}
                            onGoToEvaluation={() => setActiveTab('evaluation')}
                            onGoToStats={() => {
                              setQuizSubTab('stats');
                              updateAppUrlParams({ tab: 'quiz', subtab: 'stats' });
                            }}
                          />
                        )}
                      </>
                    )}

                    {quizSubTab === 'draft' && (
                      <DraftDrillsHub
                        cards={cards}
                        currentSet={currentSet}
                        seventeenLandsData={seventeenLandsData}
                        userEvaluations={userEvaluations}
                        isLoading={isLoadingCards}
                        onOpenSetSelector={() => setIsSetSelectorOpen(true)}
                        onCompleteDrill={handleCompleteDraftDrill}
                      />
                    )}

                    {quizSubTab === 'threats' && (
                      <ThreatMatrixView
                        cards={cards}
                        currentSetCode={currentSet.code}
                        currentSetName={currentSet.name}
                        seventeenLandsData={seventeenLandsData}
                        onSelectCard={(c) => setSelectedThreatCardForModal(c)}
                        onOpenCompsModal={(c) => setThreatSimilarCardsModalCard(c)}
                      />
                    )}

                    {quizSubTab === 'stats' && (
                      <StatsDashboard
                        userStats={userStats}
                        onDrillMissedCards={handlePracticeMissedCards}
                        onRefreshStats={() => {
                          const activeId = currentUser?.id || 'guest';
                          setUserStats(loadUserStats(activeId));
                          setUserEvaluations(loadUserEvaluations(activeId));
                        }}
                        onTakeQuiz={() => {
                          setQuizSubTab('take');
                          setQuizState('setup');
                          updateAppUrlParams({ tab: 'quiz', subtab: undefined });
                        }}
                        onSelectCardName={(cardName) => {
                          const matched = cards.find(
                            (c) => c.name.toLowerCase() === cardName.toLowerCase()
                          );
                          if (matched) {
                            setActiveTab('evaluation');
                            updateAppUrlParams({
                              tab: 'evaluation',
                              card: matched.collector_number || matched.name,
                            });
                          }
                        }}
                      />
                    )}
                  </div>
                )}
              </>
            )}

            {activeTab === 'evaluation' && (
              <EvaluationHub
                cards={cards}
                currentSetCode={currentSet.code}
                currentSetName={currentSet.name}
                currentSet={currentSet}
                currentUser={currentUser}
                isAdmin={isAdmin}
                userEvaluations={userEvaluations}
                userArchetypeEvaluations={userArchetypeEvaluations}
                userColorEvaluations={userColorEvaluations}
                onSaveArchetypeEvaluation={handleSaveArchetypeEvaluation}
                onDeleteArchetypeEvaluation={handleDeleteArchetypeEvaluation}
                onSaveColorEvaluation={handleSaveColorEvaluation}
                onDeleteColorEvaluation={handleDeleteColorEvaluation}
                seventeenLandsData={seventeenLandsData}
                isBlindGrading={isBlindGrading}
                onToggleBlindGrading={handleToggleBlindGrading}
                onSaveEvaluation={handleSaveEvaluation}
                onDeleteEvaluation={handleDeleteEvaluation}
                onClearEvaluationsForSet={handleClearEvaluationsForSet}
                onOpenSetSelector={() => setIsSetSelectorOpen(true)}
                searchQuery={sharedSearchQuery}
                selectedColors={sharedSelectedColors}
                selectedRarities={sharedSelectedRarities}
                selectedRoles={sharedSelectedRoles}
                onSearchQueryChange={setSharedSearchQuery}
                onSelectedColorsChange={setSharedSelectedColors}
                onSelectedRaritiesChange={setSharedSelectedRarities}
                onSelectedRolesChange={setSharedSelectedRoles}
                availableSets={allSets}
                onPracticeCard={(card) => {
                  setActiveTab('quiz');
                  setQuizState('setup');
                  trackFeature('practice_card', { cardName: card.name, setCode: card.set }, currentUser);
                }}
              />
            )}

          </>
        )}
      </main>
 
      {/* Mobile Bottom Navigation Bar (Fixed thumb-friendly bottom drawer) */}
      <MobileBottomNav
        activeTab={activeTab}
        onTabChange={(tab) => {
          setActiveTab(tab);
          if (tab === 'admin') {
            updateAppUrlParams({ tab: 'admin', subtab: 'overview' });
          } else {
            updateAppUrlParams({ tab });
          }
        }}
        isAdmin={isAdmin}
      />

      {/* Set Selector Modal */}
      <SetSelectorModal
        isOpen={isSetSelectorOpen}
        onClose={() => setIsSetSelectorOpen(false)}
        allSets={allSets}
        currentSetCode={currentSet?.code || ''}
        onSelectSet={handleSelectSet}
        isLoadingCards={isLoadingCards}
        downloadProgress={downloadProgress}
      />

      {/* User Auth & Profile Switcher Modal */}
      <AuthModal
        isOpen={isAuthModalOpen}
        onClose={() => setIsAuthModalOpen(false)}
        currentUser={currentUser}
        onUserChange={handleUserChanged}
        onRefreshStats={() => {
          const activeId = currentUser?.id || 'guest';
          setUserStats(loadUserStats(activeId));
          setUserEvaluations(loadUserEvaluations(activeId));
        }}
      />

      {/* Welcome Guide & Tour Modal */}
      <WelcomeTourModal
        isOpen={isWelcomeTourOpen}
        onClose={() => {
          setIsWelcomeTourOpen(false);
          if (!currentSet) {
            setIsSetSelectorOpen(true);
          }
        }}
        onNavigateTab={(tab) => {
          setActiveTab(tab);
          if (tab === 'quiz') {
            setQuizState('setup');
          }
        }}
        onOpenSetSelector={() => {
          setIsWelcomeTourOpen(false);
          setIsSetSelectorOpen(true);
        }}
      />

      {/* Global Export & Backup Modal (Accessible to all users from Top Navigation) */}
      <ExportGradesModal
        isOpen={isGlobalExportModalOpen}
        onClose={() => setIsGlobalExportModalOpen(false)}
        cards={cards}
        evaluations={userEvaluations}
        seventeenLandsData={seventeenLandsData}
        currentSet={currentSet || allSets[0]}
        userId={currentUser?.id}
      />

      {/* Legal Documents Modal */}
      <LegalModal
        isOpen={Boolean(legalDoc)}
        initialDoc={legalDoc || 'privacy'}
        isStandalonePage={true}
        onClose={() => {
          setLegalDoc(null);
          if (typeof window !== 'undefined') {
            window.history.pushState(null, '', '/');
          }
        }}
      />

      {/* Threat Matrix Card Inspector Modal */}
      {selectedThreatCardForModal && (
        <QuickRateModal
          isOpen={Boolean(selectedThreatCardForModal)}
          onClose={() => setSelectedThreatCardForModal(null)}
          cards={cards}
          card={selectedThreatCardForModal}
          onSelectCard={(c) => setSelectedThreatCardForModal(c)}
          userEvaluations={userEvaluations}
          seventeenLandsData={seventeenLandsData}
          isBlindGrading={isBlindGrading}
          onToggleBlindGrading={handleToggleBlindGrading}
          onSaveEvaluation={handleSaveEvaluation}
          onDeleteEvaluation={handleDeleteEvaluation}
          totalSetCardsCount={cards.length}
          onPracticeCard={(c) => {
            setSelectedThreatCardForModal(null);
            setActiveTab('quiz');
            setQuizSubTab('take');
            setQuizState('setup');
          }}
        />
      )}

      {/* Threat Matrix Card Similarity / Comps Modal */}
      {threatSimilarCardsModalCard && (
        <SimilarCardsModal
          isOpen={Boolean(threatSimilarCardsModalCard)}
          onClose={() => setThreatSimilarCardsModalCard(null)}
          targetCard={threatSimilarCardsModalCard}
          allCards={cards}
          onSelectTargetCard={(c: Card) => {
            setThreatSimilarCardsModalCard(null);
            setSelectedThreatCardForModal(c);
          }}
          isAdmin={isAdmin}
        />
      )}

      {/* Contextual Onboarding Tour Tooltip Popover */}
      <ContextualTourTooltip />
    </div>
  );
};

export const App: React.FC = () => {
  return (
    <ErrorBoundary>
      <ContextualTourProvider>
        <AppContent />
      </ContextualTourProvider>
    </ErrorBoundary>
  );
};

export default App;

