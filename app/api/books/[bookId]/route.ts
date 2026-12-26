import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/auth';
import { prisma } from '@/lib/db';
import { validateBookForPublish } from '@/lib/publish-validation';
import { categoryPublicFields, requireBookActor } from '@/lib/book-categories';
import { Prisma } from '@prisma/client';

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ bookId: string }> },
) {
  const { bookId } = await params;
  try {
    const session = await auth();

    if (!session?.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const book = await prisma.book.findUnique({
      where: { id: bookId },
      include: {
        category: { select: categoryPublicFields },
        author: {
          select: {
            id: true,
            name: true,
            email: true,
          },
        },
        chapters: {
          where: { deletedAt: null },
          orderBy: { orderIndex: 'asc' },
          include: {
            _count: {
              select: {
                pages: { where: { deletedAt: null } },
                texts: { where: { deletedAt: null } },
                audios: { where: { deletedAt: null } },
              },
            },
          },
        },
      },
    });

    if (!book || book.deletedAt) {
      return NextResponse.json({ error: 'Book not found' }, { status: 404 });
    }

    // Check authorization
    if (
      session.user.role !== 'SUPER_ADMIN' &&
      book.authorId !== session.user.id
    ) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    return NextResponse.json(book);
  } catch (error) {
    console.error('Error fetching book:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 },
    );
  }
}

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ bookId: string }> },
) {
  const { bookId } = await params;
  try {
    const actor = await requireBookActor(request);
    if (actor.error) return actor.error;

    const book = await prisma.book.findUnique({
      where: { id: bookId },
    });

    if (!book || book.deletedAt) {
      return NextResponse.json({ error: 'Book not found' }, { status: 404 });
    }

    // Check authorization
    if (
      actor.role !== 'SUPER_ADMIN' &&
      book.authorId !== actor.actorId
    ) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    const body = await request.json();
    const { title, description, coverImage, isHidden, status, swipeDirection, categoryId, expectedVersion } =
      body;
    if (expectedVersion !== undefined && expectedVersion !== book.version) {
      return NextResponse.json({ error: 'This book changed. Refresh before saving.' }, { status: 409 });
    }

    if (categoryId != null && (typeof categoryId !== 'string' ||
      !await prisma.category.findUnique({ where: { id: categoryId }, select: { id: true } }))) {
      return NextResponse.json({ error: 'Invalid category.' }, { status: 400 });
    }
    const nextCategoryId = categoryId === undefined ? book.categoryId : categoryId;
    if (status === 'PUBLISHED' && !nextCategoryId) {
      return NextResponse.json({
        error: 'Select a category before publishing.',
        issues: ['Select a category before publishing.'],
      }, { status: 400 });
    }
    const categoryChanged = categoryId !== undefined && categoryId !== book.categoryId;

    // Pre-publish validation: block publishing incomplete books
    if (status === 'PUBLISHED') {
      const bookForValidation = await prisma.book.findUnique({
        where: { id: bookId },
        include: {
          audioParts: true,
          chapters: {
            where: { deletedAt: null },
            orderBy: { orderIndex: 'asc' },
            include: {
              pages: { where: { deletedAt: null }, orderBy: { orderIndex: 'asc' } },
              texts: { where: { deletedAt: null }, orderBy: { orderIndex: 'asc' } },
              audios: { where: { deletedAt: null } },
            },
          },
        },
      });

      const issues = validateBookForPublish(bookForValidation!);
      if (issues.length > 0) {
        return NextResponse.json(
          {
            error: 'Book is not ready to publish. Please fix the issues below.',
            issues,
          },
          { status: 400 },
        );
      }
    }

    // If book is published and being edited, create unpublished changes status
    const changed = categoryChanged ||
      (title !== undefined && title !== book.title) ||
      (description !== undefined && description !== book.description) ||
      (coverImage !== undefined && coverImage !== book.coverImage) ||
      (swipeDirection !== undefined && swipeDirection !== book.swipeDirection) ||
      (isHidden !== undefined && isHidden !== book.isHidden);
    const newStatus = status === 'PUBLISHED' ? 'PUBLISHED'
      : book.status === 'PUBLISHED' && changed ? 'UNPUBLISHED_CHANGES'
      : status || book.status;

    const updatedBook = await prisma.book.update({
      where: { id: bookId, version: book.version },
      data: {
        ...(title && { title }),
        ...(description !== undefined && { description }),
        ...(coverImage !== undefined && { coverImage }),
        ...(isHidden !== undefined && { isHidden }),
        ...(categoryId !== undefined && { categoryId }),
        ...(swipeDirection &&
          ['RTL', 'LTR'].includes(swipeDirection) && { swipeDirection }),
        status: newStatus,
        ...(newStatus === 'PUBLISHED' && { publishedAt: new Date() }),
        version: book.version + (changed || newStatus !== book.status ? 1 : 0),
      },
      include: {
        category: { select: categoryPublicFields },
        author: {
          select: {
            id: true,
            name: true,
            email: true,
          },
        },
        chapters: {
          where: { deletedAt: null },
          orderBy: { orderIndex: 'asc' },
          include: {
            _count: {
              select: {
                pages: { where: { deletedAt: null } },
                texts: { where: { deletedAt: null } },
                audios: { where: { deletedAt: null } },
              },
            },
          },
        },
      },
    });

    return NextResponse.json(updatedBook);
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError &&
      (error.code === 'P2025' || error.code === 'P2003')) {
      return NextResponse.json({ error: 'The book or category changed. Refresh and try again.' }, { status: 409 });
    }
    console.error('Error updating book:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 },
    );
  }
}

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ bookId: string }> },
) {
  const { bookId } = await params;
  try {
    const session = await auth();

    if (!session?.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const book = await prisma.book.findUnique({
      where: { id: bookId },
    });

    if (!book || book.deletedAt) {
      return NextResponse.json({ error: 'Book not found' }, { status: 404 });
    }

    // Check authorization
    if (
      session.user.role !== 'SUPER_ADMIN' &&
      book.authorId !== session.user.id
    ) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    // Soft delete
    await prisma.book.update({
      where: { id: bookId },
      data: {
        deletedAt: new Date(),
      },
    });

    return NextResponse.json({ message: 'Book moved to Archive' });
  } catch (error) {
    console.error('Error deleting book:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 },
    );
  }
}
