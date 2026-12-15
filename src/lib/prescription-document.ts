import { clinicBrand } from '@/constants/clinic-brand';
import { theme } from '@/constants/theme';
import { formatDateDisplay, formatDateTimeDisplay } from '@/lib/dates';
import { formatPatientDisplayId } from '@/lib/tenant-access';

export type PrescriptionDocumentItem = {
  medicine_name: string;
  strength: string;
  dosage_form: string;
  dose_label: string;
  frequency: string;
  duration: string;
  instructions: string;
};

export type PrescriptionDocument = {
  id: string;
  patient_id: string;
  patient_name: string;
  patient_code: string;
  date_of_birth: string | null;
  clinic_id: string;
  clinic_name: string;
  visit_id: string | null;
  prescribed_at: string;
  prescriber_name: string | null;
  diagnosis: string;
  notes: string;
  items: PrescriptionDocumentItem[];
};

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (character) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  })[character] ?? character);
}

export function prescriptionHtml(
  prescription: PrescriptionDocument,
  qrDataUri: string,
  generatedAt: Date,
) {
  const items = prescription.items.map((item, index) => `
    <tr>
      <td class="number">${index + 1}</td>
      <td><strong>${escapeHtml(item.medicine_name)}</strong>${item.strength ? `<div class="detail">${escapeHtml(item.strength)}</div>` : ''}${item.dosage_form ? `<div class="detail">${escapeHtml(item.dosage_form)}</div>` : ''}</td>
      <td>${escapeHtml(item.dose_label)}</td>
      <td>${escapeHtml(item.frequency)}</td>
      <td>${escapeHtml(item.duration)}</td>
      <td>${escapeHtml(item.instructions || '—')}</td>
    </tr>`).join('');
  const patientCode = prescription.patient_code || formatPatientDisplayId(prescription.patient_id);
  const doctorName = prescription.prescriber_name || clinicBrand.doctorName || 'Clinic doctor';
  const credentials = [
    clinicBrand.doctorRole,
    ...clinicBrand.credentials,
    clinicBrand.registration,
  ].filter(Boolean).join(' · ');
  const generated = formatDateTimeDisplay(generatedAt.toISOString());

  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Prescription RX-${escapeHtml(prescription.id)}</title><style>
    @page{size:A4;margin:13mm}*{box-sizing:border-box}body{margin:0 auto;max-width:184mm;color:${theme.color.ink};font:11px/1.5 Arial,Helvetica,sans-serif;-webkit-print-color-adjust:exact;print-color-adjust:exact}
    .sheet{min-height:270mm;background:#fff}.masthead{padding:21px 23px;background:${theme.color.navy};color:white;border-bottom:4px solid ${theme.color.gold};display:flex;justify-content:space-between;align-items:flex-start;gap:16px}
    .brand{font-size:19px;font-weight:800;letter-spacing:.5px}.tagline{margin:4px 0 15px;color:${theme.color.mintDark};font-size:9px;letter-spacing:1px;text-transform:uppercase}
    .doctor{font:18px Georgia,serif}.qualification{margin-top:4px;color:${theme.color.mintDark};font-size:9px;line-height:1.5}
    .qr-card{flex:0 0 102px;padding:8px 7px 6px;border-radius:10px;background:#fff;color:${theme.color.ink};text-align:center}.qr-card img{display:block;width:78px;height:78px;margin:0 auto 5px}.qr-card span{font-size:8px;font-weight:800;letter-spacing:.6px;color:${theme.color.green}}
    main{padding:22px 4px}.title-row{display:flex;justify-content:space-between;align-items:flex-start;gap:15px}.title{font:28px/1.15 Georgia,serif;margin:0;color:${theme.color.ink}}
    .meta{margin-top:6px;color:${theme.color.muted};font-size:9px}.generated{text-align:right}
    .patient{margin:17px 0;padding:13px 15px;border:1px solid ${theme.color.line};border-left:4px solid ${theme.color.green};background:${theme.color.paper};border-radius:8px}
    .label{margin-bottom:4px;color:${theme.color.muted};font-size:8px;font-weight:800;letter-spacing:1.1px;text-transform:uppercase}.patient strong{font:18px Georgia,serif}
    .patient-meta{margin-top:5px;color:${theme.color.inkSoft};font-size:9px;overflow-wrap:anywhere}
    h2{margin:16px 0 7px;color:${theme.color.green};font-size:9px;letter-spacing:1px;text-transform:uppercase}
    .diagnosis,.notes{margin:8px 0;padding:10px 12px;border:1px solid ${theme.color.line};background:${theme.color.paper};border-radius:7px;white-space:pre-wrap;overflow-wrap:anywhere}
    table{width:100%;border-collapse:collapse;font-size:9px}th,td{padding:8px 7px;border:1px solid ${theme.color.line};text-align:left;vertical-align:top;overflow-wrap:anywhere}th{background:${theme.color.mint};color:${theme.color.inkSoft};font-size:8px;letter-spacing:.3px;text-transform:uppercase}
    .number{width:22px;text-align:center}.detail{color:${theme.color.inkSoft};font-size:8px}
    .footer{margin-top:36px;display:flex;justify-content:space-between;align-items:flex-end;gap:20px}.footer-note{max-width:320px;color:${theme.color.muted};font-size:8px}
    .signature{min-width:175px;padding-top:8px;border-top:1px solid ${theme.color.ink};text-align:center;font-size:9px}.signature strong{display:block;margin-bottom:3px;font:italic 13px Georgia,serif}
    @media print{.sheet{min-height:270mm}tr{break-inside:avoid}thead{display:table-header-group}}
  </style></head><body><div class="sheet">
    <header class="masthead"><div><div class="brand">${escapeHtml(clinicBrand.tenantName)}</div><div class="tagline">Confidential clinical prescription</div><div class="doctor">${escapeHtml(doctorName)}</div><div class="qualification">${escapeHtml(credentials)}</div><div class="qualification">${escapeHtml(prescription.clinic_name)} · ${escapeHtml(clinicBrand.phone)}</div></div>
    <div class="qr-card"><img src="${qrDataUri}" alt="Prescription QR code"><span>PRESCRIPTION ID</span></div></header>
    <main><div class="title-row"><div><h1 class="title">Prescription</h1><div class="meta">RX-${escapeHtml(prescription.id)} · ${escapeHtml(formatDateTimeDisplay(prescription.prescribed_at))}${prescription.visit_id ? ` · Visit ${escapeHtml(prescription.visit_id)}` : ''}</div></div><div class="meta generated">PDF prepared<br>${escapeHtml(generated)}</div></div>
    <section class="patient"><div class="label">Prepared for</div><strong>${escapeHtml(prescription.patient_name)}</strong><div class="patient-meta">Patient ID ${escapeHtml(patientCode)}${prescription.date_of_birth ? ` · DOB ${escapeHtml(formatDateDisplay(prescription.date_of_birth))}` : ''}</div></section>
    ${prescription.diagnosis ? `<h2>Assessment / diagnosis</h2><div class="diagnosis">${escapeHtml(prescription.diagnosis)}</div>` : ''}
    <h2>Prescribed medicines</h2><table><thead><tr><th>#</th><th>Medicine</th><th>Dose</th><th>Frequency</th><th>Duration</th><th>Instructions</th></tr></thead><tbody>${items}</tbody></table>
    ${prescription.notes ? `<h2>Additional instructions</h2><div class="notes">${escapeHtml(prescription.notes)}</div>` : ''}
    <div class="footer"><div class="footer-note">Use medicines exactly as directed. Contact the clinic if you have questions or notice an unexpected reaction.</div><div class="signature"><strong>${escapeHtml(doctorName)}</strong>Authorised clinician</div></div>
    </main></div></body></html>`;
}
