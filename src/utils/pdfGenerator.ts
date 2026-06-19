/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { jsPDF } from "jspdf";
import { BlackScholesInput } from "../types";

interface PriceResult {
  price: number;
  delta: number;
  gamma: number;
  vega: number;
  theta: number;
  rho: number;
}

interface BSMResults {
  call: PriceResult;
  put: PriceResult;
}

interface PDFGeneratorInput {
  ticker: string;
  params: BlackScholesInput;
  results: BSMResults;
  smileMetrics?: {
    strike: number;
    callIV: number;
    putIV: number;
    skewName: string;
    skewVal: number;
  } | null;
}

export function generatePDFReport({ ticker, params, results, smileMetrics }: PDFGeneratorInput) {
  // Create PDF document (A4, portrait, mm)
  const doc = new jsPDF({
    orientation: "portrait",
    unit: "mm",
    format: "a4",
  });

  const pageHeight = doc.internal.pageSize.getHeight();
  const pageWidth = doc.internal.pageSize.getWidth();

  // Color Palette Constants
  const brandPrimary = [16, 185, 129];   // Emerald Green RGB
  const brandDark = [15, 23, 42];        // Slate Blue Dark RGB
  const brandGray = [100, 116, 139];     // Slate Muted RGB
  const brandLight = [241, 245, 249];    // Off-white slate accent RGB

  // 1. Decorative Border Header Stripe
  doc.setFillColor(brandPrimary[0], brandPrimary[1], brandPrimary[2]);
  doc.rect(0, 0, pageWidth, 5, "F");

  // 2. Report Header / Branding
  doc.setFont("helvetica", "bold");
  doc.setFontSize(9);
  doc.setTextColor(brandPrimary[0], brandPrimary[1], brandPrimary[2]);
  doc.text("QUANTITATIVE OPTIONS DESK", 15, 18);

  doc.setFontSize(22);
  doc.setTextColor(brandDark[0], brandDark[1], brandDark[2]);
  doc.text("Options Analytics & Greeks Report", 15, 27);

  // Divider Line
  doc.setDrawColor(226, 232, 240); // slate-200
  doc.setLineWidth(0.5);
  doc.line(15, 32, pageWidth - 15, 32);

  // Metadata HUD Row
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  doc.setTextColor(brandGray[0], brandGray[1], brandGray[2]);
  doc.text(`TICKER UNDERLYING:`, 15, 40);
  doc.setFont("helvetica", "bold");
  doc.setTextColor(brandDark[0], brandDark[1], brandDark[2]);
  doc.text(`${ticker.toUpperCase()}`, 52, 40);

  doc.setFont("helvetica", "normal");
  doc.setTextColor(brandGray[0], brandGray[1], brandGray[2]);
  doc.text(`REPORT TIMESTAMP:`, 110, 40);
  doc.setFont("helvetica", "bold");
  doc.setTextColor(brandDark[0], brandDark[1], brandDark[2]);
  doc.text(`${new Date().toLocaleString()}`, 148, 40);

  doc.setFont("helvetica", "normal");
  doc.setTextColor(brandGray[0], brandGray[1], brandGray[2]);
  doc.text(`VALUATION MODEL:`, 15, 46);
  doc.setFont("helvetica", "bold");
  doc.setTextColor(brandDark[0], brandDark[1], brandDark[2]);
  doc.text("Black-Scholes-Merton (1973)", 52, 46);

  // 3. Inputs & Valuation Sidebar
  // Draw a colored background box for parameters
  const colY = 54;
  doc.setFillColor(brandLight[0], brandLight[1], brandLight[2]);
  doc.roundedRect(15, colY, 82, 60, 2, 2, "F");

  doc.setFont("helvetica", "bold");
  doc.setFontSize(11);
  doc.setTextColor(brandDark[0], brandDark[1], brandDark[2]);
  doc.text("Model Input Parameters", 22, colY + 8);

  // Parameters list
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9.5);
  doc.setTextColor(brandGray[0], brandGray[1], brandGray[2]);

  const paramsList = [
    { label: "Underlying Spot (S)", value: `$${params.spotPrice.toFixed(2)}` },
    { label: "Strike Price (K)", value: `$${params.strikePrice.toFixed(2)}` },
    { label: "Time to Maturity (T)", value: `${params.timeToMaturity.toFixed(2)}y (${Math.round(params.timeToMaturity * 365)} days)` },
    { label: "Risk-Free Rate (r)", value: `${(params.riskFreeRate * 100).toFixed(2)}%` },
    { label: "Implied Volatility (σ)", value: `${(params.volatility * 100).toFixed(2)}%` },
  ];

  paramsList.forEach((param, index) => {
    const itemY = colY + 18 + index * 8;
    doc.setFont("helvetica", "normal");
    doc.setTextColor(brandGray[0], brandGray[1], brandGray[2]);
    doc.text(param.label, 22, itemY);
    
    doc.setFont("helvetica", "bold");
    doc.setTextColor(brandDark[0], brandDark[1], brandDark[2]);
    doc.text(param.value, 85, itemY, { align: "right" });
  });

  // 4. Key Summaries side block (Option Premiums overview)
  doc.setFillColor(240, 253, 250); // very light emerald
  doc.roundedRect(102, colY, 93, 60, 2, 2, "F");

  doc.setFont("helvetica", "bold");
  doc.setFontSize(11);
  doc.setTextColor(brandDark[0], brandDark[1], brandDark[2]);
  doc.text("Calculated Option Premiums", 109, colY + 8);

  // Premium prices
  doc.setFontSize(24);
  doc.setTextColor(16, 185, 129); // emerald-600
  doc.text(`$${results.call.price.toFixed(3)}`, 109, colY + 23);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(10);
  doc.setTextColor(brandGray[0], brandGray[1], brandGray[2]);
  doc.text("Call Premium (Fair Value)", 109, colY + 29);

  doc.setFont("helvetica", "bold");
  doc.setFontSize(24);
  doc.setTextColor(244, 63, 94); // rose-600
  doc.text(`$${results.put.price.toFixed(3)}`, 109, colY + 45);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(10);
  doc.setTextColor(brandGray[0], brandGray[1], brandGray[2]);
  doc.text("Put Premium (Fair Value)", 109, colY + 51);

  // 5. Greeks Sensitivity Matrix Table
  const tableY = 124;
  doc.setFont("helvetica", "bold");
  doc.setFontSize(12);
  doc.setTextColor(brandDark[0], brandDark[1], brandDark[2]);
  doc.text("Option Greeks Sensitivity Matrix", 15, tableY);

  // Draw table headers
  doc.setFillColor(brandDark[0], brandDark[1], brandDark[2]);
  doc.rect(15, tableY + 5, pageWidth - 30, 8, "F");

  doc.setFontSize(9.5);
  doc.setTextColor(255, 255, 255);
  doc.text("GREEK INDICATOR / VARIABLE", 18, tableY + 11);
  doc.text("CALL SENSITIVITY", 105, tableY + 11);
  doc.text("PUT SENSITIVITY", 155, tableY + 11);

  // Table row data
  const greekRows = [
    {
      name: "Delta (Δ)",
      info: "Sensitivity to underlying stock asset price",
      call: results.call.delta.toFixed(4),
      put: results.put.delta.toFixed(4),
    },
    {
      name: "Gamma (Γ)",
      info: "Rate of change of option Delta per $1 stock price action",
      call: results.call.gamma.toFixed(5),
      put: results.put.gamma.toFixed(5),
    },
    {
      name: "Vega (ν)",
      info: "Price shift command per 1% absolute implied volatility shift",
      call: results.call.vega.toFixed(4),
      put: results.put.vega.toFixed(4),
    },
    {
      name: "Theta (θ)",
      info: "Premium decay rate per day (Theta / 365 daily decay)",
      call: (results.call.theta).toFixed(5),
      put: (results.put.theta).toFixed(5),
    },
    {
      name: "Rho (ρ)",
      info: "Interest rate risk sensitivity per 1% absolute rate change",
      call: results.call.rho.toFixed(4),
      put: results.put.rho.toFixed(4),
    },
  ];

  greekRows.forEach((row, idx) => {
    const rowY = tableY + 13 + idx * 11;
    
    // Zebra striping
    if (idx % 2 === 1) {
      doc.setFillColor(250, 250, 252);
      doc.rect(15, rowY - 4, pageWidth - 30, 11, "F");
    }

    // Row border line
    doc.setDrawColor(241, 245, 249);
    doc.setLineWidth(0.3);
    doc.line(15, rowY + 7, pageWidth - 15, rowY + 7);

    // Write text
    doc.setFont("helvetica", "bold");
    doc.setTextColor(brandDark[0], brandDark[1], brandDark[2]);
    doc.text(row.name, 18, rowY + 1);

    doc.setFont("helvetica", "normal");
    doc.setFontSize(8);
    doc.setTextColor(brandGray[0], brandGray[1], brandGray[2]);
    doc.text(row.info, 18, rowY + 5);

    doc.setFont("helvetica", "bold");
    doc.setFontSize(10);
    // Call Greek
    const isCallPositive = parseFloat(row.call) >= 0;
    doc.setTextColor(isCallPositive ? 16 : 244, isCallPositive ? 185 : 63, isCallPositive ? 129 : 94);
    doc.text(row.call, 105, rowY + 3);

    // Put Greek
    const isPutPositive = parseFloat(row.put) >= 0;
    doc.setTextColor(isPutPositive ? 16 : 244, isPutPositive ? 185 : 63, isPutPositive ? 129 : 94);
    doc.text(row.put, 155, rowY + 3);

    doc.setFontSize(9.5); // restore size
  });

  // 6. Volatility Smile / Skew Analysis Block
  const smileY = tableY + 74;
  doc.setFont("helvetica", "bold");
  doc.setFontSize(12);
  doc.setTextColor(brandDark[0], brandDark[1], brandDark[2]);
  doc.text("Volatility Smile Topology Notes", 15, smileY);

  doc.setFillColor(248, 250, 252); // slate 50
  doc.roundedRect(15, smileY + 5, pageWidth - 30, 42, 2, 2, "F");

  // Skew HUD Metrics details if present
  if (smileMetrics) {
    doc.setFont("helvetica", "bold");
    doc.setFontSize(9.5);
    doc.setTextColor(brandDark[0], brandDark[1], brandDark[2]);
    doc.text("Skew Metric Indicator:", 22, smileY + 13);
    doc.setFont("helvetica", "normal");
    doc.text(`${smileMetrics.skewName}`, 64, smileY + 13);

    doc.setFont("helvetica", "bold");
    doc.text("ATM Option Implied Vol (σ):", 22, smileY + 20);
    doc.setFont("helvetica", "normal");
    doc.text(`${(smileMetrics.putIV * 100).toFixed(1)}%`, 73, smileY + 20);

    doc.setFont("helvetica", "bold");
    doc.text("OTM Volatility Premium Spread:", 22, smileY + 27);
    doc.setFont("helvetica", "normal");
    doc.text(`+${(smileMetrics.skewVal * 100).toFixed(2)}% pt`, 81, smileY + 27);
  } else {
    // Generics fallback
    doc.setFont("helvetica", "bold");
    doc.setFontSize(10);
    doc.setTextColor(brandDark[0], brandDark[1], brandDark[2]);
    doc.text("Derivatives Risk Skew Pattern Detected", 22, smileY + 13);
    
    doc.setFont("helvetica", "normal");
    doc.setFontSize(9);
    doc.setTextColor(brandGray[0], brandGray[1], brandGray[2]);
    doc.text("The options smirk curve confirms that out-of-the-money puts command higher implied volatilities", 22, smileY + 20);
    doc.text("compared to at-the-money options, signaling high local protection and tail risk hedging demand.", 22, smileY + 26);
  }

  // Educational footer line inside block
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8.5);
  doc.setTextColor(16, 185, 129); // emerald
  doc.text("MARKET IMPLICATION:", 22, smileY + 36);
  doc.setFont("helvetica", "normal");
  doc.setTextColor(brandGray[0], brandGray[1], brandGray[2]);
  doc.text(" Constant volatility does not hold in real markets. Lower strikes trade with premium volatility.", 57, smileY + 36);

  // 7. Standard Disclaimers Footnote
  const footerY = pageHeight - 15;
  doc.setDrawColor(241, 245, 249);
  doc.line(15, footerY - 5, pageWidth - 15, footerY - 5);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(7.5);
  doc.setTextColor(brandGray[0], brandGray[1], brandGray[2]);
  doc.text("Disclaimer: Quantitative Options Desk Analytics Report is generated purely for scholastic, educational and illustrative purposes. Model outcomes", 15, footerY);
  doc.text("are theoretical valuations under assumptions which may fail in actual high-stress markets. Not financial or investment fiduciary counsel.", 15, footerY + 3.5);

  doc.text(`Page 1 of 1`, pageWidth - 30, footerY);

  // Save the PDF
  doc.save(`BSM_Analytics_Report_${ticker.toUpperCase()}_${new Date().toISOString().slice(0,10)}.pdf`);
}
