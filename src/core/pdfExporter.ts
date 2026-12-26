import { jsPDF } from 'jspdf';
import type {
  GuniyaScale,
  LengthMeasurement,
  PolygonReport,
} from './guniyaEngine';
import type { PolylineReport } from '../content/magneticCanvas';

export interface PdfReportInput {
  scale: GuniyaScale;
  projection: string;
  khasraNo?: string;
  polygonReport?: PolygonReport;
  widthMeasurement?: LengthMeasurement;
  polylineReport?: PolylineReport;
  overlayDataUrl?: string | null;
}

export function exportMeasurementPdf(input: PdfReportInput): void {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const scaleLabel =
    input.scale === 'METRIC_1_4000'
      ? 'Metric Guniya (1:4000 | 1 Jarib = 20m = 100 Kadi)'
      : input.scale === 'GUNTER_1_3960'
      ? 'Gunter Guniya (1:3960 | 1 Jarib = 66ft = 100 Kadi)'
      : 'Shahjahani Jareeb (55 Gaj | 1 Jareeb = 20 Gattha = 50.292m)';

  let y = 16;
  doc.setFontSize(16);
  doc.setTextColor(15, 23, 42);
  doc.text('BhuMitra (UP) - Digital Guniya Report', 14, y);
  y += 7;

  doc.setFontSize(9.5);
  doc.setTextColor(71, 85, 105);
  doc.text(`Generated: ${new Date().toLocaleString('en-IN')}`, 14, y);
  y += 5;
  doc.text(`Scale Standard: ${scaleLabel}`, 14, y);
  y += 5;
  doc.text(`Map Projection: ${input.projection}`, 14, y);
  if (input.khasraNo) {
    y += 5;
    doc.text(`Khasra / Gata No.: ${input.khasraNo}`, 14, y);
  }
  y += 8;

  if (input.polygonReport) {
    const { area, perimeter, edgeLengths } = input.polygonReport;

    doc.setFontSize(12);
    doc.setTextColor(15, 23, 42);
    doc.text('Plot Area Summary', 14, y);
    y += 6;

    doc.setFontSize(9.5);
    const areaRows: Array<[string, string]> = [
      ['Hectares', `${area.hectares.toFixed(4)} ha`],
      ['Square Meters', `${area.sqMeters.toFixed(2)} sq.m`],
      ['Square Feet', `${area.sqFeet.toFixed(2)} sq.ft`],
      ['Square Yards', `${area.sqYards.toFixed(2)} sq.yd`],
      ['Acres', `${area.acres.toFixed(4)} ac`],
      ['Pucca Bigha', `${area.puccaBigha.toFixed(4)} Bigha`],
      [
        'Bigha Breakdown',
        `${area.bighaBreakdown.bigha} Bigha ${area.bighaBreakdown.biswa} Biswa ${area.bighaBreakdown.biswansi.toFixed(2)} Biswansi`,
      ],
      ['Biswa / Biswansi', `${area.biswa.toFixed(3)} Biswa | ${area.biswansi.toFixed(2)} Biswansi`],
    ];
    if (area.kachchaBigha !== undefined) {
      areaRows.push(['Kachcha Bigha', `${area.kachchaBigha.toFixed(4)} Bigha`]);
    }
    areaRows.push([
      'Total Perimeter',
      `${perimeter.meters.toFixed(2)} m | ${perimeter.kadi.toFixed(2)} Kadi | ${perimeter.feet.toFixed(2)} ft`,
    ]);

    for (const [label, val] of areaRows) {
      doc.setTextColor(51, 65, 85);
      doc.text(label, 16, y);
      doc.setTextColor(15, 23, 42);
      doc.text(val, 72, y);
      y += 5.2;
    }

    y += 5;
    doc.setFontSize(12);
    doc.text('Boundary Edge Lengths', 14, y);
    y += 6;

    doc.setFontSize(9);
    edgeLengths.forEach((edge, idx) => {
      if (y > 268) {
        doc.addPage();
        y = 16;
      }
      doc.setTextColor(51, 65, 85);
      doc.text(`Side ${idx + 1}`, 16, y);
      doc.setTextColor(15, 23, 42);
      doc.text(
        `${edge.meters.toFixed(2)} m | ${edge.feet.toFixed(2)} ft | ${edge.kadi.toFixed(2)} Kadi | ${edge.lattha.toFixed(2)} Lattha`,
        40,
        y
      );
      y += 5;
    });
  }

  if (input.widthMeasurement) {
    const w = input.widthMeasurement;
    y += 4;
    doc.setFontSize(12);
    doc.setTextColor(15, 23, 42);
    doc.text('Point-to-Point Width / Span', 14, y);
    y += 6;

    doc.setFontSize(9.5);
    doc.text(
      `${w.meters.toFixed(2)} m | ${w.feet.toFixed(2)} ft | ${w.yards.toFixed(2)} yd | ${w.kadi.toFixed(2)} Kadi | ${w.jarib.toFixed(3)} Jarib | ${w.lattha.toFixed(2)} Lattha`,
      16,
      y
    );
    y += 8;
  }

  if (input.polylineReport) {
    const { segments, total } = input.polylineReport;
    y += 4;
    doc.setFontSize(12);
    doc.setTextColor(15, 23, 42);
    doc.text('Multi-Point Line Measurements', 14, y);
    y += 6;

    doc.setFontSize(9.5);
    doc.text(
      `Total (${segments.length} segments): ${total.meters.toFixed(2)} m | ${total.feet.toFixed(2)} ft | ${total.kadi.toFixed(1)} Kadi | ${total.gattha.toFixed(2)} Gattha`,
      16,
      y
    );
    y += 6;

    doc.setFontSize(9);
    segments.forEach((seg, idx) => {
      if (y > 268) {
        doc.addPage();
        y = 16;
      }
      doc.text(
        `Seg #${idx + 1}: ${seg.meters.toFixed(2)} m | ${seg.feet.toFixed(2)} ft | ${seg.kadi.toFixed(1)} Kadi`,
        16,
        y
      );
      y += 5;
    });
    y += 4;
  }

  if (input.overlayDataUrl && y < 210) {
    try {
      doc.addImage(input.overlayDataUrl, 'PNG', 14, y + 2, 120, 68);
      y += 76;
    } catch {
      // Ignore image embedding failure if canvas is empty
    }
  }

  doc.setFontSize(8);
  doc.setTextColor(100, 116, 139);
  doc.text(
    'Disclaimer: Generated locally by BhuMitra for field estimation only. Refer to official UP Revenue / Khatauni records for legal purposes.',
    14,
    286,
    { maxWidth: 182 }
  );

  const safeKhasra = input.khasraNo
    ? input.khasraNo.replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 48)
    : '';
  const fileSlug = safeKhasra ? `plot-${safeKhasra}` : 'measurement';
  doc.save(`bhumitra-${fileSlug}.pdf`);
}
