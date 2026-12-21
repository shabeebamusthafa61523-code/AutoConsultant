let cachedLogoDataUrl = null;
let logoLoadAttempted = false;

/**
 * Loads /logo.png as a PNG data URL once and caches it for all jsPDF exports.
 */
export async function loadBenzLogoDataUrl() {
  if (cachedLogoDataUrl) return cachedLogoDataUrl;
  if (logoLoadAttempted) return null;
  logoLoadAttempted = true;

  try {
    const res = await fetch('/logo.png');
    if (!res.ok) return null;
    const blob = await res.blob();
    const dataUrl = await new Promise((resolve) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(typeof reader.result === 'string' ? reader.result : null);
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(blob);
    });
    cachedLogoDataUrl = dataUrl;
    return dataUrl;
  } catch {
    return null;
  }
}

/**
 * Draws the standard BENZ Driving School letterhead on the current PDF page.
 * Returns the Y coordinate where page content should begin.
 */
export function drawStandardPdfHeader(
  pdf,
  { title = 'CRM Document', subtitle = '', logoDataUrl = null, margin = 12 } = {}
) {
  const pageWidth = pdf.internal.pageSize.getWidth();

  // Top BENZ red accent bar
  pdf.setFillColor(220, 38, 38);
  pdf.rect(0, 0, pageWidth, 2.5, 'F');

  // Dark slate letterhead background
  pdf.setFillColor(15, 23, 42);
  pdf.rect(0, 2.5, pageWidth, 24.5, 'F');

  let textStartX = margin;
  if (logoDataUrl) {
    pdf.setFillColor(255, 255, 255);
    pdf.roundedRect(margin, 5.5, 18, 18, 2, 2, 'F');
    try {
      pdf.addImage(logoDataUrl, 'PNG', margin + 1, 6.5, 16, 16);
      textStartX = margin + 22;
    } catch {
      textStartX = margin;
    }
  }

  // Brand name
  pdf.setTextColor(255, 255, 255);
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(12);
  pdf.text('BENZ AUTO CONSULTANT & DRIVING SCHOOL', textStartX, 11.5);

  // Sub-brand & document title
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(8.5);
  pdf.setTextColor(203, 213, 225);
  pdf.text('West Kodur, Malappuram  |  Government Approved', textStartX, 17);

  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(9);
  pdf.setTextColor(248, 250, 252);
  pdf.text(String(title || 'CRM Document').slice(0, 60), textStartX, 23);

  // Right-side metadata
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(7.5);
  pdf.setTextColor(148, 163, 184);
  if (subtitle) {
    pdf.text(String(subtitle).slice(0, 42), pageWidth - margin, 17, { align: 'right' });
  }
  pdf.text(`Generated: ${new Date().toLocaleString('en-IN')}`, pageWidth - margin, 23, {
    align: 'right'
  });

  return 33;
}

/**
 * Draws the standard BENZ Driving School footer on the current PDF page.
 */
export function drawStandardPdfFooter(
  pdf,
  { pageNum = 1, footerLeft = 'BENZ Auto Consultant & Driving School CRM - West Kodur', margin = 12 } = {}
) {
  const pageWidth = pdf.internal.pageSize.getWidth();
  const pageHeight = pdf.internal.pageSize.getHeight();

  pdf.setDrawColor(226, 232, 240);
  pdf.line(margin, pageHeight - 11.5, pageWidth - margin, pageHeight - 11.5);

  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(7.5);
  pdf.setTextColor(100, 116, 139);
  pdf.text(String(footerLeft), margin, pageHeight - 6.5);
  pdf.text(`Page ${pageNum}`, pageWidth - margin, pageHeight - 6.5, { align: 'right' });
}
