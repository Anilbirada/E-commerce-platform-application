import React from "react";
import { Loader2, AlertCircle, PackageOpen } from "lucide-react";

export function Button({
  children,
  variant = "primary",
  size = "md",
  className = "",
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "primary" | "secondary" | "outline" | "ghost" | "danger";
  size?: "sm" | "md" | "lg";
}) {
  const base =
    "inline-flex items-center justify-center gap-2 font-semibold rounded-xl transition-all duration-150 disabled:opacity-50 disabled:cursor-not-allowed";
  const variants = {
    primary: "bg-brand-primary text-white hover:bg-blue-700 shadow-sm",
    secondary: "bg-brand-navy text-white hover:bg-slate-800 shadow-sm",
    outline: "border border-slate-200 bg-white text-brand-text hover:bg-slate-50",
    ghost: "text-brand-text hover:bg-slate-100",
    danger: "bg-brand-error text-white hover:bg-red-700",
  };
  const sizes = {
    sm: "px-3 py-1.5 text-sm min-h-[36px]",
    md: "px-4 py-2.5 text-sm min-h-[42px]",
    lg: "px-6 py-3 text-base min-h-[48px]",
  };
  return (
    <button
      className={`${base} ${variants[variant]} ${sizes[size]} ${className}`}
      {...props}
    >
      {children}
    </button>
  );
}

export function Card({
  children,
  className = "",
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={`bg-white rounded-2xl border border-slate-100 shadow-card ${className}`}
    >
      {children}
    </div>
  );
}

export function Badge({
  children,
  tone = "blue",
}: {
  children: React.ReactNode;
  tone?: "blue" | "amber" | "green" | "red" | "slate";
}) {
  const tones = {
    blue: "bg-blue-50 text-brand-primary border-blue-100",
    amber: "bg-amber-50 text-amber-700 border-amber-100",
    green: "bg-emerald-50 text-emerald-700 border-emerald-100",
    red: "bg-red-50 text-red-700 border-red-100",
    slate: "bg-slate-100 text-slate-700 border-slate-200",
  };
  return (
    <span
      className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium border ${tones[tone]}`}
    >
      {children}
    </span>
  );
}

export function LoadingState({ label = "Loading..." }: { label?: string }) {
  return (
    <div className="flex flex-col items-center justify-center py-16 text-brand-muted">
      <Loader2 className="w-8 h-8 animate-spin text-brand-primary mb-3" />
      <p className="text-sm font-medium">{label}</p>
    </div>
  );
}

export function ProductCardSkeleton() {
  return (
    <div className="bg-white rounded-3xl border border-slate-200/80 shadow-card overflow-hidden flex flex-col animate-pulse">
      <div className="aspect-[4/3] bg-slate-100 border-b border-slate-100" />
      <div className="p-4 sm:p-5 space-y-3 flex-1 flex flex-col justify-between">
        <div className="space-y-2">
          <div className="h-3 w-24 bg-slate-200 rounded-full" />
          <div className="h-5 w-full bg-slate-200 rounded-lg" />
          <div className="h-4 w-3/4 bg-slate-100 rounded-lg" />
        </div>
        <div className="pt-3 border-t border-slate-100 space-y-3">
          <div className="h-6 w-24 bg-slate-200 rounded-lg" />
          <div className="grid grid-cols-2 gap-2">
            <div className="h-9 bg-slate-200 rounded-xl" />
            <div className="h-9 bg-slate-100 rounded-xl" />
          </div>
        </div>
      </div>
    </div>
  );
}

export function ProductGridSkeleton({ count = 8, cols = "grid-cols-1 sm:grid-cols-2 lg:grid-cols-4" }: { count?: number; cols?: string }) {
  return (
    <div className={`grid ${cols} gap-5`} aria-busy="true" aria-label="Loading products">
      {Array.from({ length: count }).map((_, idx) => (
        <ProductCardSkeleton key={idx} />
      ))}
    </div>
  );
}

export function DepartmentGridSkeleton({ count = 8 }: { count?: number }) {
  return (
    <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-4 gap-4" aria-busy="true" aria-label="Loading departments">
      {Array.from({ length: count }).map((_, idx) => (
        <div key={idx} className="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-sm flex items-center gap-3.5 animate-pulse">
          <div className="w-16 h-16 rounded-xl bg-slate-100 shrink-0" />
          <div className="flex-1 space-y-2">
            <div className="h-4 w-3/4 bg-slate-200 rounded" />
            <div className="h-3 w-1/2 bg-slate-100 rounded" />
          </div>
        </div>
      ))}
    </div>
  );
}

export function ErrorState({
  message,
  onRetry,
}: {
  message: string;
  onRetry?: () => void;
}) {
  return (
    <div className="flex flex-col items-center justify-center py-14 px-4 text-center bg-red-50/50 rounded-2xl border border-red-100">
      <AlertCircle className="w-9 h-9 text-brand-error mb-2" />
      <p className="text-sm font-semibold text-brand-text mb-1">Something went wrong</p>
      <p className="text-xs text-brand-muted max-w-md mb-4">{message}</p>
      {onRetry && (
        <Button size="sm" variant="outline" onClick={onRetry}>
          Try Again
        </Button>
      )}
    </div>
  );
}

export function EmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center py-16 px-4 text-center bg-white rounded-2xl border border-dashed border-slate-200">
      <PackageOpen className="w-10 h-10 text-slate-300 mb-3" />
      <h3 className="text-base font-semibold text-brand-text mb-1">{title}</h3>
      <p className="text-sm text-brand-muted max-w-md mb-5">{description}</p>
      {action}
    </div>
  );
}
