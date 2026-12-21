import { jsPDF } from 'jspdf';
import html2canvas from 'html2canvas';
import {
  loadBenzLogoDataUrl,
  drawStandardPdfHeader,
  drawStandardPdfFooter
} from './pdfBranding';

function sanitizePdfText(text) {
  return String(text || '')
    .replace(/₹/g, 'Rs. ')
    .replace(/\u2022/g, '-')
    .replace(/[^\x20-\x7E\n]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function extractVisibleTables(rootEl) {
  if (!rootEl) return [];
  const tables = Array.from(rootEl.querySelectorAll('table'));
  const extracted = [];

  for (const table of tables) {
    const rect = table.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) continue;

    const headRows = Array.from(table.querySelectorAll('thead tr'));
    const bodyRows = Array.from(table.querySelectorAll('tbody tr'));
    const allRows = headRows.length ? bodyRows : Array.from(table.querySelectorAll('tr'));

    let headers = [];
    if (headRows.length > 0) {
      headers = Array.from(headRows[0].querySelectorAll('th, td')).map((cell) =>
        sanitizePdfText(cell.innerText)
      );
    }

    const rows = [];
    for (const tr of allRows) {
      const cells = Array.from(tr.querySelectorAll('td, th')).map((cell) =>
        sanitizePdfText(cell.innerText)
      );
      if (cells.length > 0 && cells.some((c) => c.length > 0)) {
        rows.push(cells);
      }
    }

    if (headers.length === 0 && rows.length > 0) {
      headers = rows.shift();
    }

    // Drop trailing "Actions" / "Action" / "Manage" column if present
    if (headers.length > 1 && /^(actions?|manage)$/i.test(headers[headers.length - 1])) {
      headers = headers.slice(0, -1);
      for (let i = 0; i < rows.length; i += 1) {
        rows[i] = rows[i].slice(0, headers.length);
      }
    }

    if (headers.length > 0 && rows.length > 0) {
      extracted.push({ headers, rows });
    }
  }

  return extracted;
}

function computeColumnWidths(headers, rows, totalWidth) {
  const sampleRows = rows.slice(0, 25);
  const weights = headers.map((h, colIdx) => {
    const headerLen = String(h || '').length;
    const maxCellLen = sampleRows.reduce((max, r) => {
      const len = String(r[colIdx] || '').length;
      return len > max ? len : max;
    }, 0);
    // Cap influence of very long notes so other columns stay readable
    const effective = Math.min(36, Math.max(8, Math.round(headerLen * 0.8 + maxCellLen * 0.55)));
    return effective;
  });

  const weightSum = weights.reduce((a, b) => a + b, 0) || 1;
  return weights.map((w) => (w / weightSum) * totalWidth);
}

function exportTablesToPdf({ title, routePath, tables, logoDataUrl }) {
  const maxCols = Math.max(...tables.map((t) => t.headers.length), 1);
  const orientation = maxCols >= 6 ? 'l' : 'p';
  const format = maxCols >= 10 ? 'a3' : 'a4';
  const pdf = new jsPDF(orientation, 'mm', format);
  const pageWidth = pdf.internal.pageSize.getWidth();
  const pageHeight = pdf.internal.pageSize.getHeight();
  const margin = 12;
  const contentWidth = pageWidth - margin * 2;
  const fontSize = maxCols >= 12 ? 7 : 7.5;
  const lineHeight = 3.4;

  const headerOpts = {
    title: sanitizePdfText(title || 'CRM Report'),
    subtitle: `Route: ${routePath || '/'}`,
    logoDataUrl,
    margin
  };

  let pageNum = 1;
  let y = drawStandardPdfHeader(pdf, headerOpts);

  tables.forEach((table, tableIdx) => {
    if (tableIdx > 0) {
      y += 6;
      if (y > pageHeight - 30) {
        drawStandardPdfFooter(pdf, { pageNum, margin });
        pdf.addPage();
        pageNum += 1;
        y = drawStandardPdfHeader(pdf, headerOpts);
      }
    }

    const colWidths = computeColumnWidths(table.headers, table.rows, contentWidth);
    const colOffsets = [];
    let accX = margin;
    for (const w of colWidths) {
      colOffsets.push(accX);
      accX += w;
    }

    const drawTableHeader = (startY) => {
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(fontSize);
      const wrappedHeaders = table.headers.map((h, idx) =>
        pdf.splitTextToSize(String(h || ''), Math.max(8, colWidths[idx] - 2.5)).slice(0, 2)
      );
      const maxHeadLines = Math.max(...wrappedHeaders.map((lines) => lines.length), 1);
      const headHeight = maxHeadLines * lineHeight + 4;

      pdf.setFillColor(30, 41, 59);
      pdf.rect(margin, startY, contentWidth, headHeight, 'F');
      pdf.setTextColor(255, 255, 255);

      wrappedHeaders.forEach((lines, idx) => {
        lines.forEach((line, lIdx) => {
          pdf.text(line, colOffsets[idx] + 1.5, startY + 4 + lIdx * lineHeight);
        });
      });

      return startY + headHeight;
    };

    y = drawTableHeader(y);

    table.rows.forEach((row, rIdx) => {
      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(fontSize);

      const wrappedCells = table.headers.map((_, cIdx) => {
        const rawVal = String(row[cIdx] || '-');
        return pdf.splitTextToSize(rawVal, Math.max(8, colWidths[cIdx] - 2.5)).slice(0, 4);
      });

      const maxLines = Math.max(...wrappedCells.map((lines) => lines.length), 1);
      const rowHeight = maxLines * lineHeight + 3.5;

      if (y + rowHeight > pageHeight - 16) {
        drawStandardPdfFooter(pdf, { pageNum, margin });
        pdf.addPage();
        pageNum += 1;
        y = drawStandardPdfHeader(pdf, headerOpts);
        y = drawTableHeader(y);
      }

      if (rIdx % 2 === 1) {
        pdf.setFillColor(248, 250, 252);
        pdf.rect(margin, y, contentWidth, rowHeight, 'F');
      }
      pdf.setDrawColor(226, 232, 240);
      pdf.line(margin, y + rowHeight, margin + contentWidth, y + rowHeight);

      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(fontSize);
      pdf.setTextColor(15, 23, 42);

      wrappedCells.forEach((lines, cIdx) => {
        lines.forEach((line, lIdx) => {
          pdf.text(line, colOffsets[cIdx] + 1.5, y + 3.8 + lIdx * lineHeight);
        });
      });

      y += rowHeight;
    });
  });

  drawStandardPdfFooter(pdf, { pageNum, margin });
  const safeName = sanitizePdfText(title || 'CRM_Page')
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 36);
  const dateStr = new Date().toISOString().split('T')[0];
  pdf.save(`BENZ_${safeName || 'CRM'}_${dateStr}.pdf`);
}

async function exportVisualSnapshotToPdf({ title, routePath, mainEl, logoDataUrl }) {
  const target = mainEl?.firstElementChild || mainEl;
  if (!target) return;

  const canvas = await html2canvas(target, {
    scale: 1.5,
    useCORS: true,
    logging: false,
    ignoreElements: (el) => el.tagName === 'HEADER' || el.dataset?.pdfIgnore === 'true'
  });

  const pdf = new jsPDF('p', 'mm', 'a4');
  const pageWidth = pdf.internal.pageSize.getWidth();
  const pageHeight = pdf.internal.pageSize.getHeight();
  const margin = 10;
  const headerBottomY = 31;
  const usableWidth = pageWidth - margin * 2;
  const usableHeight = pageHeight - headerBottomY - 14;

  const imgWidth = usableWidth;
  const imgHeight = (canvas.height * imgWidth) / canvas.width;
  const imgData = canvas.toDataURL('image/jpeg', 0.92);

  const headerOpts = {
    title: sanitizePdfText(title || 'CRM Page'),
    subtitle: `Route: ${routePath || '/'}`,
    logoDataUrl,
    margin
  };

  let heightLeft = imgHeight;
  let position = headerBottomY;
  let pageNum = 1;

  pdf.addImage(imgData, 'JPEG', margin, position, imgWidth, imgHeight);
  drawStandardPdfHeader(pdf, headerOpts);
  drawStandardPdfFooter(pdf, { pageNum, margin });
  heightLeft -= usableHeight;

  while (heightLeft > 5) {
    pdf.addPage();
    pageNum += 1;
    position = headerBottomY - (imgHeight - heightLeft);
    pdf.addImage(imgData, 'JPEG', margin, position, imgWidth, imgHeight);
    drawStandardPdfHeader(pdf, headerOpts);
    drawStandardPdfFooter(pdf, { pageNum, margin });
    heightLeft -= usableHeight;
  }

  const safeName = sanitizePdfText(title || 'CRM_Page')
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 36);
  const dateStr = new Date().toISOString().split('T')[0];
  pdf.save(`BENZ_${safeName || 'CRM'}_${dateStr}.pdf`);
}

/**
 * Exports the active CRM page to a branded A4 PDF with the BENZ logo and standard letterhead.
 */
export async function exportCurrentPageToPdf({ title, routePath } = {}) {
  const mainEl = document.querySelector('main');
  const [tables, logoDataUrl] = await Promise.all([
    Promise.resolve(extractVisibleTables(mainEl)),
    loadBenzLogoDataUrl()
  ]);

  if (tables.length > 0) {
    exportTablesToPdf({ title, routePath, tables, logoDataUrl });
  } else {
    await exportVisualSnapshotToPdf({ title, routePath, mainEl, logoDataUrl });
  }
}
