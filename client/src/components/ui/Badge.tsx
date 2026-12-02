import React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/utils';

const badgeVariants = cva(
  'inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-xs font-medium ring-1 ring-inset',
  {
    variants: {
      variant: {
        default: 'bg-slate-800/80 text-slate-300 ring-slate-700',
        blue: 'bg-blue-500/15 text-blue-300 ring-blue-500/30',
        violet: 'bg-violet-500/15 text-violet-300 ring-violet-500/30',
        success: 'bg-emerald-500/15 text-emerald-300 ring-emerald-500/30',
        warning: 'bg-amber-500/15 text-amber-300 ring-amber-500/30',
        danger: 'bg-rose-500/15 text-rose-300 ring-rose-500/30',
      },
    },
    defaultVariants: {
      variant: 'default',
    },
  }
);

export interface BadgeProps
  extends React.HTMLAttributes<HTMLSpanElement>,
    VariantProps<typeof badgeVariants> {}

export function Badge({ className, variant, ...props }: BadgeProps) {
  return <span className={cn(badgeVariants({ variant }), className)} {...props} />;
}
