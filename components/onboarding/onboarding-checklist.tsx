'use client';

import Link from 'next/link';
import { ArrowRight, CheckCircle2, Circle, Compass, CircleHelp, Sparkles } from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { OnboardingAction } from './onboarding-action';

interface OnboardingBook {
  id: string;
  title: string;
  type: 'TEXT' | 'IMAGE' | 'PDF';
  pdfPath: string | null;
  chapters: { id: string; pageCount: number; textCount: number }[];
}

interface OnboardingChecklistProps {
  role: string;
  dismissed: boolean;
  book: OnboardingBook | null;
  hasPublishedBook: boolean;
}

interface ChecklistStep {
  title: string;
  description: string;
  href: string;
  completed: boolean;
}

export function OnboardingChecklist({ role, dismissed, book, hasPublishedBook }: OnboardingChecklistProps) {
  if (dismissed) return null;

  if (role === 'SUPER_ADMIN') {
    const adminLinks = [
      { label: 'Create an author account', description: 'Set up access for a new author.', href: '/dashboard/authors/new' },
      { label: 'Review the book catalogue', description: 'Check publication status and content.', href: '/dashboard/all-books' },
      { label: 'Open the content guide', description: 'Review upload and publishing guidance.', href: '/dashboard/guide' },
    ];

    return (
      <Card className="border-primary/20 bg-card">
        <CardHeader className="flex flex-row items-start justify-between gap-3 space-y-0">
          <div>
            <CardTitle className="flex items-center gap-2 text-lg"><Compass className="h-5 w-5 text-primary" /> Admin quick start</CardTitle>
            <CardDescription className="mt-1">Shortcuts for the author and catalogue workflows.</CardDescription>
          </div>
          <OnboardingAction action="dismiss" />
        </CardHeader>
        <CardContent className="grid gap-2 sm:grid-cols-3">
          {adminLinks.map((item) => (
            <Link key={item.href} href={item.href} className="group rounded-lg border border-border p-3 transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
              <span className="flex items-center justify-between gap-2 text-sm font-medium text-foreground">{item.label}<ArrowRight className="h-4 w-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5" /></span>
              <span className="mt-1 block text-xs text-muted-foreground">{item.description}</span>
            </Link>
          ))}
        </CardContent>
      </Card>
    );
  }

  const chapterHref = book?.chapters[0]
    ? `/dashboard/books/${book.id}/chapters/${book.chapters[0].id}`
    : book ? `/dashboard/books/${book.id}/chapters/new` : '/dashboard/books/new';
  const hasChapter = Boolean(book?.chapters.length);
  const hasContent = Boolean(book?.chapters.some((chapter) => chapter.pageCount > 0 || chapter.textCount > 0));
  const isPdf = book?.type === 'PDF';
  const contentComplete = isPdf ? Boolean(book?.pdfPath) : hasContent;
  const setupComplete = isPdf ? Boolean(book?.pdfPath) : hasChapter;
  const editHref = book ? `/dashboard/books/${book.id}` : '/dashboard/books/new';

  if (hasPublishedBook) {
    return (
      <Card className="border-emerald-600/30 bg-emerald-500/5">
        <CardContent className="flex flex-wrap items-center justify-between gap-4 p-5">
          <div className="flex items-start gap-3">
            <Sparkles className="mt-0.5 h-5 w-5 text-emerald-600 dark:text-emerald-300" />
            <div>
              <h2 className="font-semibold">Your first publication is live</h2>
              <p className="mt-1 text-sm text-muted-foreground">You can return to this guide any time for help with another book.</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Link href="/dashboard/books" className="text-sm font-medium text-primary underline underline-offset-4">View my books</Link>
            <OnboardingAction action="dismiss" />
          </div>
        </CardContent>
      </Card>
    );
  }

  const steps: ChecklistStep[] = [
    {
      title: book ? 'Create your first book' : 'Create your first book',
      description: book ? `Started: ${book.title}` : 'Choose TEXT, IMAGE, or PDF to get a tailored set of next steps.',
      href: book ? editHref : '/dashboard/books/new',
      completed: Boolean(book),
    },
    {
      title: !book ? 'Set up your book' : isPdf ? 'Upload the full-book PDF' : 'Add your first chapter',
      description: !book
        ? 'The checklist adapts after you choose a book type.'
        : isPdf ? 'Upload the PDF from the book editor.' : 'Create a chapter to organize your pages.',
      href: book ? (isPdf ? editHref : chapterHref) : '/dashboard/books/new',
      completed: setupComplete,
    },
    {
      title: !book ? 'Add content or media' : isPdf ? 'Review your uploaded PDF' : book.type === 'IMAGE' ? 'Add image pages' : 'Write your first text page',
      description: !book
        ? 'Reuse covers, images, PDFs, and audio from the Media Library.'
        : isPdf ? 'Check the book details and preview the uploaded file.' : 'Add content in the chapter editor. Reuse files from the Media Library when helpful.',
      href: book ? (isPdf ? editHref : chapterHref) : '/dashboard/media',
      completed: contentComplete,
    },
    {
      title: 'Preview and publish',
      description: 'Review the reader experience, resolve any blockers, and publish when ready.',
      href: editHref,
      completed: false,
    },
  ];
  const completedSteps = steps.filter((step) => step.completed).length;

  return (
    <Card>
      <CardHeader className="flex flex-row items-start justify-between gap-3 space-y-0">
        <div>
          <CardTitle className="text-lg">Your first book</CardTitle>
          <CardDescription className="mt-1">A short checklist to create, review, and publish your first book.</CardDescription>
        </div>
        <OnboardingAction action="dismiss" />
      </CardHeader>
      <CardContent>
        <div className="mb-4 flex items-center gap-3">
          <div className="h-2 flex-1 overflow-hidden rounded-full bg-muted" role="progressbar" aria-label="First book setup" aria-valuemin={0} aria-valuemax={steps.length} aria-valuenow={completedSteps}>
            <div className="h-full rounded-full bg-primary transition-[width]" style={{ width: `${(completedSteps / steps.length) * 100}%` }} />
          </div>
          <span className="text-xs text-muted-foreground">{completedSteps} of {steps.length}</span>
        </div>
        <ol className="grid gap-2 sm:grid-cols-2">
          {steps.map((step, index) => {
            const Icon = step.completed ? CheckCircle2 : Circle;
            return (
              <li key={step.title}>
                <Link href={step.href} className="flex h-full min-h-20 items-start gap-3 rounded-lg border border-border p-3 transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                  <Icon className={`mt-0.5 h-5 w-5 shrink-0 ${step.completed ? 'text-emerald-600 dark:text-emerald-300' : 'text-muted-foreground'}`} aria-hidden="true" />
                  <span className="min-w-0">
                    <span className="block text-sm font-medium text-foreground">{index + 1}. {step.title}</span>
                    <span className="mt-1 block text-xs text-muted-foreground">{step.description}</span>
                  </span>
                </Link>
              </li>
            );
          })}
        </ol>
        <p className="mt-3 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          <CircleHelp className="h-4 w-4 shrink-0" aria-hidden="true" />
          Need help with content or uploads? <Link href="/dashboard/guide" className="font-medium text-primary underline underline-offset-4">Open the content guide</Link>.
        </p>
      </CardContent>
    </Card>
  );
}
