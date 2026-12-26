import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/auth';
import { prisma } from '@/lib/db';

export async function PATCH(request: NextRequest) {
  try {
    const session = await auth();
    if (!session?.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const body: unknown = await request.json();
    if (!body || typeof body !== 'object' || !('dismissed' in body) || typeof body.dismissed !== 'boolean') {
      return NextResponse.json({ error: 'A dismissed boolean is required.' }, { status: 400 });
    }

    const user = await prisma.user.update({
      where: { id: session.user.id },
      data: { onboardingDismissedAt: body.dismissed ? new Date() : null },
      select: { onboardingDismissedAt: true },
    });

    return NextResponse.json({ dismissed: Boolean(user.onboardingDismissedAt) });
  } catch (error) {
    console.error('Failed to update onboarding preference:', error);
    return NextResponse.json({ error: 'Could not update onboarding preference.' }, { status: 500 });
  }
}
