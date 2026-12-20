'use client';

import { useEffect, useRef, useState } from 'react';

interface ScrollRevealProps {
  children: React.ReactNode;
  className?: string;
  /** Capped stagger delay in ms (max 180ms to keep transitions snappy on mobile) */
  delayMs?: number;
  /** Subtle glide distance in px (default 14px) */
  distance?: number;
}

/**
 * Lightweight GPU-only (transform + opacity) bidirectional scroll reveal.
 * Gently glides up when scrolling down and re-settles softly when scrolling back up.
 * Respects prefers-reduced-motion and avoids invisible first-paint lockups.
 */
export default function ScrollReveal({
  children,
  className = '',
  delayMs = 0,
  distance = 14,
}: ScrollRevealProps) {
  const ref = useRef<HTMLDivElement | null>(null);
  const lastScrollY = useRef<number>(0);
  const [visible, setVisible] = useState<boolean>(true);
  const [direction, setDirection] = useState<'down' | 'up'>('down');
  const [reducedMotion, setReducedMotion] = useState<boolean>(false);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    if (mq.matches) {
      setReducedMotion(true);
      setVisible(true);
      return;
    }

    const node = ref.current;
    if (!node || typeof IntersectionObserver === 'undefined') return;

    lastScrollY.current = window.scrollY;

    // Only hide initially if the element starts below the current viewport fold
    const rect = node.getBoundingClientRect();
    if (rect.top > window.innerHeight * 0.96) {
      setVisible(false);
    }

    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (!entry) return;
        const currentY = window.scrollY;
        const scrollingDown = currentY >= lastScrollY.current;
        lastScrollY.current = currentY;

        if (entry.isIntersecting) {
          setDirection(scrollingDown ? 'down' : 'up');
          setVisible(true);
        } else {
          // Prepare gentle re-settle when element exits viewport completely
          const exitedAbove = entry.boundingClientRect.bottom < 0;
          setDirection(exitedAbove ? 'up' : 'down');
          setVisible(false);
        }
      },
      {
        threshold: 0.06,
        rootMargin: '0px 0px -20px 0px',
      }
    );

    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  const clampedDelay = Math.min(Math.max(delayMs, 0), 180);
  const hiddenY = direction === 'down' ? distance : -Math.round(distance * 0.7);

  if (reducedMotion) {
    return <div className={className}>{children}</div>;
  }

  return (
    <div
      ref={ref}
      className={className}
      style={{
        opacity: visible ? 1 : 0,
        transform: visible ? 'translate3d(0, 0, 0)' : `translate3d(0, ${hiddenY}px, 0)`,
        transitionProperty: 'transform, opacity',
        transitionDuration: visible ? '320ms' : '180ms',
        transitionTimingFunction: 'cubic-bezier(0.16, 1, 0.3, 1)',
        transitionDelay: visible ? `${clampedDelay}ms` : '0ms',
        willChange: visible ? 'auto' : 'transform, opacity',
      }}
    >
      {children}
    </div>
  );
}
