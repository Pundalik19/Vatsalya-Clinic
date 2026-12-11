import { createContext, useCallback, useContext, useMemo, useState, type PropsWithChildren } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Check, X } from 'lucide-react-native';
import { theme } from '@/constants/theme';
import { setApiToastHandler } from '@/lib/api';
import { useEffect } from 'react';

type ToastTone = 'success' | 'error' | 'info';
type Toast = { id: number; tone: ToastTone; message: string };
type ToastContextValue = { showToast: (message: string, tone?: ToastTone) => void };

const ToastContext = createContext<ToastContextValue | null>(null);

export function ToastProvider({ children }: PropsWithChildren) {
  const [toast, setToast] = useState<Toast | null>(null);
  const showToast = useCallback((message: string, tone: ToastTone = 'info') => {
    const id = Date.now();
    setToast({ id, tone, message });
    setTimeout(() => setToast((current) => current?.id === id ? null : current), 5000);
  }, []);
  const value = useMemo(() => ({ showToast }), [showToast]);
  useEffect(() => {
    setApiToastHandler(showToast);
    return () => setApiToastHandler(null);
  }, [showToast]);
  return (
    <ToastContext.Provider value={value}>
      {children}
      {toast ? (
        <View pointerEvents="box-none" style={styles.overlay}>
          <Pressable onPress={() => setToast(null)} style={[styles.toast, styles[`toast_${toast.tone}`]]}>
            {toast.tone === 'success' ? <Check size={18} color={theme.color.green} /> : null}
            {toast.tone === 'error' ? <X size={18} color={theme.color.danger} /> : null}
            <Text style={styles.text}>{toast.message}</Text>
          </Pressable>
        </View>
      ) : null}
    </ToastContext.Provider>
  );
}

export function useToast() {
  const context = useContext(ToastContext);
  if (!context) throw new Error('useToast must be used inside ToastProvider');
  return context;
}

const styles = StyleSheet.create({
  overlay: { position: 'absolute', top: 18, left: 16, right: 16, zIndex: 1000, alignItems: 'center' },
  toast: { maxWidth: 620, width: '100%', minHeight: 54, borderRadius: 18, paddingHorizontal: 17, paddingVertical: 13, flexDirection: 'row', alignItems: 'center', gap: 10, ...theme.shadow.card },
  toast_success: { backgroundColor: theme.color.mint, borderWidth: 1, borderColor: theme.color.mintDark },
  toast_error: { backgroundColor: theme.color.coralSoft, borderWidth: 1, borderColor: theme.color.coral },
  toast_info: { backgroundColor: theme.color.white, borderWidth: 1, borderColor: theme.color.line },
  text: { flex: 1, color: theme.color.ink, fontSize: 14, lineHeight: 20, fontWeight: '700' },
});
