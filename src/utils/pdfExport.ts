import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import type { OutletConfig, TrackingResult } from '../types/tracking';
import {
  extractPickupDate,
  extractPickupOutlet,
  formatDateOnly,
  formatTimestamp,
  getDaysSinceLastScan,
  isShipmentStuck,
} from './waybill';

export interface FailedPdfOptions {
  items: TrackingResult[];
  outletConfigs: Record<string, OutletConfig>;
  outletHeading: string;
  outletPhone?: string;
  senderName?: string;
  senderPhone?: string;
  stuckDaysThreshold: number;
  printedAt: string;
  fileNameSuffix?: string;
}

function cleanPdfText(value: string): string {
  // jsPDF built-in Helvetica only covers Latin-1 cleanly; replace unsupported arrows/brackets
  return value
    .replace(/→/g, '->')
    .replace(/【/g, '[')
    .replace(/】/g, ']')
    .replace(/≥/g, '>=')
    .replace(/—/g, '-')
    .replace(/–/g, '-')
    .replace(/·/g, '|')
    .replace(/[^\x09\x0A\x0D\x20-\x7E\xA0-\xFF]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function downloadFailedPackagesPdf({
  items,
  outletConfigs,
  outletHeading,
  outletPhone,
  senderName,
  senderPhone,
  stuckDaysThreshold,
  printedAt,
  fileNameSuffix,
}: FailedPdfOptions) {
  if (items.length === 0) return;

  const doc = new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: 'a4',
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const marginX = 12;

  const returnedPending = items.filter(
    (item) => item.state === 'returned' && !item.returnPickedUp
  ).length;
  const returnedPicked = items.filter(
    (item) => item.state === 'returned' && item.returnPickedUp
  ).length;
  const voidOrError = items.filter(
    (item) => item.state === 'void' || item.state === 'error'
  ).length;
  const stuckCount = items.filter((item) =>
    isShipmentStuck(item, stuckDaysThreshold)
  ).length;

  // Header left
  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.text('PENGIRIMAN ZAMZAM CARGO - DAFTAR PAKET GAGAL', marginX, 14);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(71, 85, 105);
  doc.text(
    'Lampiran pengecekan status pengiriman & konfirmasi paket retur untuk petugas gerai J&T Cargo',
    marginX,
    19
  );

  // Header right
  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.text(cleanPdfText(`Tanggal Cetak: ${printedAt}`), pageWidth - marginX, 13, {
    align: 'right',
  });
  doc.setFont('helvetica', 'normal');
  const outletLine = outletPhone
    ? `Gerai: ${outletHeading} (${outletPhone})`
    : `Gerai: ${outletHeading}`;
  doc.text(cleanPdfText(outletLine), pageWidth - marginX, 17.5, { align: 'right' });

  const senderInfo = [senderName?.trim(), senderPhone?.trim()].filter(Boolean).join(' - ');
  if (senderInfo) {
    doc.text(cleanPdfText(`Pengirim: ${senderInfo}`), pageWidth - marginX, 22, {
      align: 'right',
    });
  }

  // Divider line
  doc.setDrawColor(15, 23, 42);
  doc.setLineWidth(0.5);
  doc.line(marginX, 24.5, pageWidth - marginX, 24.5);

  // Summary strip
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(148, 163, 184);
  doc.setLineWidth(0.25);
  doc.rect(marginX, 27, pageWidth - marginX * 2, 8.5, 'FD');

  doc.setFontSize(8);
  doc.setTextColor(15, 23, 42);
  const stripY = 32.5;
  const colW = (pageWidth - marginX * 2) / 5;
  const metrics = [
    `Total Daftar: ${items.length}`,
    `Retur Blm Diambil: ${returnedPending}`,
    `Retur Sdh Diambil: ${returnedPicked}`,
    `Batal / Gagal Cek: ${voidOrError}`,
    `Stuck >=${stuckDaysThreshold}h: ${stuckCount}`,
  ];
  metrics.forEach((label, i) => {
    doc.setFont('helvetica', i === 0 || i === 1 ? 'bold' : 'normal');
    doc.text(label, marginX + i * colW + 3, stripY);
  });

  // Table rows
  const tableRows = items.map((item, idx) => {
    const code = extractPickupOutlet(item);
    const cfg = code ? outletConfigs[code] : undefined;
    const pDate = extractPickupDate(item);
    const days = getDaysSinceLastScan(item);
    const isStuck = isShipmentStuck(item, stuckDaysThreshold);

    const resiParts = [item.waybillNo];
    if (item.info?.packageNumber) {
      const weightText = item.info.packageTotalWeight
        ? ` | ${item.info.packageTotalWeight} kg`
        : '';
      resiParts.push(`${item.info.packageNumber} koli${weightText}`);
    }

    const geraiParts = [code || '-'];
    if (cfg?.alias) geraiParts.push(cfg.alias);

    const routeText =
      item.originCity || item.destinationCity
        ? `${item.originCity || '-'} -> ${item.destinationCity || '-'}`
        : '-';

    let statusHead = item.stateLabel;
    if (item.state === 'returned') {
      statusHead += item.returnPickedUp
        ? ` (Retur sudah diambil${item.returnPickedUpAt ? ` ${formatTimestamp(item.returnPickedUpAt)}` : ''})`
        : ' (Retur BELUM diambil)';
    } else if (isStuck && days !== null) {
      statusHead += ` (Stuck ${days} hari)`;
    }

    const detailBody = [
      item.latestTime ? formatTimestamp(item.latestTime) : '',
      item.latestDescription || item.errorMessage || item.latestStatus || '',
    ]
      .filter(Boolean)
      .join(' - ');

    return [
      String(idx + 1),
      cleanPdfText(resiParts.join('\n')),
      cleanPdfText(geraiParts.join('\n')),
      cleanPdfText(formatDateOnly(pDate)),
      cleanPdfText(routeText),
      cleanPdfText(detailBody ? `${statusHead}\n${detailBody}` : statusHead),
      cleanPdfText(item.note || '-'),
      '', // Blank column for handwritten J&T Cargo verification
    ];
  });

  autoTable(doc, {
    startY: 39,
    head: [
      [
        'No',
        'No. Resi',
        'Gerai Drop',
        'Tgl Drop',
        'Rute',
        'Status & Keterangan Terakhir',
        'Catatan Pengirim',
        'Hasil Cek / Paraf J&T',
      ],
    ],
    body: tableRows,
    theme: 'grid',
    margin: { left: marginX, right: marginX, top: 14, bottom: 14 },
    styles: {
      font: 'helvetica',
      fontSize: 7.5,
      textColor: [15, 23, 42],
      lineColor: [148, 163, 184],
      lineWidth: 0.2,
      cellPadding: 2.3,
      valign: 'top',
      overflow: 'linebreak',
    },
    headStyles: {
      fillColor: [241, 245, 249],
      textColor: [15, 23, 42],
      fontStyle: 'bold',
      fontSize: 7.5,
      lineColor: [100, 116, 139],
      lineWidth: 0.25,
    },
    columnStyles: {
      0: { cellWidth: 9, halign: 'center' },
      1: { cellWidth: 34, fontStyle: 'bold' },
      2: { cellWidth: 26 },
      3: { cellWidth: 20 },
      4: { cellWidth: 32 },
      5: { cellWidth: 'auto' },
      6: { cellWidth: 30 },
      7: { cellWidth: 38, minCellHeight: 13 },
    },
    didDrawPage: (data) => {
      const pageCount = doc.getNumberOfPages();
      doc.setFontSize(7.5);
      doc.setTextColor(100, 116, 139);
      doc.text(
        `Halaman ${data.pageNumber} dari ${pageCount}`,
        pageWidth - marginX,
        pageHeight - 6,
        { align: 'right' }
      );
      doc.text(
        'Pengiriman Zamzam Cargo - Daftar Paket Gagal',
        marginX,
        pageHeight - 6
      );
    },
  });

  // Signature block positioned cleanly below the table (or on a new page if tight)
  const finalY =
    (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY ?? 60;
  let sigStartY = finalY + 10;
  if (sigStartY + 34 > pageHeight - 10) {
    doc.addPage();
    sigStartY = 24;
  }

  doc.setFontSize(8.5);
  doc.setTextColor(15, 23, 42);
  const leftCenter = marginX + 55;
  const rightCenter = pageWidth - marginX - 55;

  doc.setFont('helvetica', 'normal');
  doc.text('Diserahkan oleh (Pengirim)', leftCenter, sigStartY, { align: 'center' });
  doc.text('Diterima / Dicek oleh (Petugas J&T Cargo)', rightCenter, sigStartY, {
    align: 'center',
  });

  doc.setDrawColor(71, 85, 105);
  doc.setLineWidth(0.3);
  doc.line(leftCenter - 32, sigStartY + 20, leftCenter + 32, sigStartY + 20);
  doc.line(rightCenter - 32, sigStartY + 20, rightCenter + 32, sigStartY + 20);

  doc.setFontSize(7.5);
  doc.setTextColor(71, 85, 105);
  doc.text(
    cleanPdfText(senderName?.trim() ? `Nama: ${senderName.trim()}` : 'Nama & Tanda Tangan'),
    leftCenter,
    sigStartY + 24.5,
    { align: 'center' }
  );
  doc.text('Nama, Gerai & Tanggal', rightCenter, sigStartY + 24.5, { align: 'center' });

  const ts = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
  const safeSuffix = (fileNameSuffix || 'semua-gerai')
    .toLowerCase()
    .replace(/[^a-z0-9\-]+/g, '-')
    .replace(/^-+|-+$/g, '');
  doc.save(`paket-gagal-zamzam-cargo-${safeSuffix || 'all'}-${ts}.pdf`);
}
