'use client';

import { useEffect, useRef, useState } from 'react';
import { formatBdt } from '@/lib/sms-parser';

interface AnimatedCounterProps {
  value: number;
  format?: 'bdt' | 'number';
  mode?: 'bdt' | 'number';
  prefix?: string;
  suffix?: string;
  durationMs?: number;
  className?: string;
}

/**
 * Lightweight requestAnimationFrame counter that smoothly counts up on first view.
 * Respects prefers-reduced-motion and renders tabular-nums to prevent layout shift.
 */
export default function AnimatedCounter({
  value,
  format = 'number',
  mode,
  prefix = '',
  suffix = '',
  durationMs = 520,
  className = '',
}: AnimatedCounterProps) {
  const ref = useRef<HTMLSpanElement | null>(null);
  const [displayValue, setDisplayValue] = useState<number>(value);
  const hasAnimatedRef = useRef<boolean>(false);
  const prevTargetRef = useRef<number>(value);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced) {
      setDisplayValue(value);
      prevTargetRef.current = value;
      return;
    }

    const startAnim = (from: number, to: number) => {
      if (from === to) {
        setDisplayValue(to);
        return;
      }
      const startTime = performance.now();
      let rafId = 0;

      const step = (now: number) => {
        const elapsed = now - startTime;
        const progress = Math.min(1, elapsed / durationMs);
        // Smooth ease-out cubic
        const eased = 1 - Math.pow(1 - progress, 3);
        const current = from + (to - from) * eased;
        setDisplayValue(progress >= 1 ? to : Math.round(current));
        if (progress < 1) {
          rafId = window.requestAnimationFrame(step);
        }
      };

      rafId = window.requestAnimationFrame(step);
      return () => window.cancelAnimationFrame(rafId);
    };

    // If already animated once and value updates (e.g. Daily <-> Monthly toggle), animate smoothly from previous value
    if (hasAnimatedRef.current) {
      const cleanup = startAnim(prevTargetRef.current, value);
      prevTargetRef.current = value;
      return cleanup;
    }

    const node = ref.current;
    if (!node || typeof IntersectionObserver === 'undefined') {
      hasAnimatedRef.current = true;
      prevTargetRef.current = value;
      return startAnim(0, value);
    }

    let cancelAnim: (() => void) | undefined;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting && !hasAnimatedRef.current) {
          hasAnimatedRef.current = true;
          prevTargetRef.current = value;
          cancelAnim = startAnim(0, value);
          observer.disconnect();
        }
      },
      { threshold: 0.1 }
    );

    observer.observe(node);
    return () => {
      observer.disconnect();
      if (cancelAnim) cancelAnim();
    };
  }, [value, durationMs]);

  const resolvedFormat = mode ?? format;
  const formatted =
    resolvedFormat === 'bdt'
      ? formatBdt(displayValue)
      : `${prefix}${new Intl.NumberFormat('en-US').format(displayValue)}${suffix}`;

  return (
    <span ref={ref} className={`tabular-nums ${className}`}>
      {formatted}
    </span>
  );
}
