import { cn } from '@/lib/utils';

interface BrandLogoProps {
  className?: string;
  size?: 'sm' | 'md' | 'lg';
}

export function BrandLogo({ className, size = 'md' }: BrandLogoProps) {
  const dims = size === 'sm' ? 'h-8 w-8' : size === 'lg' ? 'h-11 w-11' : 'h-9 w-9';

  return (
    <div
      className={cn(
        'relative flex shrink-0 items-center justify-center rounded-xl border border-blue-500/35 bg-[#0B1224] shadow-lg shadow-blue-950/50',
        dims,
        className
      )}
      aria-hidden="true"
    >
      <svg
        viewBox="0 0 32 32"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="h-[68%] w-[68%]"
      >
        <defs>
          <linearGradient id="intentos-rail" x1="4" y1="6" x2="28" y2="26" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#38BDF8" />
            <stop offset="55%" stopColor="#3B82F6" />
            <stop offset="100%" stopColor="#818CF8" />
          </linearGradient>
        </defs>
        {/* Minimalist geometric intent-to-execution mark: vertical origin pillar + direct command vector + target node */}
        <rect x="4" y="6" width="3.5" height="20" rx="1.75" fill="url(#intentos-rail)" />
        <path
          d="M11.5 9.5L18.5 16L11.5 22.5"
          stroke="url(#intentos-rail)"
          strokeWidth="3"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <rect x="19" y="20" width="9" height="3" rx="1.5" fill="#60A5FA" />
        <circle cx="24.5" cy="11" r="2.75" fill="#38BDF8" />
      </svg>
    </div>
  );
}
