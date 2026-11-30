import { AlertTriangle, RefreshCw } from "lucide-react";
import { Component } from "react";

import { t } from "../i18n/index.js";
import { reportError } from "../utils/errorReporting.js";
import Button from "./Button.jsx";
import Card from "./Card.jsx";
import styles from "./ErrorBoundary.module.css";

/**
 * Top-level React Error Boundary preserving offline IndexedDB check-in state on render crashes.
 */
export default class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }

  componentDidCatch(error, errorInfo) {
    reportError(error, {
      componentStack: errorInfo?.componentStack || "",
    });
    if (typeof this.props.onError === "function") {
      this.props.onError(error, errorInfo);
    }
  }

  handleRetry = () => {
    this.setState({ hasError: false, error: null });
    if (typeof this.props.onReset === "function") {
      this.props.onReset();
    }
  };

  handleReload = () => {
    if (typeof this.props.onReload === "function") {
      this.props.onReload();
      return;
    }
    window.location.reload();
  };

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div className={styles.viewport} role="alert">
        <Card padding="lg" className={styles.card}>
          <div className={styles.iconBadge} aria-hidden="true">
            <AlertTriangle size={28} />
          </div>
          <h1 className={styles.title}>{t("errors.crashTitle")}</h1>
          <p className={styles.description}>{t("errors.crashDescription")}</p>
          <div className={styles.actions}>
            <Button
              variant="primary"
              size="lg"
              fullWidth
              icon={<RefreshCw size={18} aria-hidden="true" />}
              onClick={this.handleReload}
            >
              {t("errors.reloadApp")}
            </Button>
            <Button
              variant="secondary"
              size="md"
              fullWidth
              onClick={this.handleRetry}
            >
              {t("common.retry")}
            </Button>
          </div>
        </Card>
      </div>
    );
  }
}
