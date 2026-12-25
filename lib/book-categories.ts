import { createHash } from 'node:crypto';
import { Prisma } from '@prisma/client';
import { z } from 'zod';
import { auth } from '@/auth';
import { prisma } from '@/lib/db';
import { NextResponse } from 'next/server';

export const categoryPublicFields = {
  id: true, nameAm: true, nameAr: true, nameEn: true,
  isSystem: true, sortOrder: true,
} satisfies Prisma.CategorySelect;

const label = z.string().trim().min(1).max(100)
  .transform((value) => value.normalize('NFC'));
export const categoryInput = z.object({
  nameAm: label, nameAr: label, nameEn: label,
  sortOrder: z.number().int().min(0).max(1000000),
}).strict();

function labelKey(value: string) {
  return createHash('sha256').update(
    value.normalize('NFC').trim().replace(/\s+/gu, ' ').toLowerCase(),
  ).digest('hex');
}

export function categoryKeys(data: { nameAm: string; nameAr: string; nameEn: string }) {
  return {
    nameAmKey: labelKey(data.nameAm),
    nameArKey: labelKey(data.nameAr),
    nameEnKey: labelKey(data.nameEn),
  };
}

export function listCategories() {
  return prisma.category.findMany({
    select: categoryPublicFields,
    orderBy: [{ isSystem: 'desc' }, { sortOrder: 'asc' }, { id: 'asc' }],
  });
}

// Compare against the browser-facing host. Next may normalize request.url to
// localhost in development even when the browser used 127.0.0.1 or a LAN host.
function hasSameOrigin(request: Request) {
  try {
    const originHeader = request.headers.get('origin');
    if (!originHeader) return false;
    const origin = new URL(originHeader);
    const requestUrl = new URL(request.url);
    const host = request.headers.get('host') || requestUrl.host;
    const configured = process.env.AUTH_URL || process.env.NEXTAUTH_URL;
    const publicUrl = configured ? new URL(configured) : null;
    // Use the configured scheme for a matching public host behind a proxy.
    const protocol = publicUrl?.host.toLowerCase() === host.toLowerCase()
      ? publicUrl.protocol : requestUrl.protocol;
    const target = new URL(protocol + '//' + host);
    return (protocol === 'http:' || protocol === 'https:') &&
      origin.origin === target.origin && originHeader === origin.origin;
  } catch {
    return false;
  }
}

// Cookie-authenticated mutations require a same-origin browser request.
export async function requireBookActor(request: Request, mutation = true) {
  const session = await auth();
  if (!session?.user?.id) {
    return { error: NextResponse.json({ error: 'Unauthorized' }, { status: 401 }) };
  }
  const user = await prisma.user.findUnique({
    where: { id: session.user.id }, select: { role: true, isActive: true },
  });
  if (!user?.isActive) {
    return { error: NextResponse.json({ error: 'Forbidden' }, { status: 403 }) };
  }
  if (!mutation) return { actorId: session.user.id, role: user.role };
  if (!hasSameOrigin(request)) {
    return { error: NextResponse.json({
      error: 'Request origin does not match this dashboard. Reload the dashboard and try again.',
    }, { status: 403 }) };
  }
  return { actorId: session.user.id, role: user.role };
}

export async function requireCategoryAdmin(request: Request, mutation = true) {
  const actor = await requireBookActor(request, mutation);
  if (actor.error) return { error: actor.error };
  if (actor.role !== 'SUPER_ADMIN') {
    return { error: NextResponse.json({ error: 'Forbidden' }, { status: 403 }) };
  }
  return { actorId: actor.actorId };
}

export function categoryError(error: unknown) {
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    if (error.code === 'P2002') {
      return NextResponse.json({ error: 'A category with one of these names already exists.' }, { status: 409 });
    }
    if (error.code === 'P2003') {
      return NextResponse.json({ error: 'This category is still assigned to books.' }, { status: 409 });
    }
    if (error.code === 'P2025') {
      return NextResponse.json({ error: 'Category not found.' }, { status: 404 });
    }
  }
  console.error('Category operation failed', error);
  return NextResponse.json({ error: 'Category operation failed.' }, { status: 500 });
}

export function categoryAuditData(data: { nameAm: string; nameAr: string; nameEn: string; sortOrder: number }) {
  return { nameAm: data.nameAm, nameAr: data.nameAr, nameEn: data.nameEn, sortOrder: data.sortOrder };
}
