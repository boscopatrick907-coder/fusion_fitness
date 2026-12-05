import { CameraOff, Search } from "lucide-react";
import QrScanner from "qr-scanner";
import { useEffect, useRef, useState } from "react";

import { t } from "../i18n/index.js";
import Button from "./Button.jsx";
import styles from "./QrScannerView.module.css";

const SCAN_COOLDOWN_MS = 2000;

/**
 * Rear-camera QR pass scanner using `nimiq/qr-scanner` with graceful permission/hardware fallback.
 */
export default function QrScannerView({
  active = true,
  onScan,
  onFallbackToSearch,
  onNoCamera,
}) {
  const videoRef = useRef(null);
  const onScanRef = useRef(onScan);
  const onNoCameraRef = useRef(onNoCamera);
  const lastScanRef = useRef({ value: "", time: 0 });
  const [cameraError, setCameraError] = useState("");

  useEffect(() => {
    onScanRef.current = onScan;
  }, [onScan]);

  useEffect(() => {
    onNoCameraRef.current = onNoCamera;
  }, [onNoCamera]);

  useEffect(() => {
    if (!active) {
      return undefined;
    }

    let cancelled = false;
    let scanner = null;
    setCameraError("");

    async function startCamera() {
      try {
        const hasCamera = await QrScanner.hasCamera().catch(() => false);
        if (cancelled) return;

        if (!hasCamera || !videoRef.current) {
          setCameraError(t("checkin.cameraUnavailable"));
          // A phone or computer with no camera at all: let the page go
          // straight to name search instead of showing this error first.
          onNoCameraRef.current?.();
          return;
        }

        scanner = new QrScanner(
          videoRef.current,
          (result) => {
            const raw = typeof result === "string" ? result : result?.data;
            const token = String(raw || "").trim();
            if (!token) return;

            const now = Date.now();
            if (
              lastScanRef.current.value === token &&
              now - lastScanRef.current.time < SCAN_COOLDOWN_MS
            ) {
              return;
            }
            lastScanRef.current = { value: token, time: now };
            onScanRef.current?.(token);
          },
          {
            preferredCamera: "environment",
            highlightScanRegion: true,
            highlightCodeOutline: true,
            returnDetailedScanResult: true,
          }
        );

        await scanner.start();
      } catch (err) {
        if (cancelled) return;
        const name = err?.name || "";
        const msg = String(err?.message || "").toLowerCase();
        if (name === "NotAllowedError" || msg.includes("permission")) {
          setCameraError(t("checkin.cameraPermissionDenied"));
        } else {
          setCameraError(t("checkin.cameraUnavailable"));
        }
      }
    }

    startCamera();

    return () => {
      cancelled = true;
      if (scanner) {
        try {
          scanner.stop();
          scanner.destroy();
        } catch {
          // Safe teardown if video stream was never initialized.
        }
      }
    };
  }, [active]);

  if (cameraError) {
    return (
      <div className={styles.fallbackCard} role="status">
        <div className={styles.fallbackIcon} aria-hidden="true">
          <CameraOff size={22} />
        </div>
        <p className={styles.fallbackText}>{cameraError}</p>
        {typeof onFallbackToSearch === "function" ? (
          <Button
            variant="secondary"
            size="md"
            icon={<Search size={18} aria-hidden="true" />}
            onClick={onFallbackToSearch}
          >
            {t("checkin.useSearchFallback")}
          </Button>
        ) : null}
      </div>
    );
  }

  return (
    <div className={styles.container}>
      <div className={styles.viewportWrap}>
        <video
          ref={videoRef}
          className={styles.video}
          muted
          playsInline
          aria-label={t("checkin.cameraScanning")}
        />
        <div className={styles.frameOverlay} aria-hidden="true" />
      </div>
      <p className={styles.hint}>{t("checkin.cameraScanning")}</p>
    </div>
  );
}
