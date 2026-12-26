'use client';

import { useState, createContext, useContext, useEffect, useRef, useCallback } from 'react';
import { Sidebar } from './sidebar';
import { Header } from './header';
import { cn } from '@/lib/utils';

interface SidebarContextType {
  collapsed: boolean;
  toggleCollapsed: () => void;
}

const SidebarContext = createContext<SidebarContextType | undefined>(undefined);

export const useSidebar = () => {
  const context = useContext(SidebarContext);
  if (!context)
    throw new Error('useSidebar must be used within SidebarProvider');
  return context;
};

interface SidebarProviderProps {
  children: React.ReactNode;
  userRole: string;
  userName?: string | null;
  userEmail?: string | null;
  onLogout: () => void;
}

export function SidebarProvider({
  children,
  userRole,
  userName,
  userEmail,
  onLogout,
}: SidebarProviderProps) {
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const mobileMenuButtonRef = useRef<HTMLButtonElement>(null);
  const wasMobileOpen = useRef(false);

  // On component mount, read the collapsed state from localStorage
  useEffect(() => {
    const saved = localStorage.getItem('sidebar-collapsed');
    if (saved === 'true' || saved === 'false') {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setCollapsed(saved === 'true');
    }
  }, []);

  const toggleCollapsed = () => {
    setCollapsed((prev) => {
      const newState = !prev;
      try {
        localStorage.setItem('sidebar-collapsed', String(newState));
      } catch {
        // The in-memory state still works when browser storage is unavailable.
      }
      return newState;
    });
  };

  const openMobile = useCallback(() => setMobileOpen(true), []);
  const closeMobile = useCallback(() => setMobileOpen(false), []);

  useEffect(() => {
    if (mobileOpen) {
      wasMobileOpen.current = true;
      const previousOverflow = document.body.style.overflow;
      document.body.style.overflow = 'hidden';
      return () => {
        document.body.style.overflow = previousOverflow;
      };
    }

    if (wasMobileOpen.current) {
      wasMobileOpen.current = false;
      requestAnimationFrame(() => mobileMenuButtonRef.current?.focus());
    }
  }, [mobileOpen]);

  const handleLogout = () => {
    closeMobile();
    onLogout();
  };

  return (
    <SidebarContext.Provider value={{ collapsed, toggleCollapsed }}>
      <div className="flex h-dvh overflow-hidden">
        <Sidebar
          userRole={userRole}
          onLogout={handleLogout}
          collapsed={collapsed}
          onToggle={toggleCollapsed}
          mobileOpen={mobileOpen}
          onMobileClose={closeMobile}
        />
        <div
          className={cn(
            'flex flex-1 flex-col overflow-hidden transition-all duration-300 w-full',
            collapsed ? 'md:ml-16' : 'md:ml-64', // adjust for sidebar width on desktop
          )}
        >
          <Header
            userName={userName!}
            userEmail={userEmail!}
            onMenuClick={openMobile}
            menuButtonRef={mobileMenuButtonRef}
            menuExpanded={mobileOpen}
          />
          <main className="mobile-safe-area-content min-w-0 flex-1 overflow-y-auto bg-background p-3 sm:p-4 md:p-6 xl:p-8">
            {children}
          </main>
        </div>
      </div>
    </SidebarContext.Provider>
  );
}
