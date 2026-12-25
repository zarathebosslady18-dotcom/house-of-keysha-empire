import { Component, type ErrorInfo, type ReactNode } from 'react';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    let friendly = error.message || 'An unexpected error occurred.';
    try {
      const parsed = JSON.parse(error.message) as { error?: string; operationType?: string };
      if (parsed?.error) {
        friendly = parsed.error.includes('Missing or insufficient permissions')
          ? 'Your session does not have permission for this action. If you are staff, sign in with an authorized account.'
          : parsed.error;
      }
    } catch {
      // plain string error
    }
    return { hasError: true, message: friendly };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Application ErrorBoundary:', error, info.componentStack);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex min-h-screen items-center justify-center bg-[#09090d] p-6 text-[#ece9f2]">
          <div className="w-full max-w-md rounded-xl border border-[#232331] bg-[#111118] p-8 text-center">
            <p className="text-xs font-medium tracking-[0.2em] text-[#e8b84b]">
              HOUSE OF KEYSHA
            </p>
            <h1 className="mt-2 font-display text-3xl font-semibold text-[#f4f1fa]">
              Something went wrong
            </h1>
            <p className="mt-3 text-sm leading-relaxed text-[#928ea3]">{this.state.message}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-6 inline-flex items-center justify-center rounded-md bg-[#e8b84b] px-6 py-2.5 text-sm font-semibold text-[#09090d] transition-colors hover:bg-[#f5d47a]"
            >
              Reload Page
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
