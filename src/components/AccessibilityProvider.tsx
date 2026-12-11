import { createContext, useContext, useEffect, useMemo, useState, type PropsWithChildren } from 'react';

type Language = 'English' | 'हिन्दी' | 'मराठी';
type AccessibilityContextValue = {
  scale: number;
  language: Language;
  hearingHelp: boolean;
  increaseText: () => void;
  decreaseText: () => void;
  cycleLanguage: () => Language;
  setLanguage: (language: Language) => void;
  toggleHearingHelp: () => void;
};

const AccessibilityContext = createContext<AccessibilityContextValue | null>(null);
const languages: Language[] = ['English', 'हिन्दी', 'मराठी'];

export function AccessibilityProvider({ children }: PropsWithChildren) {
  const [scale, setScale] = useState(1);
  const [language, setLanguage] = useState<Language>('English');
  const [hearingHelp, setHearingHelp] = useState(false);

  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.body.style.zoom = String(scale);
      document.body.dataset.hearingHelp = hearingHelp ? 'on' : 'off';
    }
  }, [scale, hearingHelp]);

  const value = useMemo(() => ({
    scale,
    language,
    hearingHelp,
    increaseText: () => setScale((current) => Math.min(1.25, Number((current + 0.1).toFixed(2)))),
    decreaseText: () => setScale((current) => Math.max(0.9, Number((current - 0.1).toFixed(2)))),
    cycleLanguage: () => {
      const next = languages[(languages.indexOf(language) + 1) % languages.length];
      setLanguage(next);
      return next;
    },
    setLanguage,
    toggleHearingHelp: () => setHearingHelp((current) => !current),
  }), [hearingHelp, language, scale]);

  return <AccessibilityContext.Provider value={value}>{children}</AccessibilityContext.Provider>;
}

export function useAccessibility() {
  const value = useContext(AccessibilityContext);
  if (!value) throw new Error('useAccessibility must be used inside AccessibilityProvider');
  return value;
}
