'use client';

import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { Key, Loader2 } from 'lucide-react';
import { FormMessage } from '@/components/ui/form-message';

interface ResetPasswordDialogProps {
  authorId: string;
  authorName: string;
  authorEmail: string;
  onSuccess: () => void;
}

export function ResetPasswordDialog({
  authorId,
  authorName,
  authorEmail,
  onSuccess,
}: ResetPasswordDialogProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState('');
  const [success, setSuccess] = useState(false);

  const handleOpenChange = (open: boolean) => {
    if (loading && !open) return;
    setIsOpen(open);
    if (!open) {
      setError('');
      setSuccess(false);
      setNewPassword('');
      setConfirmPassword('');
    }
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError('');
    setSuccess(false);

    if (newPassword.length < 6) {
      setError('Password must be at least 6 characters.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    setLoading(true);
    try {
      const response = await fetch(`/api/authors/${authorId}/reset-password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ newPassword }),
      });

      if (!response.ok) {
        const data = await response.json();
        setError(data.error || 'Failed to reset password.');
        return;
      }

      setSuccess(true);
      setNewPassword('');
      setConfirmPassword('');
      window.setTimeout(() => {
        handleOpenChange(false);
        onSuccess();
      }, 1600);
    } catch {
      setError('An error occurred. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <Dialog open={isOpen} onOpenChange={handleOpenChange}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm" className="h-11">
          <Key className="h-4 w-4" />
          Reset Password
        </Button>
      </DialogTrigger>
      <DialogContent
        className="sm:max-w-md"
        onEscapeKeyDown={(event) => loading && event.preventDefault()}
        onInteractOutside={(event) => loading && event.preventDefault()}
      >
        <DialogHeader className="pr-10">
          <DialogTitle>Reset Password</DialogTitle>
          <DialogDescription>Set a new sign-in password for {authorName}.</DialogDescription>
        </DialogHeader>

        <div className="rounded-md border border-border bg-accent p-3">
          <p className="text-sm text-accent-foreground">
            <strong>Author:</strong> {authorName}
          </p>
          <p className="text-sm text-accent-foreground">
            <strong>Email:</strong> {authorEmail}
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="newPassword">New Password</Label>
            <Input
              id="newPassword"
              type="password"
              autoComplete="new-password"
              placeholder="Enter new password"
              value={newPassword}
              onChange={(event) => setNewPassword(event.target.value)}
              required
              disabled={loading}
              minLength={6}
            />
            <p className="text-xs text-muted-foreground">Must be at least 6 characters.</p>
          </div>

          <div className="space-y-2">
            <Label htmlFor="confirmPassword">Confirm Password</Label>
            <Input
              id="confirmPassword"
              type="password"
              autoComplete="new-password"
              placeholder="Confirm new password"
              value={confirmPassword}
              onChange={(event) => setConfirmPassword(event.target.value)}
              required
              disabled={loading}
            />
          </div>

          {error && <FormMessage>{error}</FormMessage>}
          {success && (
            <FormMessage type="success">
              Password reset successfully. The author can sign in with the new password.
            </FormMessage>
          )}

          <DialogFooter className="pt-2">
            <Button className="min-h-11" type="button" variant="outline" onClick={() => handleOpenChange(false)} disabled={loading}>
              Cancel
            </Button>
            <Button className="min-h-11" type="submit" disabled={loading}>
              {loading ? <><Loader2 className="h-4 w-4 animate-spin" /> Resetting…</> : 'Reset Password'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
