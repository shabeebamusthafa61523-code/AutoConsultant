import React, { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import html2canvas from 'html2canvas';
import { jsPDF } from 'jspdf';
import Modal from './Modal';
import { Printer, ExternalLink, Download, MessageCircle } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

const numberToWordsINR = (num) => {
  const n = Math.floor(Number(num) || 0);
  if (n === 0) return 'Rupees Zero Only';
  const ones = [
    '', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine',
    'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen',
    'Seventeen', 'Eighteen', 'Nineteen'
  ];
  const tens = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seven' + 'ty', 'Eighty', 'Ninety'];
  const twoDigits = (x) => (x < 20 ? ones[x] : `${tens[Math.floor(x / 10)]}${x % 10 ? ' ' + ones[x % 10] : ''}`);
  const threeDigits = (x) =>
    x >= 100 ? `${ones[Math.floor(x / 100)]} Hundred${x % 100 ? ' ' + twoDigits(x % 100) : ''}` : twoDigits(x);

  const crore = Math.floor(n / 10000000);
  const lakh = Math.floor((n % 10000000) / 100000);
  const thousand = Math.floor((n % 100000) / 1000);
  const rest = n % 1000;

  const parts = [];
  if (crore) parts.push(`${twoDigits(crore)} Crore`);
  if (lakh) parts.push(`${twoDigits(lakh)} Lakh`);
  if (thousand) parts.push(`${twoDigits(thousand)} Thousand`);
  if (rest) parts.push(threeDigits(rest));

  return `Rupees ${parts.join(' ').trim()} Only`;
};

const ReceiptModal = ({ isOpen, onClose, payment, student }) => {
  const receiptPrintRef = useRef(null);
  const [downloading, setDownloading] = useState(false);
  const { user } = useAuth();
  const isStudent = user?.role === 'Student';

  if (!payment) return null;

  const stu = payment.student && typeof payment.student === 'object' ? payment.student : student || {};
  const paidAmount = Number(payment.amount) || 0;
  const receiptNumber =
    payment.receiptNo || payment.paymentId || `REC-${String(payment._id || '0000').slice(-4).toUpperCase()}`;
  const formattedDate = payment.paymentDate
    ? new Date(payment.paymentDate).toLocaleDateString('en-IN', {
        day: '2-digit',
        month: 'short',
        year: 'numeric'
      })
    : '—';

  const handlePrintReceipt = () => {
    window.print();
  };

  const handleDownloadPDF = async () => {
    if (!receiptPrintRef.current || downloading) return;
    try {
      setDownloading(true);
      const canvas = await html2canvas(receiptPrintRef.current, {
        scale: 2,
        useCORS: true,
        backgroundColor: '#ffffff'
      });
      const imgData = canvas.toDataURL('image/png');
      const pdf = new jsPDF('p', 'mm', 'a4');
      const pageWidth = pdf.internal.pageSize.getWidth();
      const margin = 12;
      const imgWidth = pageWidth - margin * 2;
      const imgHeight = (canvas.height * imgWidth) / canvas.width;
      pdf.addImage(imgData, 'PNG', margin, 14, imgWidth, imgHeight);
      const safeName = (stu.fullName || 'Student').replace(/[^a-z0-9]/gi, '_');
      pdf.save(`${receiptNumber}_${safeName}.pdf`);
    } catch (err) {
      console.error('Failed to generate PDF receipt:', err);
      alert('Failed to download PDF. Please try Print Receipt.');
    } finally {
      setDownloading(false);
    }
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Official Fee Payment Receipt" maxWidth="max-w-2xl">
      <div className="space-y-4">
        {/* Standard Printable Official Receipt */}
        <div
          ref={receiptPrintRef}
          className="bg-white text-slate-900 p-6 rounded-lg border-2 border-slate-800 space-y-5 font-sans print:p-4 print:shadow-none"
        >
          {/* Letterhead */}
          <div className="border-b-2 border-slate-800 pb-4 flex items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <img
                src="/logo.png"
                alt="BENZ Driving School Logo"
                className="h-14 w-auto object-contain max-w-[120px]"
              />
              <div>
                <h2 className="text-base font-black tracking-tight text-slate-900 uppercase">
                  RAZAIN-BENZ AUTO CONSULTANT
                </h2>
                <p className="text-[11px] text-slate-600 font-semibold">
                  Government Approved Motor Driving School &amp; RTO Consultancy
                </p>
                <p className="text-[10px] text-slate-500">
                  West Kodur, Malappuram, Kerala &bull; Ph: +91 62828 92320 / 62384 54540
                </p>
              </div>
            </div>

            <div className="text-right shrink-0 border border-slate-300 rounded px-3 py-1.5 bg-slate-50">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 block">
                Official Receipt
              </span>
              <span className="font-mono text-sm font-black text-red-600 block">
                {receiptNumber}
              </span>
              <span className="text-[11px] font-mono text-slate-700 block">
                Date: {formattedDate}
              </span>
            </div>
          </div>

          {/* Received From / Transaction Info */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs bg-slate-50/70 p-3.5 rounded border border-slate-200">
            <div className="space-y-1">
              <span className="text-[10px] text-slate-500 font-bold uppercase tracking-wider block">
                Received With Thanks From
              </span>
              <p className="font-bold text-sm text-slate-900">{stu.fullName || 'Candidate'}</p>
              <p className="text-slate-600">
                Student ID: <strong className="font-mono">{stu.studentId || '—'}</strong>
                {payment.applicationId ? ` • App: ${payment.applicationId}` : ''}
              </p>
              <p className="text-slate-600">Mobile: {stu.primaryMobile || '—'}</p>
              <p className="text-slate-600">
                Course: {stu.licenceServiceType || stu.coursePackage || stu.vehicleType || 'Driving Training'}
              </p>
            </div>

            <div className="space-y-1 sm:text-right">
              <span className="text-[10px] text-slate-500 font-bold uppercase tracking-wider block">
                Payment Details
              </span>
              <p className="text-slate-700">
                Mode: <strong className="font-bold">{payment.paymentMethod || 'Cash'}</strong>
              </p>
              <p className="text-slate-700">
                Category: <strong>{payment.paymentType || 'Fee Payment'}</strong>
              </p>
              {payment.reference && (
                <p className="font-mono text-[11px] text-slate-600">Ref: {payment.reference}</p>
              )}
              <p className="text-slate-700">
                Received By: <strong>{payment.receivedBy || 'Office Desk'}</strong>
              </p>
            </div>
          </div>

          {/* Standard Particulars Table */}
          <div className="border border-slate-300 rounded overflow-hidden text-xs">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-800 text-white font-bold uppercase text-[10px]">
                  <th className="p-2.5 w-14">Sl.</th>
                  <th className="p-2.5">Particulars</th>
                  <th className="p-2.5">Mode</th>
                  <th className="p-2.5 text-right">Amount (₹)</th>
                </tr>
              </thead>
              <tbody>
                <tr className="border-b border-slate-200">
                  <td className="p-3 font-mono text-slate-600">01</td>
                  <td className="p-3">
                    <p className="font-bold text-slate-900">{payment.paymentType || 'Fee Payment'}</p>
                    <p className="text-[11px] text-slate-500">
                      {stu.licenceServiceType || stu.coursePackage || stu.vehicleType || 'Driving School Training & Consultancy'}
                    </p>
                  </td>
                  <td className="p-3 font-semibold text-slate-700">{payment.paymentMethod || 'Cash'}</td>
                  <td className="p-3 text-right font-mono font-bold text-slate-900">
                    ₹ {paidAmount.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </td>
                </tr>
                <tr className="bg-emerald-50/70">
                  <td colSpan={3} className="p-3 font-extrabold text-slate-900 uppercase text-[11px]">
                    Total Amount Paid
                  </td>
                  <td className="p-3 text-right font-mono text-base font-black text-emerald-700">
                    ₹ {paidAmount.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>

          {/* Amount in Words */}
          <div className="text-xs bg-slate-50 px-3.5 py-2.5 rounded border border-slate-200 flex flex-wrap justify-between gap-2">
            <div>
              <span className="font-bold text-slate-700">Amount in Words: </span>
              <span className="font-semibold text-slate-900 italic">{numberToWordsINR(paidAmount)}</span>
            </div>
            <span className="px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 font-bold text-[10px] uppercase">
              Paid
            </span>
          </div>

          {payment.notes && (
            <div className="p-2.5 bg-slate-50 border border-slate-200 rounded text-xs text-slate-600">
              <span className="font-bold text-slate-800">Remarks: </span>
              {payment.notes}
            </div>
          )}

          {/* Footer Auth Sign */}
          <div className="pt-6 flex justify-between items-end text-[10px] text-slate-500 border-t border-dashed border-slate-300">
            <div>
              <p>Subject to realization of cheque / UPI transfer.</p>
              <p>This is a computer-generated official receipt.</p>
            </div>
            <div className="text-center border-t border-slate-700 pt-1 w-40">
              <p className="font-bold text-slate-800 text-xs">Authorized Signatory</p>
              <p className="text-[10px] text-slate-500">RAZAIN-BENZ Auto Consultant</p>
            </div>
          </div>
        </div>

        {/* Action Buttons */}
        <div className="flex justify-between items-center pt-2">
          {stu._id && !isStudent ? (
            <Link
              to={`/students/${stu._id}`}
              className="text-xs font-bold text-slate-600 hover:text-red-600 dark:text-slate-400 dark:hover:text-red-400 flex items-center gap-1"
            >
              <ExternalLink size={14} />
              <span>View Candidate Full Profile</span>
            </Link>
          ) : (
            <div />
          )}

          <div className="flex flex-wrap gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 text-xs font-bold rounded-md hover:bg-slate-50 dark:hover:bg-slate-700 transition"
            >
              Close
            </button>
            {stu.primaryMobile && (
              <a
                href={`https://wa.me/${(stu.primaryMobile || '').replace(/\D/g, '').length === 10 ? '91' + (stu.primaryMobile || '').replace(/\D/g, '') : (stu.primaryMobile || '').replace(/\D/g, '')}?text=${encodeURIComponent(
                  `Dear ${stu.fullName || 'Candidate'}, your payment of ₹${paidAmount} has been successfully recorded at BENZ Auto Consultant (Receipt No: ${receiptNumber}, Mode: ${payment.paymentMethod || 'Cash'}). Thank you!`
                )}`}
                target="_blank"
                rel="noreferrer"
                className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold rounded-md transition flex items-center gap-1.5 shadow-sm"
                title="Send Official Receipt via WhatsApp"
              >
                <MessageCircle size={15} />
                <span>WhatsApp Receipt</span>
              </a>
            )}
            <button
              type="button"
              onClick={handlePrintReceipt}
              className="px-4 py-2 bg-slate-800 hover:bg-slate-900 text-white text-xs font-bold rounded-md transition flex items-center gap-1.5 shadow-sm"
              title="Print or Save Receipt as PDF"
            >
              <Printer size={15} />
              <span>Print Receipt</span>
            </button>
            <button
              type="button"
              disabled={downloading}
              onClick={handleDownloadPDF}
              className="px-4 py-2 bg-red-600 hover:bg-red-700 disabled:opacity-60 text-white text-xs font-bold rounded-md transition flex items-center gap-1.5 shadow-sm"
              title="Download Receipt as PDF"
            >
              <Download size={15} />
              <span>{downloading ? 'Saving PDF...' : 'Download PDF'}</span>
            </button>
          </div>
        </div>
      </div>
    </Modal>
  );
};

export default ReceiptModal;
