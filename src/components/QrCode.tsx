import { useEffect, useState } from "react";

/** A text as a picture another phone's camera can read. */
export default function QrCode({ text, label }: { text: string; label: string }) {
  const [code, setCode] = useState<{ side: number; path: string } | null>(null);

  useEffect(() => {
    let on = true;
    void import("@zxing/library").then(({ BarcodeFormat, EncodeHintType, QRCodeWriter }) => {
      const bits = new QRCodeWriter().encode(text, BarcodeFormat.QR_CODE, 0, 0, new Map([[EncodeHintType.MARGIN, 0]]));
      const side = bits.getWidth();
      let path = "";
      for (let y = 0; y < side; y++) for (let x = 0; x < side; x++) if (bits.get(x, y)) path += `M${x} ${y}h1v1h-1z`;
      if (on) setCode({ side, path });
    });
    return () => {
      on = false;
    };
  }, [text]);

  return (
    <svg role="img" aria-label={label} viewBox={`0 0 ${code?.side || 1} ${code?.side || 1}`} shapeRendering="crispEdges" className="own-light w-[208px] h-[208px] text-black">
      {code ? <path d={code.path} fill="currentColor" /> : null}
    </svg>
  );
}
