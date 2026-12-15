import PDFDocument from 'pdfkit';
import { config } from '../config/env.js';

function formatMoney(amount) {
  return Number(amount || 0).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

/**
 * Generates an A4 PDF Buffer for a monthly salary slip.
 */
export function generateSalarySlipPdf({ slip, worker }) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 50 });
    const chunks = [];

    doc.on('data', (chunk) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    // Header
    doc
      .fillColor('#0f172a')
      .fontSize(20)
      .font('Helvetica-Bold')
      .text(config.companyName, { align: 'left' });

    doc
      .fontSize(11)
      .font('Helvetica')
      .fillColor('#475569')
      .text('Monthly Salary Slip', { align: 'left' });

    doc.moveUp(2);
    doc
      .fontSize(10)
      .fillColor('#0f172a')
      .font('Helvetica-Bold')
      .text(`Slip No: ${slip.slip_number}`, { align: 'right' });
    doc
      .font('Helvetica')
      .fillColor('#475569')
      .text(`Month: ${slip.month}`, { align: 'right' });

    doc.moveDown(1.5);
    doc.strokeColor('#cbd5e1').lineWidth(1).moveTo(50, doc.y).lineTo(545, doc.y).stroke();
    doc.moveDown(1);

    // Worker Information Box
    const infoTop = doc.y;
    doc.rect(50, infoTop, 495, 76).fillAndStroke('#f8fafc', '#e2e8f0');

    doc.fillColor('#0f172a').font('Helvetica-Bold').fontSize(10);
    doc.text('Employee Name:', 65, infoTop + 14);
    doc.text('Worker ID:', 65, infoTop + 34);
    doc.text('Published At:', 65, infoTop + 54);

    doc.font('Helvetica').fillColor('#1e293b');
    doc.text(worker.name, 165, infoTop + 14);
    doc.text(worker.worker_code, 165, infoTop + 34);
    doc.text(slip.published_at ? String(slip.published_at) : 'Published', 165, infoTop + 54);

    doc.font('Helvetica-Bold').fillColor('#0f172a');
    doc.text('Present Days:', 330, infoTop + 14);
    doc.text('Absent Days:', 330, infoTop + 34);
    doc.text('Total Hours:', 330, infoTop + 54);

    doc.font('Helvetica').fillColor('#1e293b');
    doc.text(String(slip.present_days), 430, infoTop + 14);
    doc.text(String(slip.absent_days), 430, infoTop + 34);
    doc.text(`${Number(slip.total_hours).toFixed(2)} hrs`, 430, infoTop + 54);

    doc.y = infoTop + 96;

    // Salary Breakdown Table
    const tableTop = doc.y;
    doc.rect(50, tableTop, 495, 28).fill('#0f172a');
    doc.fillColor('#ffffff').font('Helvetica-Bold').fontSize(10);
    doc.text('Description', 65, tableTop + 9);
    doc.text('Amount', 440, tableTop + 9, { width: 90, align: 'right' });

    const rows = [
      { label: 'Base Monthly Salary', value: formatMoney(slip.base_salary), isNegative: false },
      { label: 'Bonus / Allowance', value: formatMoney(slip.bonus), isNegative: false },
      { label: 'Deductions', value: `- ${formatMoney(slip.deductions)}`, isNegative: true },
    ];

    let rowY = tableTop + 28;
    rows.forEach((row, index) => {
      doc.rect(50, rowY, 495, 28).fillAndStroke(index % 2 === 0 ? '#ffffff' : '#f8fafc', '#e2e8f0');
      doc.fillColor('#1e293b').font('Helvetica').fontSize(10);
      doc.text(row.label, 65, rowY + 9);
      doc.fillColor(row.isNegative ? '#b91c1c' : '#0f172a');
      doc.text(row.value, 440, rowY + 9, { width: 90, align: 'right' });
      rowY += 28;
    });

    // Net Salary Row
    doc.rect(50, rowY, 495, 34).fillAndStroke('#ecfdf5', '#10b981');
    doc.fillColor('#065f46').font('Helvetica-Bold').fontSize(12);
    doc.text('Net Payable Salary', 65, rowY + 10);
    doc.text(formatMoney(slip.net_salary), 420, rowY + 10, { width: 110, align: 'right' });

    doc.y = rowY + 54;

    if (slip.notes) {
      doc.fillColor('#475569').font('Helvetica-Bold').fontSize(10).text('Notes:');
      doc.font('Helvetica').text(slip.notes);
      doc.moveDown(1);
    }

    doc.moveDown(2);
    doc
      .fontSize(9)
      .fillColor('#64748b')
      .text('This is a system-generated salary slip.', { align: 'center' });

    doc.end();
  });
}
