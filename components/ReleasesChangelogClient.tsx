'use client';

import {
  ArrowLeft,
  ArrowRight,
  Calendar,
  CheckCircle2,
  ShieldCheck,
  Sparkles,
  Tag,
} from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { BrandMark, useBranding } from './BrandingProvider';
import PageTransition from './PageTransition';
import ScrollReveal from './ScrollReveal';

export type ReleaseBadgeType = 'LATEST' | 'STABLE' | 'MAJOR' | 'BETA';

export interface ReleaseEntry {
  version: string;
  date: string;
  title: string;
  badge: ReleaseBadgeType;
  highlights: string[];
}

export interface ReleasesFeedData {
  project: string;
  latest_version: string;
  updated_at: string;
  releases: ReleaseEntry[];
}

interface ReleasesChangelogClientProps {
  feed: ReleasesFeedData;
}

const BADGE_STYLES: Record<
  ReleaseBadgeType,
  { pill: string; dot: string; label: string }
> = {
  LATEST: {
    pill: 'border-emerald-500/35 bg-emerald-500/15 text-emerald-300',
    dot: 'bg-emerald-400',
    label: 'LATEST',
  },
  MAJOR: {
    pill: 'border-indigo-500/35 bg-indigo-500/15 text-indigo-300',
    dot: 'bg-indigo-400',
    label: 'MAJOR',
  },
  STABLE: {
    pill: 'border-sky-500/30 bg-sky-500/10 text-sky-300',
    dot: 'bg-sky-400',
    label: 'STABLE',
  },
  BETA: {
    pill: 'border-amber-500/35 bg-amber-500/15 text-amber-300',
    dot: 'bg-amber-400',
    label: 'BETA',
  },
};

function formatDisplayDate(isoDate: string): string {
  const parsed = new Date(`${isoDate}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime())) return isoDate;
  return parsed.toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  });
}

export default function ReleasesChangelogClient({ feed }: ReleasesChangelogClientProps) {
  const { branding } = useBranding();
  const [selectedFilter, setSelectedFilter] = useState<'ALL' | ReleaseBadgeType>('ALL');

  const availableBadges = Array.from(
    new Set(feed.releases.map((item) => item.badge))
  ) as ReleaseBadgeType[];

  const visibleReleases =
    selectedFilter === 'ALL'
      ? feed.releases
      : feed.releases.filter((item) => item.badge === selectedFilter);

  const projectName = branding.site_name?.trim() || feed.project;

  return (
    <div className="min-h-screen bg-[#0b0c12] bg-[radial-gradient(ellipse_at_top,_rgba(99,102,241,0.14),_transparent_52%)] text-zinc-100">
      {/* Top Navigation */}
      <header className="sticky top-0 z-30 border-b border-white/[0.08] bg-[#0b0c12]/88 backdrop-blur-xl">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
          <Link href="/" className="whitespace-nowrap shrink-0">
            <BrandMark
              size="md"
              showText
              textClassName="font-display text-lg font-bold tracking-tight text-white truncate"
            />
          </Link>

          <nav
            aria-label="Changelog navigation"
            className="hidden md:flex items-center gap-6 text-sm font-medium text-zinc-400"
          >
            <Link href="/" className="hover:text-white transition-colors whitespace-nowrap">
              Home
            </Link>
            <Link href="/dashboard" className="hover:text-white transition-colors whitespace-nowrap">
              Dashboard
            </Link>
            <Link href="/admin" className="hover:text-white transition-colors whitespace-nowrap">
              Admin
            </Link>
            <span className="text-indigo-300 font-semibold whitespace-nowrap">
              Release Notes
            </span>
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            <Link
              href="/"
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.04] px-3 py-1.5 text-xs font-semibold text-zinc-200 transition-colors hover:border-indigo-400/40 hover:bg-indigo-500/10 hover:text-indigo-200 whitespace-nowrap"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Back Home</span>
            </Link>
            <Link
              href="/dashboard"
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl bg-gradient-to-r from-indigo-500 to-violet-600 px-3.5 py-1.5 text-xs font-semibold text-white shadow-lg shadow-indigo-500/25 transition-[filter,transform] duration-150 hover:brightness-110 active:scale-[0.98] whitespace-nowrap"
            >
              <span>Dashboard</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>
        </div>
      </header>

      <PageTransition>
        <main className="mx-auto max-w-4xl px-4 py-10 sm:px-6 sm:py-14">
          {/* Header Summary Card */}
          <section className="rounded-2xl border border-white/10 bg-[#12141e]/90 p-6 shadow-[0_24px_60px_-28px_rgba(0,0,0,0.9)] backdrop-blur-md sm:p-8">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="inline-flex items-center gap-2 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-1 text-xs font-semibold text-emerald-300">
                <span className="relative flex h-2 w-2">
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
                  <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-400" />
                </span>
                <span>Current Version · {feed.latest_version}</span>
              </div>

              <div className="inline-flex items-center gap-2 text-xs text-zinc-400">
                <Calendar className="h-3.5 w-3.5 text-indigo-400" aria-hidden="true" />
                <span>Updated {formatDisplayDate(feed.updated_at)}</span>
              </div>
            </div>

            <div className="mt-5">
              <p className="text-xs font-semibold uppercase tracking-wider text-indigo-400">
                {projectName} · Product Changelog
              </p>
              <h1 className="mt-1.5 font-display text-3xl font-bold tracking-tight text-white sm:text-4xl">
                Release Notes &amp; Version History
              </h1>
              <p className="mt-3 max-w-2xl text-sm leading-relaxed text-zinc-400 sm:text-base">
                Track every new payment method, security enhancement, speed upgrade, and dashboard improvement rolled out across {projectName}.
              </p>
            </div>

            {/* Filter & Trust Row */}
            <div className="mt-6 flex flex-wrap items-center justify-between gap-4 border-t border-white/[0.08] pt-5">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setSelectedFilter('ALL')}
                  className={`rounded-xl px-3 py-1.5 text-xs font-semibold transition-colors ${
                    selectedFilter === 'ALL'
                      ? 'bg-indigo-500/20 text-indigo-200 ring-1 ring-indigo-400/40'
                      : 'bg-white/[0.04] text-zinc-400 hover:bg-white/[0.08] hover:text-zinc-200'
                  }`}
                >
                  All ({feed.releases.length})
                </button>
                {availableBadges.map((badge) => (
                  <button
                    key={badge}
                    type="button"
                    onClick={() => setSelectedFilter(badge)}
                    className={`rounded-xl px-3 py-1.5 text-xs font-semibold transition-colors ${
                      selectedFilter === badge
                        ? 'bg-indigo-500/20 text-indigo-200 ring-1 ring-indigo-400/40'
                        : 'bg-white/[0.04] text-zinc-400 hover:bg-white/[0.08] hover:text-zinc-200'
                    }`}
                  >
                    {badge}
                  </button>
                ))}
              </div>

              <div className="inline-flex items-center gap-2 text-xs text-zinc-400">
                <ShieldCheck className="h-4 w-4 text-emerald-400 shrink-0" aria-hidden="true" />
                <span>24/7 Live Engine · Fast Sync</span>
              </div>
            </div>
          </section>

          {/* Vertical Release Timeline */}
          <section aria-label="Release timeline" className="relative mt-10 pl-6 sm:pl-9">
            {/* Vertical Timeline Rail */}
            <div
              aria-hidden="true"
              className="absolute bottom-4 left-[11px] top-3 w-px bg-gradient-to-b from-indigo-500/60 via-white/15 to-transparent sm:left-[15px]"
            />

            <div className="space-y-6">
              {visibleReleases.map((release, idx) => {
                const badgeStyle = BADGE_STYLES[release.badge] ?? BADGE_STYLES.STABLE;
                const isLatest = release.badge === 'LATEST' || idx === 0;

                return (
                  <ScrollReveal key={release.version} delayMs={Math.min(idx * 55, 160)}>
                    <article className="relative">
                      {/* Timeline Node */}
                      <span
                        aria-hidden="true"
                        className={`absolute -left-[21px] top-6 flex h-4 w-4 items-center justify-center rounded-full border sm:-left-[29px] ${
                          isLatest
                            ? 'border-emerald-400/60 bg-emerald-500/25 shadow-[0_0_16px_rgba(16,185,129,0.55)]'
                            : 'border-white/20 bg-[#181b28]'
                        }`}
                      >
                        <span
                          className={`h-1.5 w-1.5 rounded-full ${
                            isLatest ? 'bg-emerald-400' : 'bg-indigo-400/80'
                          }`}
                        />
                      </span>

                      <div
                        className={`rounded-2xl border p-5 transition-colors sm:p-6 ${
                          isLatest
                            ? 'border-indigo-500/30 bg-[#12141e]/95 shadow-[0_20px_50px_-24px_rgba(79,70,229,0.28)]'
                            : 'border-white/10 bg-[#11131c]/85 hover:border-white/20'
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-3">
                          <div className="flex flex-wrap items-center gap-2.5">
                            <span className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.05] px-2.5 py-1 font-mono text-xs font-bold text-white">
                              <Tag className="h-3 w-3 text-indigo-400" aria-hidden="true" />
                              {release.version}
                            </span>

                            <span
                              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold tracking-wide ${badgeStyle.pill}`}
                            >
                              <span className={`h-1.5 w-1.5 rounded-full ${badgeStyle.dot}`} />
                              {badgeStyle.label}
                            </span>
                          </div>

                          <time
                            dateTime={release.date}
                            className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-400"
                          >
                            <Calendar className="h-3.5 w-3.5 text-zinc-500" aria-hidden="true" />
                            {formatDisplayDate(release.date)}
                          </time>
                        </div>

                        <h2 className="mt-3.5 flex items-center gap-2 font-display text-lg font-bold tracking-tight text-white sm:text-xl">
                          {isLatest ? (
                            <Sparkles className="h-4 w-4 shrink-0 text-indigo-400" aria-hidden="true" />
                          ) : null}
                          <span>{release.title}</span>
                        </h2>

                        <ul className="mt-4 space-y-2.5">
                          {release.highlights.map((item, hIdx) => (
                            <li
                              key={`${release.version}-hl-${hIdx}`}
                              className="flex items-start gap-2.5 text-sm leading-relaxed text-zinc-300"
                            >
                              <CheckCircle2
                                className={`mt-0.5 h-4 w-4 shrink-0 ${
                                  isLatest ? 'text-emerald-400' : 'text-indigo-400/80'
                                }`}
                                aria-hidden="true"
                              />
                              <span>{item}</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    </article>
                  </ScrollReveal>
                );
              })}
            </div>
          </section>
        </main>
      </PageTransition>

      <footer className="mt-8 border-t border-white/10 bg-[#0b0c12]">
        <div className="mx-auto flex max-w-5xl flex-col gap-3 px-4 py-5 text-xs text-zinc-400 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <div className="flex items-center gap-2.5 min-w-0">
            <BrandMark size="sm" showText={false} />
            <p className="font-medium text-zinc-200 truncate">
              {projectName} · {feed.latest_version}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-5">
            <Link href="/" className="hover:text-white transition-colors">
              Home
            </Link>
            <Link href="/dashboard" className="hover:text-white transition-colors">
              Merchant Dashboard
            </Link>
            <Link href="/pay/inv_demo_bkash_01" className="hover:text-white transition-colors">
              Hosted Checkout
            </Link>
            <Link href="/admin" className="hover:text-white transition-colors">
              Admin Workspace
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
