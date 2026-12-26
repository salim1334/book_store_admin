import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

interface FormMessageProps {
  children: ReactNode;
  type?: 'error' | 'success' | 'info';
  className?: string;
}

const styles = {
  error: 'border-destructive/30 bg-destructive/10 text-destructive',
  success: 'border-emerald-600/30 bg-emerald-500/10 text-emerald-800 dark:text-emerald-200',
  info: 'border-border bg-muted text-foreground',
};

export function FormMessage({ children, type = 'error', className }: FormMessageProps) {
  return (
    <div
      className={cn('rounded-md border p-3 text-sm', styles[type], className)}
      role={type === 'error' ? 'alert' : 'status'}
    >
      {children}
    </div>
  );
}
