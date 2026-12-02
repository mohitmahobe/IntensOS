import React from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';
import { Button } from './Button';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { hasError: true, message: error.message || 'Unexpected rendering error' };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex min-h-[320px] flex-col items-center justify-center rounded-xl border border-rose-500/30 bg-rose-950/15 p-8 text-center">
          <AlertTriangle className="h-8 w-8 text-rose-400" />
          <h3 className="mt-3 text-base font-semibold text-slate-100">Something went wrong</h3>
          <p className="mt-1 max-w-md text-xs text-slate-400">{this.state.message}</p>
          <Button
            className="mt-5"
            variant="secondary"
            onClick={() => this.setState({ hasError: false, message: '' })}
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Recover View
          </Button>
        </div>
      );
    }
    return this.props.children;
  }
}
