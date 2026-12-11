import { cn } from "@/lib/utils";

/** A grey placeholder block shown while a screen loads (kazispace-ui states spec, Loading). */
export function Skeleton({ className }: { className?: string }) {
  return <div className={cn("animate-pulse rounded-lg bg-gray-200", className)} aria-hidden="true" />;
}
