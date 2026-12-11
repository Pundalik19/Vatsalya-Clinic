import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { AuthProvider } from '@/auth/AuthProvider';
import { theme } from '@/constants/theme';
import { ToastProvider } from '@/components/ToastProvider';
import { AccessibilityProvider } from '@/components/AccessibilityProvider';

export default function RootLayout() {
  return (
    <AccessibilityProvider>
      <AuthProvider>
      <StatusBar style="dark" />
      <ToastProvider>
        <Stack
          screenOptions={{
            headerShown: false,
            contentStyle: { backgroundColor: theme.color.paper },
            animation: 'fade',
          }}
        />
      </ToastProvider>
      </AuthProvider>
    </AccessibilityProvider>
  );
}
