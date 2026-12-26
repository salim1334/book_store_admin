'use client';

import { Menu } from 'lucide-react';
import type { Ref } from 'react';
import { Button } from '@/components/ui/button';
import { GlobalSearch } from './global-search';
import { useThemePreference, type ThemePreference } from '@/components/theme/theme-provider';

interface HeaderProps {
  userName: string;
  userEmail: string;
  onMenuClick?: () => void;
  menuButtonRef?: Ref<HTMLButtonElement>;
  menuExpanded?: boolean;
}

export function Header({ userName, userEmail, onMenuClick, menuButtonRef, menuExpanded = false }: HeaderProps) {
  const { theme, setTheme } = useThemePreference();
  return (
    <header className="mobile-safe-area-header sticky top-0 z-10 flex h-16 items-center gap-3 border-b bg-background px-4 md:px-6">
      {onMenuClick && (
        <Button
          variant="ghost"
          size="icon"
          className="md:hidden h-11 w-11 shrink-0"
          onClick={onMenuClick}
          ref={menuButtonRef}
          aria-label={menuExpanded ? 'Close navigation' : 'Open navigation'}
          aria-expanded={menuExpanded}
          aria-controls="primary-navigation"
          aria-haspopup="dialog"
        >
          <Menu className="h-5 w-5" />
        </Button>
      )}

      <div className="flex-1 min-w-0">
        <GlobalSearch />
      </div>

      <div className="flex items-center gap-3 shrink-0">
        <select
          aria-label="Color theme"
          className="min-h-11 w-[88px] rounded-md border border-input bg-background px-1 text-xs text-foreground sm:w-auto sm:px-2 sm:text-sm"
          value={theme}
          onChange={(event) => setTheme(event.target.value as ThemePreference)}
        >
          <option value="system">System</option>
          <option value="light">Light</option>
          <option value="dark">Dark</option>
        </select>
        <div className="hidden md:flex md:flex-col md:items-end md:leading-tight">
          <p className="text-sm font-medium">{userName}</p>
          <p className="text-xs text-muted-foreground">{userEmail}</p>
        </div>
        <div className="h-9 w-9 md:h-10 md:w-10 rounded-full bg-linear-to-br from-emerald-500 to-green-600 flex items-center justify-center text-white font-semibold shadow-sm">
          {userName.charAt(0).toUpperCase()}
        </div>
      </div>
    </header>
  );
}
