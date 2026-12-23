import { Component, type ReactNode } from "react";
import { t, useLanguage } from "../i18n/index.ts";
import { Button } from "../ui/Button.tsx";

/** Keeps a mistake in one tab from taking the whole island down. */
export class TabBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return <Failed onRetry={() => this.setState({ failed: false })} />;
  }
}

function Failed({ onRetry }: { onRetry: () => void }) {
  useLanguage();
  return (
    <div className="failed" role="alert">
      <p>{t("tabs.failed")}</p>
      <Button onClick={onRetry}>{t("tabs.retry")}</Button>
    </div>
  );
}
