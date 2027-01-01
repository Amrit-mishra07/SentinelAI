'use client';

import React, { createContext, useContext, useState, useCallback, useMemo, useRef, useEffect, ReactNode } from 'react';
import { AnimatePresence } from 'framer-motion';
import { Toast, ToastMessage, ToastType } from './Toast';

interface ToastContextType {
  success: (msg: string) => void;
  error: (msg: string) => void;
  info: (msg: string) => void;
}

const ToastContext = createContext<ToastContextType | undefined>(undefined);

export const ToastProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const timersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());

  useEffect(() => {
    const timers = timersRef.current;
    return () => {
      timers.forEach((timer) => clearTimeout(timer));
      timers.clear();
    };
  }, []);

  const dismissToast = useCallback((id: string) => {
    const timer = timersRef.current.get(id);
    if (timer) {
      clearTimeout(timer);
      timersRef.current.delete(id);
    }
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const addToast = useCallback((type: ToastType, message: string) => {
    const id = Math.random().toString(36).substring(2, 9);
    let added = false;
    setToasts((prev) => {
      // Prevent spam: if the exact same message is already showing, don't add it again.
      if (prev.some((t) => t.message === message)) return prev;
      added = true;
      const updated = [...prev, { id, type, message }];
      if (updated.length > 3) {
        const dropped = updated.slice(0, updated.length - 3);
        dropped.forEach((item) => {
          const timer = timersRef.current.get(item.id);
          if (timer) {
            clearTimeout(timer);
            timersRef.current.delete(item.id);
          }
        });
        return updated.slice(updated.length - 3);
      }
      return updated;
    });

    const timer = setTimeout(() => {
      timersRef.current.delete(id);
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4000);
    if (added) {
      timersRef.current.set(id, timer);
    } else {
      clearTimeout(timer);
    }
  }, []);

  const success = useCallback((msg: string) => addToast('success', msg), [addToast]);
  const error = useCallback((msg: string) => addToast('error', msg), [addToast]);
  const info = useCallback((msg: string) => addToast('info', msg), [addToast]);

  const context = useMemo(() => ({ success, error, info }), [success, error, info]);

  return (
    <ToastContext.Provider value={context}>
      {children}
      <div
        aria-live="polite"
        aria-relevant="additions"
        className="fixed top-4 right-4 z-[100] flex flex-col space-y-3 pointer-events-none w-full max-w-sm sm:items-end px-4 sm:px-0"
      >
        <AnimatePresence>
          {toasts.map((toast) => (
            <Toast key={toast.id} toast={toast} onDismiss={dismissToast} />
          ))}
        </AnimatePresence>
      </div>
    </ToastContext.Provider>
  );
};

export const useToastContext = () => {
  const context = useContext(ToastContext);
  if (!context) {
    throw new Error('useToastContext must be used within a ToastProvider');
  }
  return context;
};
