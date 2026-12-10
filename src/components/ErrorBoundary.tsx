import React from 'react';

interface ErrorBoundaryProps {
  children: React.ReactNode;
  scope?: string;
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error?.message || String(error || 'Unexpected UI error')
    };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    console.error(`[ErrorBoundary:${this.props.scope || 'app'}]`, error, info.componentStack);
  }

  render(): React.ReactNode {
    if (!this.state.hasError) return this.props.children;
    return (
      <div
        style={{
          minHeight: '100vh',
          width: '100%',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: 32,
          background: '#09090d',
          color: '#f4f4f8',
          fontFamily: "'Inter', system-ui, -apple-system, sans-serif"
        }}
      >
        <div
          style={{
            maxWidth: 520,
            width: '100%',
            padding: 24,
            borderRadius: 14,
            background: 'rgba(20, 20, 30, 0.96)',
            border: '1px solid rgba(248, 113, 113, 0.35)',
            boxShadow: '0 20px 60px rgba(0, 0, 0, 0.65)'
          }}
        >
          <div style={{ fontSize: 16, fontWeight: 700, color: '#fca5a5', marginBottom: 8 }}>
            Light Launcher recovered from an unexpected UI error
          </div>
          <div
            style={{
              fontSize: 12.5,
              color: 'rgba(255,255,255,0.72)',
              marginBottom: 16,
              lineHeight: 1.5,
              wordBreak: 'break-word'
            }}
          >
            {this.state.message}
          </div>
          <div style={{ display: 'flex', gap: 10 }}>
            <button
              type="button"
              onClick={() => this.setState({ hasError: false, message: '' })}
              style={{
                padding: '8px 14px',
                borderRadius: 8,
                border: '1px solid rgba(167, 139, 250, 0.45)',
                background: 'rgba(124, 58, 237, 0.25)',
                color: '#fff',
                fontSize: 13,
                fontWeight: 600,
                cursor: 'pointer'
              }}
            >
              Try Again
            </button>
            <button
              type="button"
              onClick={() => window.location.reload()}
              style={{
                padding: '8px 14px',
                borderRadius: 8,
                border: '1px solid rgba(255, 255, 255, 0.14)',
                background: 'rgba(255, 255, 255, 0.06)',
                color: '#fff',
                fontSize: 13,
                fontWeight: 600,
                cursor: 'pointer'
              }}
            >
              Reload Launcher
            </button>
          </div>
        </div>
      </div>
    );
  }
}
