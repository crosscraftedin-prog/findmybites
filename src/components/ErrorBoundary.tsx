import { Component, ErrorInfo, ReactNode } from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';
import { reportClientError } from '../utils/analytics';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('App ErrorBoundary caught:', error, info);
    reportClientError(error, {
      source: 'ErrorBoundary',
      componentStack: info.componentStack || undefined,
    });
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex min-h-screen items-center justify-center bg-background p-6 text-foreground">
          <div className="w-full max-w-md rounded-2xl border border-border bg-card p-6 text-center shadow-lg">
            <div className="mx-auto grid size-12 place-items-center rounded-xl bg-amber-500/15 text-amber-600">
              <AlertTriangle className="size-6" aria-hidden="true" />
            </div>
            <h1 className="mt-4 text-lg font-extrabold text-foreground">
              Something went wrong
            </h1>
            <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
              Something went wrong. Please refresh or contact us on WhatsApp.
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-5 inline-flex cursor-pointer items-center gap-2 rounded-xl bg-brand px-5 py-2.5 text-xs font-bold text-brand-foreground hover:bg-brand-hover"
            >
              <RefreshCw className="size-4" aria-hidden="true" />
              Reload FindMyBites
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
