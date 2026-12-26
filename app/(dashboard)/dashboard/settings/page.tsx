import { auth } from '@/auth';
import { redirect } from 'next/navigation';
import { PasswordResetForm } from '@/components/settings/password-reset-form';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';

export default async function SettingsPage() {
  const session = await auth();

  if (!session?.user) {
    redirect('/login');
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold tracking-tight">Settings</h1>
        <p className="mt-1 text-muted-foreground">
          Manage your account settings and preferences
        </p>
      </div>

      <div className="grid gap-6 max-w-2xl">
        {/* Profile Information */}
        <Card>
          <CardHeader>
            <CardTitle>Profile Information</CardTitle>
            <CardDescription>
              Your account details
            </CardDescription>
          </CardHeader>
          <CardContent>
            <dl className="space-y-4">
              <div>
                <dt className="text-sm font-medium text-muted-foreground">Name</dt>
                <dd className="mt-1 break-words text-sm">{session.user.name}</dd>
              </div>
              <div>
                <dt className="text-sm font-medium text-muted-foreground">Email</dt>
                <dd className="mt-1 break-all text-sm">{session.user.email}</dd>
              </div>
              <div>
                <dt className="text-sm font-medium text-muted-foreground">Role</dt>
                <dd className="mt-1 text-sm">
                  {session.user.role === 'SUPER_ADMIN' ? 'Super Admin' : 'Author'}
                </dd>
              </div>
            </dl>
          </CardContent>
        </Card>

        {/* Password Reset - Only for SuperAdmin */}
        {session.user.role === 'SUPER_ADMIN' && (
          <Card>
            <CardHeader>
              <CardTitle>Change Password</CardTitle>
              <CardDescription>
                Update your account password
              </CardDescription>
            </CardHeader>
            <CardContent>
              <PasswordResetForm userId={session.user.id} />
            </CardContent>
          </Card>
        )}

        {/* Authors cannot change password - must contact admin */}
        {session.user.role === 'AUTHOR' && (
          <Card className="border-primary/20 bg-primary/5">
            <CardContent className="pt-6">
              <p className="text-sm text-foreground">
                To change your password, please contact your administrator.
              </p>
            </CardContent>
          </Card>
        )}
      </div>
    </div>
  );
}
