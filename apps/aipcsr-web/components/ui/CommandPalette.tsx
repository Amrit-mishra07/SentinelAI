'use client';

import React, { useMemo, useRef, useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Search,
  LayoutDashboard,
  FolderGit2,
  ShieldAlert,
  FileBarChart,
  Sparkles,
  Settings,
  CornerDownLeft,
} from 'lucide-react';
import { useKeyboard } from '../../hooks/useKeyboard';

interface CommandItem {
  id: string;
  label: string;
  description: string;
  href: string;
  keywords: string;
  icon: React.ComponentType<{ className?: string; strokeWidth?: number; 'aria-hidden'?: boolean }>;
}

const COMMANDS: CommandItem[] = [
  { id: 'dashboard', label: 'Dashboard', description: 'Security metrics, recent scans, and findings overview', href: '/dashboard', keywords: 'home metrics overview summary kpi', icon: LayoutDashboard },
  { id: 'repositories', label: 'Repositories', description: 'Manage connected GitHub repositories and run scans', href: '/repositories', keywords: 'repos github connect branch', icon: FolderGit2 },
  { id: 'scans', label: 'Scans', description: 'Inspect scan runs, stages, and deterministic engines', href: '/scans', keywords: 'scan history pipeline bandit semgrep eslint', icon: ShieldAlert },
  { id: 'reports', label: 'Reports', description: 'View and download PDF security audit reports', href: '/reports', keywords: 'pdf audit summary download', icon: FileBarChart },
  { id: 'patches', label: 'AI Patches', description: 'Review suggested diffs and draft pull requests', href: '/patches', keywords: 'fix pr pull request diff remediation', icon: Sparkles },
  { id: 'settings', label: 'Settings', description: 'Theme, credentials, GitHub webhooks, and email alerts', href: '/settings', keywords: 'theme dark light token openai github oauth webhook smtp notifications', icon: Settings },
];

export const CommandPalette: React.FC = () => {
  const [isOpen, setIsOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const lastFocusedRef = useRef<HTMLElement | null>(null);
  const router = useRouter();

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return COMMANDS;
    return COMMANDS.filter((item) =>
      `${item.label} ${item.description} ${item.keywords}`.toLowerCase().includes(q)
    );
  }, [query]);

  const close = () => {
    setIsOpen(false);
    setQuery('');
    setActiveIndex(0);
  };

  const open = () => {
    if (typeof document !== 'undefined' && document.activeElement instanceof HTMLElement) {
      lastFocusedRef.current = document.activeElement;
    }
    setActiveIndex(0);
    setIsOpen(true);
  };

  const navigate = (href: string) => {
    close();
    router.push(href);
  };

  useKeyboard({
    'cmd+k': open,
    'ctrl+k': open,
    escape: () => {
      if (isOpen) close();
    },
  });

  useEffect(() => {
    window.addEventListener('sentinelai:open-search', open);
    return () => window.removeEventListener('sentinelai:open-search', open);
  }, []);

  useEffect(() => {
    if (isOpen) {
      inputRef.current?.focus();
    } else if (lastFocusedRef.current) {
      lastFocusedRef.current.focus();
      lastFocusedRef.current = null;
    }
  }, [isOpen]);

  const safeActiveIndex = filtered.length === 0 ? -1 : Math.min(activeIndex, filtered.length - 1);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown' && filtered.length > 0) {
      e.preventDefault();
      setActiveIndex((prev) => (prev + 1) % filtered.length);
    } else if (e.key === 'ArrowUp' && filtered.length > 0) {
      e.preventDefault();
      setActiveIndex((prev) => (prev - 1 + filtered.length) % filtered.length);
    } else if (e.key === 'Enter' && safeActiveIndex >= 0 && filtered[safeActiveIndex]) {
      e.preventDefault();
      navigate(filtered[safeActiveIndex].href);
    }
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <>
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.15 }}
            className="fixed inset-0 z-[100] bg-black/60 backdrop-blur-sm"
            onClick={close}
            aria-hidden="true"
          />
          <div className="fixed inset-0 z-[100] flex items-start justify-center pt-[12vh] px-4 pointer-events-none">
            <motion.div
              role="dialog"
              aria-modal="true"
              aria-label="Command palette"
              initial={{ opacity: 0, scale: 0.97, y: -12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.97, y: -12 }}
              transition={{ duration: 0.15, ease: 'easeOut' }}
              className="w-full max-w-xl bg-sentinel-panel border border-sentinel-border rounded-xl shadow-2xl overflow-hidden pointer-events-auto"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center border-b border-sentinel-border-muted px-4">
                <Search className="w-4 h-4 text-sentinel-text-secondary shrink-0" aria-hidden="true" />
                <input
                  ref={inputRef}
                  role="combobox"
                  aria-expanded="true"
                  aria-controls="command-palette-listbox"
                  aria-activedescendant={safeActiveIndex >= 0 ? `cmd-${filtered[safeActiveIndex].id}` : undefined}
                  aria-label="Jump to page"
                  value={query}
                  onChange={(e) => {
                    setQuery(e.target.value);
                    setActiveIndex(0);
                  }}
                  onKeyDown={handleKeyDown}
                  className="w-full bg-transparent border-none text-sentinel-text-primary h-12 px-3 focus:outline-none placeholder:text-sentinel-text-tertiary text-[14px]"
                  placeholder="Jump to a page (Dashboard, Repositories, Scans, Reports, Patches, Settings)..."
                />
                <button
                  type="button"
                  onClick={close}
                  aria-label="Close command palette"
                  className="bg-sentinel-elevated text-[10px] uppercase font-semibold text-sentinel-text-secondary px-2 py-1 rounded border border-sentinel-border hover:text-sentinel-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sentinel-accent transition-colors"
                >
                  ESC
                </button>
              </div>

              <div className="max-h-[50vh] overflow-y-auto p-2">
                {filtered.length === 0 ? (
                  <div className="py-8 text-center text-sentinel-text-secondary text-[13px]">
                    No matching pages for &quot;<span className="text-sentinel-text-primary">{query}</span>&quot;
                  </div>
                ) : (
                  <ul id="command-palette-listbox" role="listbox" aria-label="Navigation commands" className="space-y-0.5">
                    {filtered.map((item, idx) => {
                      const Icon = item.icon;
                      const selected = idx === safeActiveIndex;
                      return (
                        <li
                          key={item.id}
                          id={`cmd-${item.id}`}
                          role="option"
                          aria-selected={selected}
                        >
                          <button
                            type="button"
                            onMouseEnter={() => setActiveIndex(idx)}
                            onClick={() => navigate(item.href)}
                            className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sentinel-accent ${
                              selected
                                ? 'bg-sentinel-accent-subtle text-sentinel-text-primary'
                                : 'text-sentinel-text-secondary hover:bg-sentinel-elevated hover:text-sentinel-text-primary'
                            }`}
                          >
                            <Icon
                              className={`w-4 h-4 shrink-0 ${selected ? 'text-sentinel-accent' : 'text-sentinel-text-tertiary'}`}
                              strokeWidth={1.75}
                              aria-hidden={true}
                            />
                            <div className="min-w-0 flex-1">
                              <div className="text-[13px] font-medium text-sentinel-text-primary truncate">{item.label}</div>
                              <div className="text-[11px] text-sentinel-text-secondary truncate">{item.description}</div>
                            </div>
                            {selected && <CornerDownLeft className="w-3.5 h-3.5 text-sentinel-accent shrink-0" aria-hidden="true" />}
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>

              <div className="flex items-center justify-end gap-4 px-4 py-2 border-t border-sentinel-border-muted bg-sentinel-inset text-[11px] text-sentinel-text-secondary">
                <span className="inline-flex items-center gap-1.5">
                  <kbd className="px-1.5 py-0.5 rounded bg-sentinel-panel border border-sentinel-border text-[10px] font-mono">↑ ↓</kbd>
                  Navigate
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <kbd className="px-1.5 py-0.5 rounded bg-sentinel-panel border border-sentinel-border text-[10px] font-mono">↵</kbd>
                  Open
                </span>
              </div>
            </motion.div>
          </div>
        </>
      )}
    </AnimatePresence>
  );
};
