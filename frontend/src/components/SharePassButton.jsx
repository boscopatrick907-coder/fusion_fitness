import { Share2 } from "lucide-react";
import { QRCodeCanvas } from "qrcode.react";
import { useRef, useState } from "react";

import { t } from "../i18n/index.js";
import Button from "./Button.jsx";
import { useToastStore } from "./toastStore.js";

const W = 1080;
const H = 1440;

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function loadImage(src) {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null); // the pass still works without the monogram
    img.src = src;
  });
}

/** Draws the member's pass as an image: the monogram, the gym, the name, the QR code. */
export async function drawPass({ qrCanvas, memberName, gymName }) {
  const monogram = await loadImage("/brand/monogram.svg");
  if (document.fonts?.load) {
    await Promise.all([
      document.fonts.load('80px "Instrument Serif"'),
      document.fonts.load('500 36px "Geist Variable"'),
    ]).catch(() => {});
  }
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");

  // The one gradient of Encre & Framboise: ink glowing raspberry from the top right.
  ctx.fillStyle = "#141414";
  ctx.fillRect(0, 0, W, H);
  const glow = ctx.createRadialGradient(W, 0, 0, W, 0, W * 1.25);
  glow.addColorStop(0, "#C2185B");
  glow.addColorStop(0.34, "#6E0F3A");
  glow.addColorStop(0.7, "#1C1015");
  glow.addColorStop(1, "rgba(20,20,20,0)");
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, W, H);

  // The monogram, then the club's name and the gym.
  const textX = monogram ? 238 : 96;
  if (monogram) ctx.drawImage(monogram, 84, 84, 140, 140);
  ctx.fillStyle = "#FFFFFF";
  ctx.textBaseline = "alphabetic";
  ctx.font = '72px "Instrument Serif", Georgia, serif';
  ctx.fillText("Fusion Fitness", textX, 170);
  ctx.fillStyle = "rgba(255,255,255,0.75)";
  ctx.font = '500 34px "Geist Variable", system-ui, sans-serif';
  ctx.fillText(gymName || "", textX, 224);

  // The member's name, shrunk to fit on one line.
  ctx.fillStyle = "#FFFFFF";
  let size = 96;
  do {
    ctx.font = `${size}px "Instrument Serif", Georgia, serif`;
    size -= 4;
  } while (ctx.measureText(memberName).width > W - 192 && size > 40);
  ctx.fillText(memberName, 96, 380);

  // The QR code on a white card, with a quiet margin so any phone can read it.
  const card = 760;
  const cx = (W - card) / 2;
  const cy = 470;
  ctx.fillStyle = "#FFFFFF";
  roundRect(ctx, cx, cy, card, card, 40);
  ctx.fill();
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(qrCanvas, cx + 60, cy + 60, card - 120, card - 120);

  ctx.fillStyle = "rgba(255,255,255,0.8)";
  ctx.font = '500 34px "Geist Variable", system-ui, sans-serif';
  ctx.textAlign = "center";
  ctx.fillText(t("members.passCaption"), W / 2, cy + card + 110);

  return new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
}

/**
 * "Envoyer le pass": makes the pass image and opens the phone's share menu
 * (WhatsApp, SMS…). Where sharing files is not possible (a computer), the
 * image is downloaded instead.
 */
export default function SharePassButton({ member, gymName }) {
  const qrRef = useRef(null);
  const [busy, setBusy] = useState(false);
  const addToast = useToastStore((state) => state.addToast);

  async function handleShare() {
    if (busy || !qrRef.current) return;
    setBusy(true);
    try {
      const blob = await drawPass({ qrCanvas: qrRef.current, memberName: member.name, gymName });
      const fileName = `pass-${member.name.replace(/[^\p{L}\p{N}]+/gu, "-").toLowerCase()}.png`;
      const file = new File([blob], fileName, { type: "image/png" });
      if (navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file], title: t("members.passShareTitle"), text: t("members.passShareText") });
        return;
      }
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = fileName;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 2000);
      addToast({ title: t("members.passDownloaded"), variant: "success" });
    } catch (err) {
      if (err?.name !== "AbortError") {
        addToast({ title: t("members.passShareFailed"), variant: "warning" });
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      {/* Hidden, high-resolution code used to draw the image. */}
      <QRCodeCanvas
        ref={qrRef}
        value={member.qr_token}
        size={640}
        level="M"
        marginSize={0}
        bgColor="#FFFFFF"
        fgColor="#141414"
        style={{ display: "none" }}
        aria-hidden="true"
      />
      <Button variant="ink" size="md" icon={<Share2 size={18} aria-hidden="true" />} onClick={handleShare} loading={busy}>
        {t("members.sharePass")}
      </Button>
    </>
  );
}
