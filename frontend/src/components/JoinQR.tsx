import { useState } from "react";
import { QRCodeSVG } from "qrcode.react";

/**
 * Generates a QR code for the LAN join URL so another device on the same
 * Wi-Fi can scan and join immediately.
 */
export default function JoinQR({ joinUrl }: { joinUrl: string }) {
  const [copied, setCopied] = useState(false);

  const copyUrl = () => {
    if (navigator.clipboard?.writeText) {
      navigator.clipboard
        .writeText(joinUrl)
        .then(() => {
          setCopied(true);
          setTimeout(() => setCopied(false), 2000);
        })
        .catch(() => {});
    }
  };

  return (
    <div className="rounded-xl bg-white p-4 flex flex-col items-center gap-3 w-full">
      <QRCodeSVG value={joinUrl} size={168} />
      <span className="text-zinc-700 text-xs font-mono break-all text-center select-all">
        {joinUrl}
      </span>
      <button
        type="button"
        onClick={copyUrl}
        className="w-full h-9 px-3 rounded-lg bg-zinc-900 hover:bg-zinc-800 text-white text-xs font-medium transition"
      >
        {copied ? "Copied" : "Copy link"}
      </button>
    </div>
  );
}
