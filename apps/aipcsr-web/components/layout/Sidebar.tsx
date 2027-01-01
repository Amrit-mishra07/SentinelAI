'use client';

import React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  LayoutDashboard,
  FolderGit2,
  ShieldAlert,
  FileBarChart,
  Sparkles,
  Settings,
  ChevronRight,
  ShieldCheck,
} from 'lucide-react';
import { cn } from '../../lib/utils';
import { ProfileModal } from '../../features/auth/ProfileModal';
import { useAuth } from '../../hooks/useAuth';

export const Sidebar: React.FC<{ isOpen: boolean; onClose: () => void }> = ({ isOpen, onClose }) => {
  const pathname = usePathname();
  const [profileOpen, setProfileOpen] = React.useState(false);
  const { user } = useAuth();

  const navItems = [
    { label: 'Dashboard', href: '/dashboard', icon: LayoutDashboard },
    { label: 'Repositories', href: '/repositories', icon: FolderGit2 },
    { label: 'Scans', href: '/scans', icon: ShieldAlert },
    { label: 'Reports', href: '/reports', icon: FileBarChart },
    { label: 'AI Patches', href: '/patches', icon: Sparkles },
  ];

  const isSettingsActive = pathname.startsWith('/settings');

  return (
    <>
      {isOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/60 md:hidden"
          onClick={onClose}
          aria-hidden="true"
        />
      )}

      <aside
        aria-label="Primary navigation"
        className={cn(
          'fixed top-0 left-0 z-50 h-full w-[220px] bg-sentinel-panel border-r border-sentinel-border transform transition-transform duration-200 ease-out md:translate-x-0 flex flex-col no-print',
          isOpen ? 'translate-x-0 visible pointer-events-auto' : '-translate-x-full invisible pointer-events-none md:visible md:pointer-events-auto'
        )}
      >
        <div className="flex items-center h-14 px-5 border-b border-sentinel-border-muted">
          <Link
            href="/dashboard"
            onClick={onClose}
            className="flex items-center gap-2.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sentinel-accent rounded"
          >
            <ShieldCheck className="w-5 h-5 text-sentinel-accent shrink-0" strokeWidth={1.75} aria-hidden="true" />
            <span className="text-[15px] font-semibold tracking-tight text-sentinel-text-primary">
              SentinelAI
            </span>
          </Link>
        </div>

        <nav className="flex-1 py-3 px-2 overflow-y-auto space-y-0.5">
          {navItems.map((item) => {
            const isActive = pathname.startsWith(item.href);
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={onClose}
                aria-current={isActive ? 'page' : undefined}
                className={cn(
                  'relative flex items-center gap-2.5 px-3 py-2 rounded-md transition-colors duration-100 text-[13px] font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sentinel-accent',
                  isActive
                    ? 'bg-sentinel-accent-subtle text-sentinel-text-primary'
                    : 'text-sentinel-text-secondary hover:bg-sentinel-elevated hover:text-sentinel-text-primary'
                )}
              >
                {isActive && (
                  <span
                    className="absolute left-0 top-1.5 bottom-1.5 w-[2px] rounded-full bg-sentinel-accent"
                    aria-hidden="true"
                  />
                )}
                <Icon
                  className={cn('w-4 h-4 shrink-0', isActive ? 'text-sentinel-accent' : 'text-sentinel-text-tertiary')}
                  strokeWidth={1.75}
                  aria-hidden="true"
                />
                {item.label}
              </Link>
            );
          })}
        </nav>

        <div className="p-2 border-t border-sentinel-border-muted mt-auto space-y-1">
          <Link
            href="/settings"
            onClick={onClose}
            aria-current={isSettingsActive ? 'page' : undefined}
            className={cn(
              'relative flex items-center gap-2.5 px-3 py-2 rounded-md transition-colors duration-100 text-[13px] font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sentinel-accent',
              isSettingsActive
                ? 'bg-sentinel-accent-subtle text-sentinel-text-primary'
                : 'text-sentinel-text-secondary hover:bg-sentinel-elevated hover:text-sentinel-text-primary'
            )}
          >
            {isSettingsActive && (
              <span
                className="absolute left-0 top-1.5 bottom-1.5 w-[2px] rounded-full bg-sentinel-accent"
                aria-hidden="true"
              />
            )}
            <Settings
              className={cn('w-4 h-4 shrink-0', isSettingsActive ? 'text-sentinel-accent' : 'text-sentinel-text-tertiary')}
              strokeWidth={1.75}
              aria-hidden="true"
            />
            Settings
          </Link>

          <button
            type="button"
            onClick={() => setProfileOpen(true)}
            className="w-full flex items-center gap-2.5 px-3 py-2 hover:bg-sentinel-elevated rounded-md transition-colors duration-100 group text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sentinel-accent"
            aria-label="Open account menu"
          >
            <span className="w-6 h-6 rounded-full bg-sentinel-accent-subtle border border-sentinel-accent/40 flex items-center justify-center text-[10px] font-semibold text-sentinel-accent uppercase shrink-0">
              {user?.email?.substring(0, 2) || 'U'}
            </span>
            <span className="text-[12px] font-medium text-sentinel-text-secondary truncate min-w-0 flex-1 group-hover:text-sentinel-text-primary">
              {user?.email || 'Account'}
            </span>
            <ChevronRight className="w-3.5 h-3.5 text-sentinel-text-tertiary shrink-0" aria-hidden="true" />
          </button>
        </div>
      </aside>

      <ProfileModal isOpen={profileOpen} onClose={() => setProfileOpen(false)} />
    </>
  );
};
