import React from 'react';

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  State
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      message: error?.message || 'Произошла непредвиденная ошибка интерфейса.',
    };
  }

  componentDidCatch(error: Error) {
    console.error('ErrorBoundary caught:', error);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#111315] text-[#ECEFF2] flex items-center justify-center p-6">
          <div className="tac-frame max-w-md w-full bg-[#15181C] border border-[#262A30] rounded-[2px] p-6 space-y-4">
            <h1 className="font-display text-xl font-bold uppercase tracking-[0.04em] text-[#ECEFF2]">
              Ошибка загрузки раздела
            </h1>
            <p className="text-sm text-[#8E95A0] break-words">
              {this.state.message}
            </p>
            <button
              onClick={() => window.location.reload()}
              className="px-4 py-2 text-xs font-mono font-bold uppercase tracking-[0.08em] bg-[#C6F02B] text-[#111315] rounded-[2px] hover:bg-[#D4F750] transition-colors"
            >
              Перезагрузить страницу
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
