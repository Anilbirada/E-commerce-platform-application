"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChevronLeft, ChevronRight, LayoutGrid, Pause, Play } from "lucide-react";

interface Subcategory {
  id: number;
  name: string;
  slug: string;
}

interface Category {
  id: number;
  name: string;
  slug: string;
  subcategories?: Subcategory[];
}

export function AnimatedCategoryBar({ categories }: { categories: Category[] }) {
  const pathname = usePathname();
  const scrollRef = useRef<HTMLDivElement>(null);
  const pauseTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isPausedRef = useRef(false);
  const isDraggingRef = useRef(false);
  const dragStartXRef = useRef(0);
  const dragScrollLeftRef = useRef(0);

  const [manualPaused, setManualPaused] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);
  const [isMobile, setIsMobile] = useState(false);

  // Detect active category or subcategory from URL
  const currentSlug = pathname?.startsWith("/categories/")
    ? pathname.replace("/categories/", "").split("/")[0]
    : "";

  const activeParent = categories.find(
    (c) =>
      c.slug === currentSlug ||
      (c.subcategories || []).some((s) => s.slug === currentSlug)
  );

  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const checkViewport = () => setIsMobile(window.innerWidth < 768);
    setReducedMotion(mq.matches);
    checkViewport();

    const onMq = (e: MediaQueryListEvent) => setReducedMotion(e.matches);
    mq.addEventListener("change", onMq);
    window.addEventListener("resize", checkViewport);
    return () => {
      mq.removeEventListener("change", onMq);
      window.removeEventListener("resize", checkViewport);
    };
  }, []);

  const pauseTemporarily = (delayMs = 1800) => {
    isPausedRef.current = true;
    if (pauseTimerRef.current) clearTimeout(pauseTimerRef.current);
    pauseTimerRef.current = setTimeout(() => {
      isPausedRef.current = false;
    }, delayMs);
  };

  // Seamless right-to-left continuous scroll on desktop/laptop
  useEffect(() => {
    if (manualPaused || reducedMotion || isMobile || categories.length === 0) {
      return;
    }

    let rafId = 0;
    let lastTime = performance.now();
    const speedPxPerSec = 36; // comfortable, readable pace

    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;

      const el = scrollRef.current;
      if (el && !isPausedRef.current && !isDraggingRef.current) {
        const halfWidth = el.scrollWidth / 2;
        if (halfWidth > el.clientWidth) {
          el.scrollLeft += speedPxPerSec * dt;
          if (el.scrollLeft >= halfWidth) {
            el.scrollLeft -= halfWidth;
          }
        }
      }
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(rafId);
      if (pauseTimerRef.current) clearTimeout(pauseTimerRef.current);
    };
  }, [manualPaused, reducedMotion, isMobile, categories.length]);

  const scrollByStep = (dir: -1 | 1) => {
    const el = scrollRef.current;
    if (!el) return;
    pauseTemporarily(2500);
    el.scrollBy({ left: dir * 260, behavior: "smooth" });
  };

  const onMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    const el = scrollRef.current;
    if (!el) return;
    isDraggingRef.current = true;
    dragStartXRef.current = e.pageX - el.offsetLeft;
    dragScrollLeftRef.current = el.scrollLeft;
  };

  const onMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!isDraggingRef.current || !scrollRef.current) return;
    e.preventDefault();
    const x = e.pageX - scrollRef.current.offsetLeft;
    const walk = (x - dragStartXRef.current) * 1.2;
    scrollRef.current.scrollLeft = dragScrollLeftRef.current - walk;
  };

  const stopDragging = () => {
    if (isDraggingRef.current) {
      isDraggingRef.current = false;
      pauseTemporarily(1800);
    }
  };

  // Duplicate list on desktop/laptop for seamless loop without blank gaps
  const displayList =
    !isMobile && !reducedMotion && categories.length > 0
      ? [...categories, ...categories]
      : categories;

  return (
    <nav
      aria-label="Product Categories"
      className="border-t border-purple-700/80 bg-gradient-to-r from-[#3B0764] via-[#581C87] to-[#312E81] text-white shadow-sm"
      onMouseEnter={() => {
        isPausedRef.current = true;
        if (pauseTimerRef.current) clearTimeout(pauseTimerRef.current);
      }}
      onMouseLeave={() => pauseTemporarily(800)}
      onFocusCapture={() => {
        isPausedRef.current = true;
        if (pauseTimerRef.current) clearTimeout(pauseTimerRef.current);
      }}
      onBlurCapture={() => pauseTemporarily(1200)}
    >
      <div className="max-w-[1440px] mx-auto px-2 sm:px-4 flex items-center gap-1.5 py-2">
        {/* Fixed All Products Link */}
        <Link
          href="/products"
          className={`shrink-0 px-3 py-1.5 rounded-lg text-[13px] font-bold flex items-center gap-1.5 transition-all ${
            pathname === "/products"
              ? "bg-amber-300 text-purple-950 shadow-sm"
              : "text-amber-300 hover:bg-white/10"
          }`}
        >
          <LayoutGrid className="w-4 h-4" />
          <span>All Products</span>
        </Link>

        {/* Left Arrow */}
        <button
          type="button"
          onClick={() => scrollByStep(-1)}
          aria-label="Scroll categories left"
          className="hidden sm:inline-flex shrink-0 w-7 h-7 rounded-full bg-white/10 hover:bg-white/25 items-center justify-center transition focus:outline-none focus:ring-2 focus:ring-amber-300"
        >
          <ChevronLeft className="w-4 h-4" />
        </button>

        {/* Scrollable / Animated Track */}
        <div
          ref={scrollRef}
          onMouseDown={onMouseDown}
          onMouseMove={onMouseMove}
          onMouseUp={stopDragging}
          onMouseLeave={stopDragging}
          onTouchStart={() => pauseTemporarily(3000)}
          className="flex-1 min-w-0 overflow-x-auto no-scrollbar flex items-center gap-1.5 select-none cursor-grab active:cursor-grabbing"
        >
          {displayList.map((cat, idx) => {
            const isActive = activeParent?.id === cat.id;
            const isClone = idx >= categories.length;
            return (
              <Link
                key={`${cat.id}-${idx}`}
                href={`/categories/${cat.slug}`}
                tabIndex={isClone ? -1 : 0}
                aria-hidden={isClone ? true : undefined}
                onClick={() => pauseTemporarily(2500)}
                className={`group relative shrink-0 px-3 py-1.5 rounded-lg text-[13.5px] font-semibold whitespace-nowrap transition-all duration-200 focus:outline-none focus:ring-2 focus:ring-amber-300 ${
                  isActive
                    ? "bg-white/20 text-amber-300 shadow-sm ring-1 ring-amber-300/60"
                    : "text-white/95 hover:text-white hover:bg-white/10 hover:scale-[1.03]"
                }`}
              >
                <span>{cat.name}</span>
                <span
                  className={`absolute left-3 right-3 bottom-0.5 h-0.5 rounded-full bg-amber-300 transition-transform duration-200 origin-left ${
                    isActive ? "scale-x-100" : "scale-x-0 group-hover:scale-x-100"
                  }`}
                />
              </Link>
            );
          })}
        </div>

        {/* Right Arrow */}
        <button
          type="button"
          onClick={() => scrollByStep(1)}
          aria-label="Scroll categories right"
          className="hidden sm:inline-flex shrink-0 w-7 h-7 rounded-full bg-white/10 hover:bg-white/25 items-center justify-center transition focus:outline-none focus:ring-2 focus:ring-amber-300"
        >
          <ChevronRight className="w-4 h-4" />
        </button>

        {/* Accessible Pause / Play Toggle */}
        {!isMobile && !reducedMotion && (
          <button
            type="button"
            onClick={() => setManualPaused((p) => !p)}
            aria-label={manualPaused ? "Resume category animation" : "Pause category animation"}
            title={manualPaused ? "Resume auto-scroll" : "Pause auto-scroll"}
            className="hidden md:inline-flex shrink-0 w-7 h-7 rounded-full bg-white/10 hover:bg-white/25 items-center justify-center transition focus:outline-none focus:ring-2 focus:ring-amber-300"
          >
            {manualPaused ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
          </button>
        )}
      </div>

      {/* Active Subcategory Strip */}
      {activeParent && (activeParent.subcategories || []).length > 0 && (
        <div className="bg-[#F3E8FF] border-t border-purple-200 text-purple-950">
          <div className="max-w-[1440px] mx-auto px-4 py-1.5 flex items-center gap-2 overflow-x-auto no-scrollbar text-xs">
            <span className="font-extrabold uppercase tracking-wider text-purple-800 shrink-0 mr-1">
              {activeParent.name}:
            </span>
            {(activeParent.subcategories || []).map((sub) => {
              const isSubActive = sub.slug === currentSlug;
              return (
                <Link
                  key={sub.id}
                  href={`/categories/${sub.slug}`}
                  className={`shrink-0 px-3 py-1 rounded-full transition-all ${
                    isSubActive
                      ? "bg-purple-700 text-white font-bold shadow-sm ring-2 ring-purple-400/50"
                      : "bg-white/80 text-purple-900 font-semibold hover:bg-purple-200/80"
                  }`}
                >
                  {sub.name}
                </Link>
              );
            })}
          </div>
        </div>
      )}
    </nav>
  );
}
