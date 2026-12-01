import React from 'react';

interface State {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error: Error): State {
    const raw = (error?.message || '').trim();
    const looksTechnical =
      !raw ||
      raw.startsWith('{') ||
      raw.includes('authInfo') ||
      raw.includes('operationType') ||
      raw.length > 160;
    return {
      hasError: true,
      errorMessage: looksTechnical
        ? 'Something unexpected happened while loading this view. Your bag is safe—please return to the shop and try again.'
        : raw,
    };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    console.error('Handicraft UI ErrorBoundary caught error:', error, info.componentStack);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#FBF9FD] dark:bg-[#100D18] flex items-center justify-center p-6">
          <div className="max-w-lg w-full bg-white dark:bg-[#1A1527] border border-[#E5DEF0] dark:border-[#2E2642] rounded-xl p-8">
            <h2 className="font-display text-2xl font-semibold text-[#211B2E] dark:text-[#F6F2FD] mb-3">
              Something interrupted your session
            </h2>
            <p className="text-sm text-[#5A5268] dark:text-[#C7BDD9] leading-relaxed mb-6 break-words">
              {this.state.errorMessage}
            </p>
            <button
              type="button"
              onClick={() => this.setState({ hasError: false, errorMessage: '' })}
              className="px-5 py-2.5 text-sm font-medium bg-[#5E43A6] text-white rounded-lg hover:bg-[#4B338C] transition-colors cursor-pointer"
            >
              Return to Handicraft
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
