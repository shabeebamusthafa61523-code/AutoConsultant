import { jsPDF } from 'jspdf';
import {
  loadBenzLogoDataUrl,
  drawStandardPdfHeader,
  drawStandardPdfFooter
} from './pdfBranding';

/**
 * Generates and downloads a branded A4 PDF schedule sheet for a driving class session.
 */
export async function downloadSchedulePdf({
  batchName = 'Individual Session',
  sessionLabel = '',
  date = '',
  timeSlot = '',
  classType = 'Road & H',
  instructor = 'Unassigned',
  vehicle = 'N/A',
  remarks = '',
  students = [],
  repeatDates = null
}) {
  try {
    const logoDataUrl = await loadBenzLogoDataUrl();
    const pdf = new jsPDF('p', 'mm', 'a4');
    const pageWidth = pdf.internal.pageSize.getWidth();
    const pageHeight = pdf.internal.pageSize.getHeight();
    const margin = 12;
    const contentWidth = pageWidth - margin * 2;

    const formatDisplayDate = (val) => {
      if (!val) return 'N/A';
      const parsed = new Date(val);
      if (Number.isNaN(parsed.getTime())) return String(val);
      return parsed.toLocaleDateString('en-IN', {
        day: '2-digit',
        month: 'short',
        year: 'numeric'
      });
    };

    const headerOpts = {
      title: 'Driving Class Session Schedule & Attendance Sheet',
      subtitle: `Date: ${formatDisplayDate(date)}`,
      logoDataUrl,
      margin
    };

    let pageNum = 1;
    let y = drawStandardPdfHeader(pdf, headerOpts);

    // Session Details Box
    const detailsRows = [
      ['Batch', sessionLabel ? `${batchName} (${sessionLabel})` : batchName, 'Date', formatDisplayDate(date)],
      ['Time Slot', timeSlot || 'N/A', 'Class Type', classType || 'Road & H'],
      ['Instructor', instructor || 'Unassigned', 'Vehicle', vehicle || 'N/A']
    ];

    const hasRemarks = Boolean(remarks && String(remarks).trim());
    const hasRepeat = Array.isArray(repeatDates) && repeatDates.length > 1;
    const extraLines = (hasRemarks ? 1 : 0) + (hasRepeat ? 1 : 0);
    const boxHeight = 10 + detailsRows.length * 8 + extraLines * 8;

    pdf.setFillColor(248, 250, 252);
    pdf.setDrawColor(203, 213, 225);
    pdf.roundedRect(margin, y, contentWidth, boxHeight, 2, 2, 'FD');

    let boxY = y + 7;
    const col1LabelX = margin + 4;
    const col1ValX = margin + 28;
    const col2LabelX = margin + contentWidth / 2 + 4;
    const col2ValX = margin + contentWidth / 2 + 28;

    detailsRows.forEach(([l1, v1, l2, v2]) => {
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(8.5);
      pdf.setTextColor(71, 85, 105);
      pdf.text(`${l1}:`, col1LabelX, boxY);
      pdf.text(`${l2}:`, col2LabelX, boxY);

      pdf.setFont('helvetica', 'normal');
      pdf.setTextColor(15, 23, 42);
      pdf.text(String(v1 || 'N/A').slice(0, 36), col1ValX, boxY);
      pdf.text(String(v2 || 'N/A').slice(0, 36), col2ValX, boxY);
      boxY += 8;
    });

    if (hasRepeat) {
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(8.5);
      pdf.setTextColor(71, 85, 105);
      pdf.text('Repeat:', col1LabelX, boxY);
      pdf.setFont('helvetica', 'normal');
      pdf.setTextColor(15, 23, 42);
      pdf.text(
        `${repeatDates.length} weekly sessions (${repeatDates.map(formatDisplayDate).join(', ')})`.slice(0, 95),
        col1ValX,
        boxY
      );
      boxY += 8;
    }

    if (hasRemarks) {
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(8.5);
      pdf.setTextColor(71, 85, 105);
      pdf.text('Remarks:', col1LabelX, boxY);
      pdf.setFont('helvetica', 'normal');
      pdf.setTextColor(15, 23, 42);
      pdf.text(String(remarks).trim().slice(0, 95), col1ValX, boxY);
    }

    y += boxHeight + 8;

    // Selected Students Heading
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(10.5);
    pdf.setTextColor(15, 23, 42);
    pdf.text(`Assigned Students (${students.length})`, margin, y);
    y += 4;

    const drawTableHeader = (startY) => {
      pdf.setFillColor(30, 41, 59);
      pdf.rect(margin, startY, contentWidth, 8, 'F');
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(8.5);
      pdf.setTextColor(255, 255, 255);
      pdf.text('#', margin + 3, startY + 5.5);
      pdf.text('Student ID', margin + 12, startY + 5.5);
      pdf.text('Student Name', margin + 45, startY + 5.5);
      pdf.text('Phone', margin + 112, startY + 5.5);
      pdf.text('Sign / Status', margin + 150, startY + 5.5);
      return startY + 8;
    };

    y = drawTableHeader(y);

    if (students.length === 0) {
      pdf.setFillColor(255, 255, 255);
      pdf.setDrawColor(226, 232, 240);
      pdf.rect(margin, y, contentWidth, 10, 'FD');
      pdf.setFont('helvetica', 'italic');
      pdf.setFontSize(8.5);
      pdf.setTextColor(100, 116, 139);
      pdf.text('No students selected for this session.', margin + 4, y + 6.5);
    } else {
      students.forEach((stu, idx) => {
        if (y > pageHeight - 24) {
          drawStandardPdfFooter(pdf, { pageNum, margin });
          pdf.addPage();
          pageNum += 1;
          y = drawStandardPdfHeader(pdf, headerOpts);
          y = drawTableHeader(y);
        }

        const rowHeight = 8;
        if (idx % 2 === 1) {
          pdf.setFillColor(248, 250, 252);
          pdf.rect(margin, y, contentWidth, rowHeight, 'F');
        }
        pdf.setDrawColor(226, 232, 240);
        pdf.line(margin, y + rowHeight, margin + contentWidth, y + rowHeight);

        const sId = stu.studentId || stu.id || '-';
        const sName = stu.fullName || stu.name || 'Student';
        const sPhone = stu.primaryMobile || stu.phone || '-';

        pdf.setFont('helvetica', 'normal');
        pdf.setFontSize(8.5);
        pdf.setTextColor(15, 23, 42);
        pdf.text(String(idx + 1), margin + 3, y + 5.5);
        pdf.text(String(sId).slice(0, 16), margin + 12, y + 5.5);
        pdf.text(String(sName).slice(0, 32), margin + 45, y + 5.5);
        pdf.text(String(sPhone).slice(0, 16), margin + 112, y + 5.5);
        pdf.setDrawColor(203, 213, 225);
        pdf.line(margin + 150, y + 6, margin + contentWidth - 4, y + 6);

        y += rowHeight;
      });
    }

    drawStandardPdfFooter(pdf, { pageNum, margin });

    const safeBatch = String(batchName || 'Class')
      .replace(/[^a-zA-Z0-9_-]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 28);
    const safeDate = String(date || new Date().toISOString().split('T')[0]).replace(/[^0-9-]+/g, '');
    pdf.save(`BENZ_Schedule_${safeBatch || 'Session'}_${safeDate}.pdf`);
  } catch (err) {
    console.error('Failed to generate schedule PDF:', err);
  }
}
