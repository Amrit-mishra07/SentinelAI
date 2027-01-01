'use client';

import React, { useState, useEffect } from 'react';
import { Sidebar } from './Sidebar';
import { Topbar } from './Topbar';
import { usePathname, useRouter } from 'next/navigation';
import { CommandPalette } from '../ui/CommandPalette';
import { useAuth } from '../../hooks/useAuth';

export const AppShell: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const pathname = usePathname();
  const router = useRouter();
  const { token, loading } = useAuth();

  useEffect(() => {
    if (!loading && !token && pathname !== '/login' && pathname !== '/register') {
      router.push('/login');
    }
  }, [loading, token, pathname, router]);

  if (pathname === '/login' || pathname === '/register') {
    return <>{children}</>;
  }

  if (loading || !token) {
    return (
      <div className="min-h-screen bg-sentinel-base flex items-center justify-center">
        <div className="w-5 h-5 rounded-full border-2 border-sentinel-border border-t-sentinel-accent animate-spin" role="status" aria-label="Loading workspace" />
      </div>
    );
  }

  return (
    <div className="flex min-h-screen bg-sentinel-base text-sentinel-text-primary">
      <Sidebar isOpen={sidebarOpen} onClose={() => setSidebarOpen(false)} />

      <div className="flex-1 flex flex-col min-w-0 md:ml-[220px]">
        <Topbar onMenuClick={() => setSidebarOpen(true)} />

        <main className="flex-1 py-6 px-4 md:px-6">
          <div className="w-full max-w-[1440px] mx-auto">
            {children}
          </div>
        </main>
      </div>
      <CommandPalette />
    </div>
  );
};
