"use client";

import React, { useEffect, useState } from "react";
import QRCode from "qrcode";

export function ProfileQrMatrix({
  value,
  size = 200,
  label,
}: {
  value: string;
  size?: number;
  label?: string;
}) {
  const [svgMarkup, setSvgMarkup] = useState<string>("");

  useEffect(() => {
    let active = true;
    QRCode.toString(value, {
      type: "svg",
      errorCorrectionLevel: "M",
      margin: 2,
      width: size,
      color: {
        dark: "#171815",
        light: "#ffffff",
      },
    })
      .then((svg) => {
        if (active) setSvgMarkup(svg);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [value, size]);

  return (
    <div className="inline-flex flex-col items-center gap-2">
      <div
        className="rounded-2xl ink-border ink-shadow-sm p-3 bg-white flex items-center justify-center"
        style={{ width: size + 24, height: size + 24 }}
      >
        {svgMarkup ? (
          <div
            className="w-full h-full [&>svg]:w-full [&>svg]:h-full"
            dangerouslySetInnerHTML={{ __html: svgMarkup }}
          />
        ) : (
          <div className="h-full w-full rounded-xl bg-black/5 animate-pulse" />
        )}
      </div>
      {label ? (
        <span className="text-xs font-bold opacity-75">{label}</span>
      ) : null}
    </div>
  );
}
