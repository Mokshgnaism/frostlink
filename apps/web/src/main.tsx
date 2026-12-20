import '@fontsource-variable/atkinson-hyperlegible-next';
import '@fontsource-variable/overpass';
import '@fontsource/poppins/latin-400.css';
import '@fontsource/poppins/latin-500.css';
import '@fontsource/poppins/latin-600.css';
import '@fontsource/poppins/latin-700.css';
import './styles.css';
import './i18n.ts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { I18nextProvider } from 'react-i18next';
import { RouterProvider } from 'react-router';
import { router } from './app/router.tsx';
import { ToastProvider } from './components/ui/toast.tsx';
import { ApiError } from './lib/api.ts';
import { i18n } from './i18n.ts';
import { THEME } from './theme.ts';

document.documentElement.classList.toggle('theme-winter', THEME === 'winter');

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      // Don't retry what will fail the same way again (403, 404, 400).
      retry: (count, error) =>
        !(error instanceof ApiError && error.status >= 400 && error.status < 500) && count < 2,
      refetchOnWindowFocus: true,
    },
  },
});

const root = document.getElementById('root');
if (!root) throw new Error('No #root element');

createRoot(root).render(
  <StrictMode>
    <I18nextProvider i18n={i18n}>
      <QueryClientProvider client={queryClient}>
        <ToastProvider>
          <RouterProvider router={router} />
        </ToastProvider>
      </QueryClientProvider>
    </I18nextProvider>
  </StrictMode>,
);
