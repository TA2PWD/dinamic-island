import { Component, type ReactNode } from "react";
import { Button } from "../ui/Button.tsx";

/** Keeps a mistake in one tab from taking the whole island down. */
export class TabBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div className="failed" role="alert">
        <p>Bu sekme açılamadı</p>
        <Button onClick={() => this.setState({ failed: false })}>Yeniden dene</Button>
      </div>
    );
  }
}
