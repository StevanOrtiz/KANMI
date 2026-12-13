import { Component, type ErrorInfo, type ReactNode } from "react";
import { Button } from "@/components/ui/Button";
import { api } from "@/lib/api";
import { useNavStore } from "@/stores/navStore";

/** One per page: a crash in one screen leaves the rest of the app working. */
export class ErrorBoundary extends Component<
  { name: string; children: ReactNode },
  { failed: boolean }
> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    void api.app.logError(
      `${this.props.name}: ${error.stack ?? error.message}\n${info.componentStack}`,
    );
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div className="flex h-full flex-col items-center justify-center gap-4 p-6 text-center">
        <h2 className="text-lg font-semibold">Algo falló en {this.props.name}</h2>
        <div className="flex gap-2">
          <Button variant="primary" onClick={() => this.setState({ failed: false })}>
            Volver a intentar
          </Button>
          <Button
            onClick={() => {
              this.setState({ failed: false });
              useNavStore.getState().go({ section: "inicio" });
            }}
          >
            Ir al Resumen
          </Button>
        </div>
      </div>
    );
  }
}
