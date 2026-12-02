import React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { Loader2 } from 'lucide-react';
import { cn } from '@/lib/utils';

const buttonVariants = cva(
  'inline-flex items-center justify-center gap-2 rounded-lg text-sm font-medium transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/70 disabled:pointer-events-none disabled:opacity-50 cursor-pointer',
  {
    variants: {
      variant: {
        primary:
          'bg-gradient-to-r from-blue-600 to-violet-600 text-white shadow-lg shadow-blue-950/40 hover:from-blue-500 hover:to-violet-500',
        secondary:
          'bg-slate-800/90 text-slate-100 border border-slate-700/80 hover:bg-slate-800 hover:border-slate-600',
        outline:
          'border border-slate-700/80 bg-transparent text-slate-200 hover:bg-slate-800/60 hover:text-white',
        ghost: 'text-slate-300 hover:bg-slate-800/60 hover:text-white',
        danger:
          'bg-rose-600/90 text-white hover:bg-rose-500 border border-rose-500/40',
        success:
          'bg-emerald-600/90 text-white hover:bg-emerald-500 border border-emerald-500/40',
      },
      size: {
        sm: 'h-8 px-3 text-xs',
        md: 'h-9 px-4',
        lg: 'h-11 px-5 text-sm',
        icon: 'h-9 w-9',
      },
    },
    defaultVariants: {
      variant: 'primary',
      size: 'md',
    },
  }
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  loading?: boolean;
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, loading, children, disabled, ...props }, ref) => (
    <button
      ref={ref}
      className={cn(buttonVariants({ variant, size }), className)}
      disabled={disabled || loading}
      {...props}
    >
      {loading && <Loader2 className="h-4 w-4 animate-spin" />}
      {children}
    </button>
  )
);
Button.displayName = 'Button';
