import React from 'react';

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
    return {
      hasError: true,
      message: error?.message || 'Error inesperado en la aplicación.',
    };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#071426] flex items-center justify-center p-6">
          <div className="max-w-lg w-full bg-[#0C213D] border border-[#1E3A5F] rounded-xl p-8">
            <h1 className="text-xl font-semibold text-white">
              Se interrumpió la sesión de datos
            </h1>
            <p className="mt-2 text-sm text-slate-300 leading-relaxed">
              Ocurrió un error al sincronizar con la base de datos o procesar la vista. Puedes recargar la página para restablecer la conexión.
            </p>
            <div className="mt-4 p-3 bg-[#071426] border border-[#1E3A5F] rounded-lg text-xs font-mono text-slate-300 break-all max-h-40 overflow-auto">
              {this.state.message}
            </div>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-6 px-4 py-2 bg-slate-600 border border-slate-500/60 text-white text-sm font-medium rounded-lg hover:bg-slate-500 transition-colors cursor-pointer"
            >
              Recargar aplicación
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
