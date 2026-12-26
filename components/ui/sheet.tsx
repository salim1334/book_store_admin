'use client';

import * as React from 'react';
import * as DialogPrimitive from '@radix-ui/react-dialog';
import { cn } from '@/lib/utils';
import {
  Dialog,
  DialogClose,
  DialogDescription,
  DialogHeader,
  DialogOverlay,
  DialogPortal,
  DialogTitle,
  DialogTrigger,
} from './dialog';

type SheetSide = 'top' | 'right' | 'bottom' | 'left';

const sideClasses: Record<SheetSide, string> = {
  top: 'inset-x-0 left-0 right-0 top-0 max-h-[85dvh] w-full max-w-none translate-x-0 translate-y-0 rounded-b-xl border-b',
  right: 'inset-y-0 left-auto right-0 h-dvh w-[min(24rem,calc(100vw-1rem))] max-w-none translate-x-0 translate-y-0 rounded-l-xl border-l',
  bottom: 'inset-x-0 bottom-0 left-0 right-0 top-auto max-h-[85dvh] w-full max-w-none translate-x-0 translate-y-0 rounded-t-xl border-t',
  left: 'inset-y-0 left-0 right-auto h-dvh w-[min(24rem,calc(100vw-1rem))] max-w-none translate-x-0 translate-y-0 rounded-r-xl border-r',
};

type SheetContentProps = React.ComponentPropsWithoutRef<typeof DialogPrimitive.Content> & {
  side?: SheetSide;
  showCloseButton?: boolean;
};

const SheetContent = React.forwardRef<
  React.ElementRef<typeof DialogPrimitive.Content>,
  SheetContentProps
>(({ side = 'right', className, children, showCloseButton = true, ...props }, ref) => (
  <DialogPortal>
    <DialogOverlay />
    <DialogPrimitive.Content
      ref={ref}
      data-slot="sheet-content"
      className={cn(
        'fixed z-50 grid gap-4 overflow-y-auto border bg-background p-5 text-foreground shadow-xl outline-none data-[state=open]:animate-in data-[state=closed]:animate-out',
        sideClasses[side],
        side === 'left' && '[&_[data-dialog-close]]:left-3 [&_[data-dialog-close]]:right-auto',
        className,
      )}
      {...props}
    >
      {children}
      {showCloseButton && (
        <DialogPrimitive.Close
          data-dialog-close
          className="absolute right-3 top-3 inline-flex h-11 w-11 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          aria-label="Close panel"
        >
          <span aria-hidden="true">×</span>
        </DialogPrimitive.Close>
      )}
    </DialogPrimitive.Content>
  </DialogPortal>
));
SheetContent.displayName = DialogPrimitive.Content.displayName;

export {
  DialogClose as SheetClose,
  DialogDescription as SheetDescription,
  DialogHeader as SheetHeader,
  SheetContent,
  DialogTitle as SheetTitle,
  Dialog as Sheet,
  DialogTrigger as SheetTrigger,
};
