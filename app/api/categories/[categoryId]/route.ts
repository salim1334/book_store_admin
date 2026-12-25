import { NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import {
  categoryAuditData, categoryError, categoryInput, categoryKeys,
  categoryPublicFields, requireCategoryAdmin,
} from '@/lib/book-categories';

type Context = { params: Promise<{ categoryId: string }> };

export async function PATCH(request: Request, { params }: Context) {
  try {
    const admin = await requireCategoryAdmin(request);
    if (admin.error) return admin.error;
    const { categoryId } = await params;
    const parsed = categoryInput.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return NextResponse.json({ error: 'Provide all three names and a valid order.' }, { status: 400 });
    const result = await prisma.$transaction(async (tx) => {
      const old = await tx.category.findUnique({ where: { id: categoryId }, select: categoryPublicFields });
      if (!old) return null;
      if (old.isSystem) return false;
      const item = await tx.category.update({
        where: { id: categoryId }, data: { ...parsed.data, ...categoryKeys(parsed.data) },
        select: categoryPublicFields,
      });
      await tx.categoryAudit.create({
        data: { actorId: admin.actorId, categoryId, action: 'UPDATE',
          details: { before: categoryAuditData(old), after: categoryAuditData(item) } },
      });
      return item;
    });
    if (result === null) return NextResponse.json({ error: 'Category not found.' }, { status: 404 });
    if (result === false) return NextResponse.json({ error: 'Built-in categories cannot be edited.' }, { status: 403 });
    return NextResponse.json(result);
  } catch (error) { return categoryError(error); }
}

export async function DELETE(request: Request, { params }: Context) {
  try {
    const admin = await requireCategoryAdmin(request);
    if (admin.error) return admin.error;
    const { categoryId } = await params;
    const result = await prisma.$transaction(async (tx) => {
      const item = await tx.category.findUnique({
        where: { id: categoryId }, select: { ...categoryPublicFields, _count: { select: { books: true } } },
      });
      if (!item) return 'missing';
      if (item.isSystem) return 'protected';
      if (item._count.books > 0) return 'in_use';
      await tx.category.delete({ where: { id: categoryId } });
      await tx.categoryAudit.create({
        data: { actorId: admin.actorId, categoryId, action: 'DELETE', details: categoryAuditData(item) },
      });
      return 'deleted';
    });
    if (result === 'missing') return NextResponse.json({ error: 'Category not found.' }, { status: 404 });
    if (result === 'protected') return NextResponse.json({ error: 'Built-in categories cannot be deleted.' }, { status: 403 });
    if (result === 'in_use') return NextResponse.json({ error: 'Reassign all books before deleting this category.' }, { status: 409 });
    return NextResponse.json({ ok: true });
  } catch (error) { return categoryError(error); }
}
