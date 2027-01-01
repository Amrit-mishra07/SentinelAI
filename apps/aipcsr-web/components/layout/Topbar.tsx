'use client';

import React, { useState, useRef, useEffect } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Menu, Search, Bell } from 'lucide-react';

export const Topbar: React.FC<{ onMenuClick: () => void }> = ({ onMenuClick }) => {
  const pathname = usePathname();
  const [showNotifications, setShowNotifications] = useState(false);
  const notifRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (notifRef.current && !notifRef.current.contains(event.target as Node)) {
        setShowNotifications(false);
      }
    };
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setShowNotifications(false);
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleEscape);
    };
  }, []);

  const formatTitle = (path: string) => {
    if (path.startsWith('/dashboard')) return 'Dashboard';
    if (path.startsWith('/repositories')) return 'Repositories';
    if (path.startsWith('/scans')) return 'Scans';
    if (path.startsWith('/reports')) return 'Reports';
    if (path.startsWith('/patches')) return 'AI Patches';
    if (path.startsWith('/settings')) return 'Settings';
    return 'SentinelAI';
  };

  const openSearch = () => {
    window.dispatchEvent(new Event('sentinelai:open-search'));
  };

  return (
    <header className="sticky top-0 z-30 flex h-14 w-full items-center justify-between border-b border-sentinel-border-muted bg-sentinel-panel px-4 md:px-6 no-print">
      <div className="flex items-center min-w-0">
        <button
          type="button"
          onClick={onMenuClick}
          aria-label="Open navigation menu"
          className="mr-3 p-1.5 rounded-md text-sentinel-text-secondary hover:text-sentinel-text-primary hover:bg-sentinel-elevated md:hidden focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sentinel-accent transition-colors duration-100"
        >
          <Menu className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />
        </button>
        <span className="text-[15px] font-semibold text-sentinel-text-primary tracking-tight truncate">
          {formatTitle(pathname)}
        </span>
      </div>

      <div className="flex items-center gap-2 sm:gap-3">
        <button
          type="button"
          onClick={openSearch}
          className="flex items-center px-2.5 py-1.5 bg-sentinel-inset border border-sentinel-border rounded-md text-[12px] text-sentinel-text-tertiary hover:text-sentinel-text-secondary hover:border-sentinel-text-tertiary transition-colors duration-100 w-36 sm:w-56 justify-between focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sentinel-accent"
          aria-label="Open command search"
        >
          <span className="flex items-center gap-2 min-w-0">
            <Search className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
            <span className="truncate">Search…</span>
          </span>
          <kbd className="hidden sm:inline-block px-1.5 py-0.5 rounded border border-sentinel-border-muted bg-sentinel-panel text-[10px] font-mono text-sentinel-text-secondary">
            ⌘K
          </kbd>
        </button>

        <div className="relative" ref={notifRef}>
          <button
            type="button"
            onClick={() => setShowNotifications((prev) => !prev)}
            aria-label="Notifications"
            aria-expanded={showNotifications}
            className="text-sentinel-text-secondary hover:text-sentinel-text-primary transition-colors duration-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sentinel-accent rounded-md p-1.5 hover:bg-sentinel-elevated"
          >
            <Bell className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
          </button>

          {showNotifications && (
            <div
              role="region"
              aria-label="Notifications"
              className="absolute right-0 mt-2 w-72 bg-sentinel-panel border border-sentinel-border rounded-lg shadow-lg overflow-hidden z-50"
            >
              <div className="px-3.5 py-2.5 border-b border-sentinel-border-muted flex justify-between items-center">
                <h2 className="text-[13px] font-semibold text-sentinel-text-primary">Notifications</h2>
                <Link
                  href="/settings"
                  onClick={() => setShowNotifications(false)}
                  className="text-[11px] text-sentinel-accent hover:underline"
                >
                  Preferences
                </Link>
              </div>
              <div className="px-4 py-6 text-center space-y-1.5">
                <p className="text-[13px] text-sentinel-text-primary font-medium">No unread notifications</p>
                <p className="text-[12px] text-sentinel-text-secondary">
                  Configure opt-in email delivery under Settings when SMTP is enabled.
                </p>
              </div>
            </div>
          )}
        </div>
      </div>
    </header>
  );
};
