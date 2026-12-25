"use client";

import { AlertTriangle, RotateCcw } from "lucide-react";
import { Component, type ReactNode } from "react";
import { Button } from "./button";

type BoundaryProps = { children: ReactNode };
type BoundaryState = { failed: boolean };

export class ErrorBoundary extends Component<BoundaryProps, BoundaryState> {
  state: BoundaryState = { failed: false };
  static getDerivedStateFromError(): BoundaryState {
    return { failed: true };
  }
  componentDidCatch(error: Error) {
    console.error("TenderFlow render error", error);
  }
  render() {
    if (this.state.failed)
      return (
        <main className="hydration-screen">
          <div className="hydration-card">
            <div
              className="empty-icon-wrap mx-auto"
              style={{ background: "var(--danger-soft)", color: "var(--danger-fg)" }}
            >
              <AlertTriangle size={40} />
            </div>
            <h3 className="m-0 mb-2 text-[20px] font-semibold">
              This screen could not be displayed
            </h3>
            <p className="muted mb-5 text-[15px] leading-relaxed">
              Something went wrong while opening this screen. Your saved records have not been affected. Refresh the page to continue working.
            </p>
            <Button variant="primary" onClick={() => window.location.reload()}>
              <RotateCcw size={18} /> Refresh application
            </Button>
          </div>
        </main>
      );
    return this.props.children;
  }
}
