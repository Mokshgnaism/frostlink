// A short confirmation after an action, repeating its name: "Save home" → "Home saved".
import { createContext, useCallback, useContext, useState, type ReactNode } from 'react';
import { CheckIcon } from './icons.tsx';

const ToastContext = createContext<(message: string) => void>(() => undefined);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [message, setMessage] = useState<string | null>(null);
  const show = useCallback((text: string) => {
    setMessage(text);
    window.setTimeout(() => {
      setMessage((current) => (current === text ? null : current));
    }, 3200);
  }, []);
  return (
    <ToastContext.Provider value={show}>
      {children}
      <div
        aria-live="polite"
        className="pointer-events-none fixed inset-x-0 top-16 z-40 flex justify-center px-4"
      >
        {message ? (
          <p className="flex items-center gap-2 rounded-full bg-frost px-4 py-2.5 font-semibold text-night ring-1 ring-night">
            <CheckIcon size={20} />
            {message}
          </p>
        ) : null}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  return useContext(ToastContext);
}
