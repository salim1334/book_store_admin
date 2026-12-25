import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/auth';
import { prisma } from '@/lib/db';
import { categoryPublicFields, requireBookActor } from '@/lib/book-categories';

export async function GET(request: NextRequest) {
  try {
    const session = await auth();

    if (!session?.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const authorId = searchParams.get('authorId');

    // Super admin can view all books or filter by author
    // Authors can only view their own books
    const where =
      session.user.role === 'SUPER_ADMIN' && authorId
        ? { authorId, deletedAt: null }
        : session.user.role === 'SUPER_ADMIN'
          ? { deletedAt: null }
          : { authorId: session.user.id, deletedAt: null };

    const books = await prisma.book.findMany({
      where,
      include: {
        category: { select: categoryPublicFields },
        author: {
          select: {
            id: true,
            name: true,
            email: true,
          },
        },
        _count: {
          select: {
            chapters: true,
          },
        },
      },
      orderBy: {
        updatedAt: 'desc',
      },
    });

    return NextResponse.json(books);
  } catch (error) {
    console.error('Error fetching books:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 },
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const actor = await requireBookActor(request);
    if (actor.error) return actor.error;

    const body = await request.json();
    const { title, description, type, swipeDirection, isBundled, categoryId } = body;

    if (!title || !type) {
      return NextResponse.json(
        { error: 'Missing required fields' },
        { status: 400 },
      );
    }

    if (!['TEXT', 'IMAGE', 'PDF'].includes(type)) {
      return NextResponse.json({ error: 'Invalid book type' }, { status: 400 });
    }
    if (categoryId != null && (typeof categoryId !== 'string' ||
      !await prisma.category.findUnique({ where: { id: categoryId }, select: { id: true } }))) {
      return NextResponse.json({ error: 'Invalid category.' }, { status: 400 });
    }

    const validSwipeDirection = ['RTL', 'LTR'].includes(swipeDirection)
      ? swipeDirection
      : 'RTL';

    const book = await prisma.book.create({
      data: {
        title,
        description,
        type,
        swipeDirection: validSwipeDirection,
        isBundled: isBundled || false,
        authorId: actor.actorId,
        categoryId: categoryId ?? null,
        status: 'DRAFT',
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
      },
    });

    return NextResponse.json(book, { status: 201 });
  } catch (error) {
    console.error('Error creating book:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 },
    );
  }
}
