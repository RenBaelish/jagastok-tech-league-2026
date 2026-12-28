"use client";

import * as React from "react";
import JsBarcode from "jsbarcode";

export function BarcodeSvg({ value }: { value: string }) {
  const svgRef = React.useRef<SVGSVGElement | null>(null);

  React.useEffect(() => {
    if (!svgRef.current || !value) {
      return;
    }
    try {
      JsBarcode(svgRef.current, value, {
        format: "CODE128",
        lineColor: "#09090b",
        width: 2,
        height: 56,
        displayValue: true,
        font: "monospace",
        fontSize: 13,
        margin: 8,
      });
    } catch {
      return;
    }
  }, [value]);

  return <svg ref={svgRef} className="max-w-full" />;
}
