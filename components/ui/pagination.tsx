import { ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "@/lib/cn";

// Same behaviour and look as the school frontend pagination: first, last and
// a three-page window around the current page, with ellipses between gaps.
function getVisiblePages(page: number, totalPages: number): number[] {
  if (totalPages <= 3) {
    return Array.from({ length: totalPages }, (_, index) => index + 1);
  }
  const windowStart = Math.min(Math.max(page - 1, 1), totalPages - 2);
  const visiblePages = new Set<number>([1, totalPages]);
  for (let current = windowStart; current < windowStart + 3; current += 1) {
    visiblePages.add(current);
  }
  return [...visiblePages].sort((left, right) => left - right);
}

const pageButton =
  "inline-flex h-8 w-8 items-center justify-center rounded-lg text-xs font-bold transition focus:outline-none disabled:cursor-not-allowed disabled:opacity-60";
const outline = "border border-slate-200 bg-white text-slate-700 hover:bg-slate-50";
const active = "bg-brand-600 text-white hover:bg-brand-700";

export function Pagination({
  page,
  totalPages,
  onChange,
  disabled = false,
}: {
  page: number;
  totalPages: number;
  onChange: (page: number) => void;
  disabled?: boolean;
}) {
  const safeTotalPages = Math.max(1, totalPages);
  const currentPage = Math.min(Math.max(page, 1), safeTotalPages);
  const pages = getVisiblePages(currentPage, safeTotalPages);

  return (
    <nav className="flex items-center gap-1" aria-label="Phân trang">
      <button
        type="button"
        className={cn(pageButton, outline)}
        disabled={disabled || currentPage <= 1}
        onClick={() => onChange(currentPage - 1)}
        aria-label="Trang trước"
      >
        <ChevronLeft className="h-5 w-5 shrink-0" strokeWidth={2.5} />
      </button>
      {pages.map((item, index) => {
        const previous = pages[index - 1];
        return (
          <span key={item} className="contents">
            {previous && item - previous > 1 ? <span className="px-1 text-slate-400">…</span> : null}
            <button
              type="button"
              className={cn(pageButton, item === currentPage ? active : outline)}
              disabled={disabled}
              onClick={() => onChange(item)}
              aria-current={item === currentPage ? "page" : undefined}
            >
              {item}
            </button>
          </span>
        );
      })}
      <button
        type="button"
        className={cn(pageButton, outline)}
        disabled={disabled || currentPage >= safeTotalPages}
        onClick={() => onChange(currentPage + 1)}
        aria-label="Trang sau"
      >
        <ChevronRight className="h-5 w-5 shrink-0" strokeWidth={2.5} />
      </button>
    </nav>
  );
}
