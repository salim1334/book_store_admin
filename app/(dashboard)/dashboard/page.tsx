import { auth } from '@/auth';
import { redirect } from 'next/navigation';
import { prisma } from '@/lib/db';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { AlertCircle, ArrowRight, BookOpen, FileText, Plus, Users, TrendingUp } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { getBookStatusBadge } from '@/lib/utils';
import { EmptyState } from '@/components/ui/empty-state';
import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { validateBookForPublish } from '@/lib/publish-validation';
import { OnboardingChecklist } from '@/components/onboarding/onboarding-checklist';

async function getDashboardStats(userId: string, role: string) {
  if (role === 'SUPER_ADMIN') {
    const [totalAuthors, totalBooks, publishedBooks, draftBooks] =
      await Promise.all([
        prisma.user.count({ where: { role: 'AUTHOR', isActive: true } }),
        prisma.book.count({ where: { deletedAt: null } }),
        prisma.book.count({ where: { status: 'PUBLISHED', deletedAt: null } }),
        prisma.book.count({ where: { status: 'DRAFT', deletedAt: null } }),
      ]);

    return {
      totalAuthors,
      totalBooks,
      publishedBooks,
      draftBooks,
    };
  } else {
    const [totalBooks, publishedBooks, draftBooks, totalChapters] =
      await Promise.all([
        prisma.book.count({ where: { authorId: userId, deletedAt: null } }),
        prisma.book.count({
          where: { authorId: userId, status: 'PUBLISHED', deletedAt: null },
        }),
        prisma.book.count({
          where: { authorId: userId, status: 'DRAFT', deletedAt: null },
        }),
        prisma.chapter.count({ where: { authorId: userId, deletedAt: null } }),
      ]);

    return {
      totalBooks,
      publishedBooks,
      draftBooks,
      totalChapters,
    };
  }
}

async function getRecentBooks(userId: string, role: string) {
  const where =
    role === 'SUPER_ADMIN'
      ? { deletedAt: null }
      : { authorId: userId, deletedAt: null };

  return prisma.book.findMany({
    where,
    include: {
      author: {
        select: {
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
    take: 5,
  });
}

async function getLatestWorkBook(userId: string, role: string) {
  if (role === 'SUPER_ADMIN') return null;

  return prisma.book.findFirst({
    where: {
      authorId: userId,
      deletedAt: null,
      status: { in: ['DRAFT', 'UNPUBLISHED_CHANGES'] },
    },
    select: {
      id: true,
      title: true,
      type: true,
      status: true,
      pdfPath: true,
      chapters: {
        where: { deletedAt: null },
        select: {
          _count: { select: { pages: { where: { deletedAt: null } }, texts: { where: { deletedAt: null } } } },
        },
      },
    },
    orderBy: { updatedAt: 'desc' },
  });
}

async function getDraftPublishBlockers(userId: string, role: string) {
  if (role === 'SUPER_ADMIN') return { draftsChecked: 0, books: [] };

  const drafts = await prisma.book.findMany({
    where: {
      authorId: userId,
      deletedAt: null,
      status: { in: ['DRAFT', 'UNPUBLISHED_CHANGES'] },
    },
    orderBy: { updatedAt: 'desc' },
    take: 5,
    select: {
      id: true,
      title: true,
      type: true,
      coverImage: true,
      pdfPath: true,
      categoryId: true,
      audioParts: {
        select: { audioPath: true, timingLinks: true, pageRange: true },
      },
      chapters: {
        where: { deletedAt: null },
        orderBy: { orderIndex: 'asc' },
        select: {
          id: true,
          title: true,
          pages: {
            where: { deletedAt: null },
            orderBy: { orderIndex: 'asc' },
            select: { imagePath: true, audioStartTime: true, audioEndTime: true },
          },
          texts: {
            where: { deletedAt: null },
            orderBy: { orderIndex: 'asc' },
            select: { content: true, documentJson: true, audioStartTime: true, audioEndTime: true },
          },
          audios: { where: { deletedAt: null }, select: { audioPath: true } },
        },
      },
    },
  });

  return {
    draftsChecked: drafts.length,
    books: drafts.map((book) => ({
      id: book.id,
      title: book.title,
      chapters: book.chapters.map(({ id, title }) => ({ id, title })),
      issues: [
        ...(!book.categoryId ? ['Select a category before publishing.'] : []),
        ...validateBookForPublish(book),
      ],
    })).filter((book) => book.issues.length > 0),
  };
}

async function getOnboardingState(userId: string, role: string) {
  const [user, latestBook, publishedBooks] = await Promise.all([
    prisma.user.findUnique({ where: { id: userId }, select: { onboardingDismissedAt: true } }),
    role === 'SUPER_ADMIN'
      ? Promise.resolve(null)
      : prisma.book.findFirst({
          where: { authorId: userId, deletedAt: null },
          orderBy: { updatedAt: 'desc' },
          select: {
            id: true,
            title: true,
            type: true,
            pdfPath: true,
            chapters: {
              where: { deletedAt: null },
              orderBy: { orderIndex: 'asc' },
              select: {
                id: true,
                _count: { select: { pages: { where: { deletedAt: null } }, texts: { where: { deletedAt: null } } } },
              },
            },
          },
        }),
    role === 'SUPER_ADMIN'
      ? Promise.resolve(0)
      : prisma.book.count({ where: { authorId: userId, status: 'PUBLISHED', deletedAt: null } }),
  ]);

  return {
    dismissed: Boolean(user?.onboardingDismissedAt),
    hasPublishedBook: publishedBooks > 0,
    book: latestBook
      ? {
          id: latestBook.id,
          title: latestBook.title,
          type: latestBook.type,
          pdfPath: latestBook.pdfPath,
          chapters: latestBook.chapters.map((chapter) => ({
            id: chapter.id,
            pageCount: chapter._count.pages,
            textCount: chapter._count.texts,
          })),
        }
      : null,
  };
}

export default async function DashboardPage() {
  const session = await auth();

  if (!session?.user) {
    redirect('/login');
  }

  const [stats, recentBooks, latestWorkBook, publishReadiness, onboarding] = await Promise.all([
    getDashboardStats(session.user.id, session.user.role),
    getRecentBooks(session.user.id, session.user.role),
    getLatestWorkBook(session.user.id, session.user.role),
    getDraftPublishBlockers(session.user.id, session.user.role),
    getOnboardingState(session.user.id, session.user.role),
  ]);

  const latestWorkPageCount = latestWorkBook?.chapters.reduce(
    (total, chapter) => total + (latestWorkBook.type === 'IMAGE' ? chapter._count.pages : chapter._count.texts),
    0,
  ) ?? 0;
  const latestWorkProgress = latestWorkBook?.type === 'PDF'
    ? (latestWorkBook.pdfPath ? 'PDF uploaded' : 'Full-book PDF still needed')
    : latestWorkBook
      ? `${latestWorkBook.chapters.length} chapters · ${latestWorkPageCount} ${latestWorkBook.type === 'IMAGE' ? 'image pages' : 'text pages'}`
      : null;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">Dashboard</h1>
        <p className="mt-1 text-muted-foreground">Welcome back, {session.user.name}.</p>
      </div>

      <OnboardingChecklist
        role={session.user.role}
        dismissed={onboarding.dismissed}
        book={onboarding.book}
        hasPublishedBook={onboarding.hasPublishedBook}
      />

      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
        {session.user.role === 'SUPER_ADMIN' ? (
          <>
            <Card>
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                <CardTitle className="text-sm font-medium">
                  Total Authors
                </CardTitle>
                <Users className="h-4 w-4 text-muted-foreground" />
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold">{stats.totalAuthors}</div>
                <p className="text-xs text-muted-foreground">
                  Active author accounts
                </p>
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                <CardTitle className="text-sm font-medium">
                  Total Books
                </CardTitle>
                <BookOpen className="h-4 w-4 text-muted-foreground" />
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold">{stats.totalBooks}</div>
                <p className="text-xs text-muted-foreground">
                  Across all authors
                </p>
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                <CardTitle className="text-sm font-medium">Published</CardTitle>
                <TrendingUp className="h-4 w-4 text-muted-foreground" />
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold">{stats.publishedBooks}</div>
                <p className="text-xs text-muted-foreground">Live books</p>
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                <CardTitle className="text-sm font-medium">Drafts</CardTitle>
                <FileText className="h-4 w-4 text-muted-foreground" />
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold">{stats.draftBooks}</div>
                <p className="text-xs text-muted-foreground">In progress</p>
              </CardContent>
            </Card>
          </>
        ) : (
          <>
            <Card>
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                <CardTitle className="text-sm font-medium">My Books</CardTitle>
                <BookOpen className="h-4 w-4 text-muted-foreground" />
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold">{stats.totalBooks}</div>
                <p className="text-xs text-muted-foreground">
                  Total books created
                </p>
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                <CardTitle className="text-sm font-medium">Published</CardTitle>
                <TrendingUp className="h-4 w-4 text-muted-foreground" />
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold">{stats.publishedBooks}</div>
                <p className="text-xs text-muted-foreground">Live books</p>
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                <CardTitle className="text-sm font-medium">Drafts</CardTitle>
                <FileText className="h-4 w-4 text-muted-foreground" />
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold">{stats.draftBooks}</div>
                <p className="text-xs text-muted-foreground">In progress</p>
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                <CardTitle className="text-sm font-medium">Chapters</CardTitle>
                <FileText className="h-4 w-4 text-muted-foreground" />
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold">{stats.totalChapters}</div>
                <p className="text-xs text-muted-foreground">Total chapters</p>
              </CardContent>
            </Card>
          </>
        )}
      </div>

      {session.user.role !== 'SUPER_ADMIN' && (
        <Card>
          <CardHeader>
            <CardTitle>Quick actions</CardTitle>
            <CardDescription>Create a book or return to your latest draft.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <Link href="/dashboard/books/new" className="min-w-0">
                <Button className="min-h-11 w-full justify-start">
                  <Plus className="h-4 w-4" />
                  Create a new book
                </Button>
              </Link>
              {latestWorkBook ? (
                <Link href={`/dashboard/books/${latestWorkBook.id}`} className="min-w-0">
                  <Button variant="outline" className="min-h-11 w-full justify-start">
                    <BookOpen className="h-4 w-4 shrink-0" />
                    <span className="truncate">Resume: {latestWorkBook.title}</span>
                    <ArrowRight className="ml-auto h-4 w-4 shrink-0" />
                  </Button>
                </Link>
              ) : (
                <div className="flex min-h-11 items-center rounded-lg border border-dashed px-4 text-sm text-muted-foreground">
                  No draft to resume yet.
                </div>
              )}
            </div>
            {latestWorkBook && latestWorkProgress && (
              <p className="text-sm text-muted-foreground">
                {latestWorkBook.type} progress: {latestWorkProgress}
              </p>
            )}
          </CardContent>
        </Card>
      )}

      {session.user.role !== 'SUPER_ADMIN' && publishReadiness.draftsChecked > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <AlertCircle className="h-5 w-5 text-muted-foreground" />
              Publication readiness
            </CardTitle>
            <CardDescription>
              Checks for your five most recently updated drafts, with links to the fields that need attention.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {publishReadiness.books.length === 0 ? (
              <p className="rounded-lg border border-emerald-600/20 bg-emerald-500/10 p-4 text-sm text-emerald-800 dark:text-emerald-200">
                No publication blockers found in the {publishReadiness.draftsChecked} drafts checked.
              </p>
            ) : (
              <div className="space-y-4">
                {publishReadiness.books.map((draft) => (
                  <section key={draft.id} className="rounded-lg border p-4">
                    <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                      <Link href={`/dashboard/books/${draft.id}`} className="font-semibold underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                        {draft.title}
                      </Link>
                      <Badge variant="destructive">{draft.issues.length} {draft.issues.length === 1 ? 'blocker' : 'blockers'}</Badge>
                    </div>
                    <ul className="space-y-2">
                      {draft.issues.slice(0, 3).map((issue, index) => {
                        const chapterNumber = Number(issue.match(/^Chapter (\d+)/)?.[1]);
                        const chapter = chapterNumber ? draft.chapters[chapterNumber - 1] : null;
                        const isTitleIssue = issue.toLowerCase().includes('title');
                        const isPdfIssue = issue.toLowerCase().includes('pdf');
                        const isCategoryIssue = issue.toLowerCase().includes('category');
                        const href = chapter
                          ? `/dashboard/books/${draft.id}/chapters/${chapter.id}`
                          : `/dashboard/books/${draft.id}${isTitleIssue ? '#title' : isPdfIssue ? '#edit-book-pdf' : isCategoryIssue ? '#book-category' : '#chapters'}`;
                        const action = chapter
                          ? `Open ${chapter.title}`
                          : isTitleIssue
                            ? 'Edit title'
                            : isPdfIssue
                              ? 'Go to PDF upload'
                              : isCategoryIssue
                                ? 'Choose a category'
                                : 'Review chapters';
                        return (
                          <li key={`${index}-${issue}`} className="flex flex-col gap-1 border-t pt-2 sm:flex-row sm:items-center sm:justify-between">
                            <span className="text-sm">{issue}</span>
                            <Link href={href} className="min-h-11 inline-flex shrink-0 items-center text-sm font-medium text-primary underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                              {action}
                            </Link>
                          </li>
                        );
                      })}
                      {draft.issues.length > 3 && (
                        <li className="pt-1">
                          <Link href={`/dashboard/books/${draft.id}`} className="min-h-11 inline-flex items-center text-sm font-medium text-primary underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                            Review {draft.issues.length - 3} more {draft.issues.length - 3 === 1 ? 'issue' : 'issues'}
                          </Link>
                        </li>
                      )}
                    </ul>
                  </section>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          {session.user.role === 'SUPER_ADMIN' ? (
            <>
              <CardTitle>Recent Books</CardTitle>
              <CardDescription>
                Most recently updated books by Authors
              </CardDescription>
            </>
          ) : (
            <>
              <CardTitle>My Books</CardTitle>
              <CardDescription>
                Your most recently updated books
              </CardDescription>
            </>
          )}
        </CardHeader>
        <CardContent>
          {recentBooks.length === 0 ? (
            <EmptyState
              icon={<BookOpen className="h-8 w-8" />}
              title="No books yet"
              description={session.user.role === 'SUPER_ADMIN'
                ? 'Books created by authors will appear here.'
                : 'Create your first book to start building your library.'}
              action={session.user.role === 'SUPER_ADMIN' ? undefined : (
                <Link href="/dashboard/books/new">
                  <Button className="min-h-11"><BookOpen className="h-4 w-4" /> Create a book</Button>
                </Link>
              )}
            />
          ) : (
            <div className="space-y-4">
              {recentBooks.map((book) => {
                const statusBadge = getBookStatusBadge(book.status);
                return (
                  <Link
                    key={book.id}
                    href={session.user.role === 'SUPER_ADMIN' ? '/dashboard/all-books' : `/dashboard/books/${book.id}`}
                    className="flex flex-col gap-4 rounded-lg border p-4 transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring md:flex-row md:items-center md:justify-between"
                  >
                    <div className="flex items-center gap-4 min-w-0 flex-1">
                      <div className="h-16 w-12 shrink-0 bg-linear-to-br from-blue-500 to-purple-600 rounded flex items-center justify-center text-white font-bold">
                        {book.title.charAt(0)}
                      </div>
                      <div className="min-w-0">
                        <h4 className="truncate font-semibold">
                          {book.title}
                        </h4>
                        <p className="truncate text-sm text-muted-foreground">
                          {book._count.chapters} chapters • {book.type}
                          {session.user.role === 'SUPER_ADMIN' &&
                            ` • by ${book.author.name}`}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-3 md:justify-end">
                      <Badge className={statusBadge.className}>
                        {statusBadge.label}
                      </Badge>
                    </div>
                  </Link>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
