'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { RotateCcw, X } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';

export function OnboardingAction({ action }: { action: 'dismiss' | 'restart' }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const isRestart = action === 'restart';

  async function updatePreference() {
    setPending(true);
    try {
      const response = await fetch('/api/onboarding', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ dismissed: !isRestart }),
      });
      if (!response.ok) throw new Error('Could not update onboarding. Try again.');

      toast.success(isRestart ? 'Onboarding checklist restarted.' : 'Onboarding checklist dismissed.');
      if (isRestart) router.push('/dashboard');
      else router.refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not update onboarding. Try again.');
    } finally {
      setPending(false);
    }
  }

  return (
    <Button
      type="button"
      variant={isRestart ? 'outline' : 'ghost'}
      size={isRestart ? 'sm' : 'icon'}
      className={isRestart ? 'min-h-10 gap-2' : 'min-h-10 min-w-10'}
      onClick={() => void updatePreference()}
      disabled={pending}
      aria-label={isRestart ? undefined : 'Dismiss onboarding checklist'}
    >
      {isRestart ? <RotateCcw className="h-4 w-4" /> : <X className="h-4 w-4" />}
      {isRestart && 'Restart onboarding'}
    </Button>
  );
}
