import React, { useState, useEffect, useRef } from 'react';
import { ChevronDown, Sun, Moon, HelpCircle, Shield, Download, RefreshCw, Sparkles, BookOpen, RotateCcw } from 'lucide-react';
import { SetInfo, UserProfileStats, UserAccount } from '../types/mtg';
import { getSyncStatus, subscribeSyncStatus, SyncStatus } from '../services/cloudSync';
import { getStoredTheme, toggleTheme, ThemeMode } from '../services/theme';
import { isProdEnvironment } from '../services/environment';
import { PlaneswalkerSymbol } from './UI/PlaneswalkerSymbol';
import { SetSymbol } from './UI/SetSymbol';
import { useContextualTour } from '../context/ContextualTourContext';


export type ActiveTab = 'quiz' | 'evaluation' | 'stats' | 'explorer' | 'admin';

interface NavbarProps {
  activeTab: ActiveTab;
  onTabChange: (tab: ActiveTab) => void;
  currentSet: SetInfo | null;
  onOpenSetSelector: () => void;
  userStats: UserProfileStats;
  currentUser: UserAccount | null;
  isAdmin?: boolean;
  onOpenAuthModal: () => void;
  onOpenWelcomeTour?: () => void;
  onOpenExportModal?: () => void;
}

export const Navbar: React.FC<NavbarProps> = ({
  activeTab,
  onTabChange,
  currentSet,
  onOpenSetSelector,
  userStats,
  currentUser,
  isAdmin,
  onOpenAuthModal,
  onOpenWelcomeTour,
  onOpenExportModal,
}) => {
  const [syncStatus, setSyncStatus] = useState<SyncStatus>(getSyncStatus());
  const [currentTheme, setCurrentTheme] = useState<ThemeMode>(getStoredTheme());
  const [avatarError, setAvatarError] = useState<boolean>(false);
  const [isHelpMenuOpen, setIsHelpMenuOpen] = useState<boolean>(false);
  const helpMenuRef = useRef<HTMLDivElement>(null);

  const { registerTrigger, resetTour } = useContextualTour();

  useEffect(() => {
    // Only automatically suggest set selector if the user has no active set chosen yet
    if (!currentSet) {
      registerTrigger('set_selector');
    }
  }, [currentSet, registerTrigger]);

  useEffect(() => {
    const handleClickOutside = (event: PointerEvent) => {
      if (helpMenuRef.current && !helpMenuRef.current.contains(event.target as Node)) {
        setIsHelpMenuOpen(false);
      }
    };
    if (isHelpMenuOpen) {
      document.addEventListener('pointerdown', handleClickOutside);
    }
    return () => {
      document.removeEventListener('pointerdown', handleClickOutside);
    };
  }, [isHelpMenuOpen]);

  useEffect(() => {
    setAvatarError(false);
  }, [currentUser?.avatarUrl]);

  useEffect(() => {
    const unsubscribe = subscribeSyncStatus((s) => setSyncStatus(s));
    
    const handleThemeChange = (e: Event) => {
      const customEvent = e as CustomEvent<{ theme: ThemeMode }>;
      if (customEvent.detail?.theme) {
        setCurrentTheme(customEvent.detail.theme);
      }
    };
    window.addEventListener('mtg-theme-change', handleThemeChange);

    return () => {
      unsubscribe();
      window.removeEventListener('mtg-theme-change', handleThemeChange);
    };
  }, []);

  const handleToggleTheme = () => {
    const next = toggleTheme();
    setCurrentTheme(next);
  };

  return (
    <header className="header-safe sticky top-0 z-40 w-full border-b border-slate-200 dark:border-slate-800/80 bg-white/95 dark:bg-[#090a0d]/95 backdrop-blur-md shadow-xs transition-colors duration-200">
      <div className="app-navbar @container/navbar w-full">
        <div className="max-w-[1440px] mx-auto px-2.5 @[640px]/navbar:px-4 @[1040px]/navbar:px-6">
          <div className="flex items-center justify-between min-h-14 sm:min-h-16 py-1 gap-1.5 @[640px]/navbar:gap-2">
          {/* Brand Logo & Name: Official WOTC MTG Planeswalker Spark + MTG Limited IQ */}
          <div className="flex items-center gap-1.5 @[640px]/navbar:gap-2.5 min-w-0 shrink">
            <div className="w-7 h-7 @[640px]/navbar:w-8 @[640px]/navbar:h-8 @[1040px]/navbar:w-9 @[1040px]/navbar:h-9 rounded-xl bg-gradient-to-br from-violet-600 via-indigo-600 to-amber-500 dark:from-violet-500 dark:via-indigo-500 dark:to-cyan-400 flex items-center justify-center text-white shadow-md shadow-violet-500/20 shrink-0 p-1 @[1040px]/navbar:p-1.5 border border-white/20">
              <PlaneswalkerSymbol className="w-full h-full text-white drop-shadow-xs" />
            </div>
            <div className="flex items-center gap-1 @[640px]/navbar:gap-1.5 whitespace-nowrap min-w-0">
              <span className="font-heading font-black text-[11px] @[380px]/navbar:text-xs @[640px]/navbar:text-sm @[1040px]/navbar:text-base tracking-wider text-slate-900 dark:text-white truncate">
                MTG LIMITED
              </span>
              <span className="text-[9px] @[640px]/navbar:text-[10px] uppercase font-mono font-bold tracking-wider px-1 @[640px]/navbar:px-1.5 py-0.5 rounded bg-violet-100 text-violet-800 dark:bg-violet-950/80 dark:text-violet-300 border border-violet-200 dark:border-violet-700/50 shrink-0">
                IQ
              </span>
            </div>
          </div>

          {/* Navigation Tabs in Unified Pill Aesthetic (Desktop/Tablet >= 768px; Mobile uses MobileBottomNav) */}
          <nav
            aria-label="Primary"
            className="hidden md:flex items-center gap-1 p-1 rounded-2xl bg-slate-100/90 dark:bg-[#121316] border border-slate-200/90 dark:border-slate-800/80 shadow-xs shrink-0"
          >
            <button
              type="button"
              onClick={() => onTabChange('evaluation')}
              aria-current={activeTab === 'evaluation' ? 'page' : undefined}
              className={`px-2.5 @[1040px]/navbar:px-3.5 py-1.5 rounded-xl text-xs @[1040px]/navbar:text-sm font-semibold transition-all cursor-pointer whitespace-nowrap shrink-0 ${
                activeTab === 'evaluation'
                  ? 'bg-violet-600 text-white shadow-xs font-bold'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 hover:bg-slate-200/60 dark:hover:bg-slate-800/60'
              }`}
            >
              Grading
            </button>

            <button
              type="button"
              onClick={() => onTabChange('quiz')}
              aria-current={activeTab === 'quiz' ? 'page' : undefined}
              className={`px-2.5 @[1040px]/navbar:px-3.5 py-1.5 rounded-xl text-xs @[1040px]/navbar:text-sm font-semibold transition-all cursor-pointer whitespace-nowrap shrink-0 ${
                activeTab === 'quiz'
                  ? 'bg-violet-600 text-white shadow-xs font-bold'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 hover:bg-slate-200/60 dark:hover:bg-slate-800/60'
              }`}
            >
              Quiz
            </button>

            {isAdmin && (
              <button
                type="button"
                onClick={() => onTabChange('admin')}
                aria-current={activeTab === 'admin' ? 'page' : undefined}
                className={`px-2.5 @[1040px]/navbar:px-3.5 py-1.5 rounded-xl text-xs @[1040px]/navbar:text-sm font-semibold transition-all cursor-pointer whitespace-nowrap shrink-0 flex items-center gap-1.5 ${
                  activeTab === 'admin'
                    ? 'bg-violet-600 text-white shadow-xs font-bold'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 hover:bg-slate-200/60 dark:hover:bg-slate-800/60'
                }`}
              >
                <Shield className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Admin</span>
              </button>
            )}
          </nav>

          {/* Right Side: Theme Toggle, Help, Set Switcher & User Profile */}
          <div className="flex items-center gap-1 @[640px]/navbar:gap-1.5 @[1040px]/navbar:gap-2 shrink-0">
            {/* Dark / Light Mode Toggle Button (Icon Only) */}
            <button
              type="button"
              onClick={handleToggleTheme}
              className="nav-icon-btn p-1.5 @[640px]/navbar:p-2 rounded-xl bg-slate-100 dark:bg-slate-900 hover:bg-slate-200 dark:hover:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:text-slate-900 dark:hover:text-white transition-all cursor-pointer shrink-0 shadow-xs flex items-center justify-center touch-manipulation"
              title={`Switch to ${currentTheme === 'dark' ? 'Light' : 'Dark'} Mode`}
              aria-label="Toggle Theme"
            >
              {currentTheme === 'dark' ? (
                <Sun className="w-4 h-4 text-amber-400 fill-amber-400/20" aria-hidden="true" />
              ) : (
                <Moon className="w-4 h-4 text-violet-700 fill-violet-700/20" aria-hidden="true" />
              )}
            </button>

            {/* Quick Tour / Help Dropdown Button */}
            <div className="relative hidden @[560px]/navbar:block" ref={helpMenuRef}>
              <button
                type="button"
                onClick={() => setIsHelpMenuOpen(!isHelpMenuOpen)}
                aria-expanded={isHelpMenuOpen}
                className={`nav-icon-btn p-2 bg-slate-100 dark:bg-slate-900 hover:bg-slate-200 dark:hover:bg-slate-800 border rounded-xl transition-all shadow-xs cursor-pointer shrink-0 flex items-center justify-center touch-manipulation ${
                  isHelpMenuOpen
                    ? 'border-violet-400 text-violet-600 dark:text-cyan-300 ring-2 ring-violet-500/20'
                    : 'border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:text-violet-600 dark:hover:text-cyan-300'
                }`}
                title="Help & Guided Tour"
                aria-label="Help & Guided Tour"
              >
                <HelpCircle className="w-4 h-4" aria-hidden="true" />
              </button>

              {isHelpMenuOpen && (
                <div className="absolute right-0 mt-2 w-56 bg-white dark:bg-[#17181c] border border-slate-200 dark:border-slate-800 rounded-2xl shadow-xl py-1.5 z-50 animate-in fade-in zoom-in-95 duration-150">
                  {onOpenWelcomeTour && (
                    <button
                      type="button"
                      onClick={() => {
                        setIsHelpMenuOpen(false);
                        onOpenWelcomeTour();
                      }}
                      className="w-full px-3.5 py-2 text-left text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-violet-50 dark:hover:bg-violet-950/40 hover:text-violet-700 dark:hover:text-cyan-300 flex items-center gap-2.5 cursor-pointer transition-colors"
                    >
                      <BookOpen className="w-3.5 h-3.5 text-violet-600 dark:text-cyan-400 shrink-0" aria-hidden="true" />
                      <span>Getting Started Guide</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setIsHelpMenuOpen(false);
                      resetTour();
                      registerTrigger('set_selector');
                    }}
                    className="w-full px-3.5 py-2 text-left text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-violet-50 dark:hover:bg-violet-950/40 hover:text-violet-700 dark:hover:text-cyan-300 flex items-center gap-2.5 cursor-pointer transition-colors"
                  >
                    <RotateCcw className="w-3.5 h-3.5 text-amber-500 shrink-0" aria-hidden="true" />
                    <span>Restart Feature Tour Tips</span>
                  </button>
                </div>
              )}
            </div>

            {/* Set Switcher Trigger */}
            <button
              id="nav-set-selector"
              type="button"
              onClick={onOpenSetSelector}
              aria-haspopup="dialog"
              className={`relative z-10 flex items-center gap-1 @[640px]/navbar:gap-1.5 @[1040px]/navbar:gap-2 px-2 @[640px]/navbar:px-2.5 @[1040px]/navbar:px-3 py-1.5 rounded-xl transition-all shadow-xs group cursor-pointer shrink-0 whitespace-nowrap border touch-manipulation ${
                currentSet
                  ? 'bg-slate-100 dark:bg-slate-900 hover:bg-slate-200 dark:hover:bg-slate-800 border-slate-200 dark:border-slate-800'
                  : 'bg-violet-600 hover:bg-violet-500 text-white border-violet-400 animate-pulse shadow-md shadow-violet-500/30'
              }`}
              title={currentSet ? `Switch Active MTG Set (${currentSet.name})` : 'Choose a Set to begin'}
            >
              {currentSet ? (
                <>
                  <SetSymbol setCode={currentSet.code} iconSvgUri={currentSet.icon_svg_uri} size="sm" />
                  <div className="text-left flex items-center gap-1.5">
                    <span className="font-mono text-xs font-bold text-violet-600 dark:text-cyan-300">{currentSet.code}</span>
                    <span className="text-xs font-medium text-slate-700 dark:text-slate-200 truncate max-w-[110px] @[1200px]/navbar:max-w-[140px] hidden @[920px]/navbar:inline">
                      {currentSet.name}
                    </span>
                  </div>
                </>
              ) : (
                <div className="flex items-center gap-1.5 font-bold text-xs">
                  <span className="w-2 h-2 rounded-full bg-amber-300 animate-ping" />
                  <span>Choose Set</span>
                </div>
              )}
              <ChevronDown className={`w-3.5 h-3.5 transition-colors shrink-0 ${currentSet ? 'text-slate-400 group-hover:text-slate-700 dark:group-hover:text-slate-200' : 'text-white'}`} aria-hidden="true" />
            </button>

            {/* User Profile / Auth Button with Semantic Sync Status Dot */}
            {currentUser ? (
              <button
                type="button"
                onClick={onOpenAuthModal}
                aria-label={`Account: ${currentUser.name}`}
                className="nav-icon-btn flex items-center justify-center gap-1.5 @[1040px]/navbar:gap-2 p-1 @[1040px]/navbar:pl-1.5 @[1040px]/navbar:pr-3 @[1040px]/navbar:py-1 bg-slate-100 dark:bg-slate-900 hover:bg-slate-200 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl transition-all shadow-xs cursor-pointer group shrink-0 whitespace-nowrap touch-manipulation"
                title={`Account: ${currentUser.name} • Cloud Sync: ${syncStatus} • v${__APP_VERSION__}`}
              >
                <div className="relative shrink-0">
                  {currentUser.avatarUrl && !avatarError ? (
                    <img
                      src={currentUser.avatarUrl}
                      alt={currentUser.name}
                      referrerPolicy="no-referrer"
                      onError={() => setAvatarError(true)}
                      className="w-6 h-6 rounded-lg object-cover border border-slate-300 dark:border-slate-700 shrink-0"
                    />
                  ) : (
                    <div
                      className="w-6 h-6 rounded-lg flex items-center justify-center font-bold text-xs text-white shadow-xs font-heading shrink-0"
                      style={{ backgroundColor: currentUser.avatarColor || '#8b5cf6' }}
                    >
                      {currentUser.name.charAt(0).toUpperCase()}
                    </div>
                  )}

                  {/* Semantic Live Sync Status Indicator Dot */}
                  <span
                    className={`absolute -bottom-0.5 -right-0.5 w-2 h-2 rounded-full ring-2 ring-white dark:ring-[#090a0d] ${
                      syncStatus === 'synced'
                        ? 'bg-emerald-500'
                        : syncStatus === 'syncing'
                        ? 'bg-cyan-500 animate-pulse'
                        : syncStatus === 'offline'
                        ? 'bg-amber-500'
                        : syncStatus === 'error'
                        ? 'bg-rose-500'
                        : 'bg-emerald-500'
                    }`}
                    title={`Cloud Sync: ${syncStatus}`}
                  />
                </div>

                <span className="hidden @[1040px]/navbar:inline text-xs font-semibold text-slate-700 dark:text-slate-200 group-hover:text-slate-900 dark:group-hover:text-white max-w-[100px] @[1200px]/navbar:max-w-[120px] truncate">
                  {currentUser.name}
                </span>
              </button>
            ) : (
              <button
                type="button"
                onClick={onOpenAuthModal}
                className="px-2.5 @[640px]/navbar:px-3 py-1.5 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-xs font-bold transition-all shadow-xs cursor-pointer flex items-center gap-1.5 shrink-0 touch-manipulation"
              >
                <span>Sign In</span>
              </button>
            )}

            {/* App Version Badge beside User Profile Chip */}
            <span
              className="hidden @[1180px]/navbar:inline text-[10px] font-mono text-slate-400 dark:text-slate-500 shrink-0 select-none pl-0.5"
              title={`MTG Limited IQ v${__APP_VERSION__}`}
            >
              v{__APP_VERSION__}
            </span>
          </div>
        </div>
        </div>
      </div>
    </header>
  );
};

export default Navbar;
