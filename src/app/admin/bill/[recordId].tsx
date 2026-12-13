import { router, useLocalSearchParams } from 'expo-router';
import QRCode from 'react-native-qrcode-svg';
import { ArrowLeft, CheckCircle2, Pencil, Printer, Save, X } from 'lucide-react-native';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import type Svg from 'react-native-svg';
import { StaffArea } from '@/components/StaffArea';
import { AppButton, Card, Field, Notice } from '@/components/ui';
import { DateTimeField } from '@/components/DateTimeField';
import { clinicBrand } from '@/constants/clinic-brand';
import { theme } from '@/constants/theme';
import { amountInIndianWords } from '@/lib/currency';
import { formatDateDisplay, formatDateTimeDisplay, goaDateInput, goaDateTimeStorage } from '@/lib/dates';
import { apiGet, apiPatch } from '@/lib/api';
import type { ClinicDashboard } from '@/lib/tenant-access';
import { printHtmlDocument } from '@/lib/print-document';

type Invoice = {
  id: string;
  invoice_number: string;
  amount: number;
  gross_amount: number;
  discount_amount: number;
  amount_paid: number;
  balance_amount: number;
  description: string;
  payment_status: 'pending' | 'paid';
  created_at: string;
  visited_at: string | null;
  paid_at: string | null;
  payment_mode: 'cash' | 'online' | null;
  patients: { full_name: string; patient_code: string; phone: string } | null;
  clinics: { name: string; address: string; phone: string } | null;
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

function invoiceHtml(invoice: Invoice, qrDataUri: string, generatedAt: Date) {
  const patient = escapeHtml(invoice.patients?.full_name ?? 'Patient');
  const clinic = escapeHtml(invoice.clinics?.name ?? 'Clinic');
  const address = escapeHtml(invoice.clinics?.address ?? '');
  const phone = escapeHtml(invoice.clinics?.phone ?? '');
  const practiceName = escapeHtml(clinicBrand.tenantName);
  const doctorName = escapeHtml(clinicBrand.doctorName);
  const doctorCredentials = escapeHtml([
    clinicBrand.doctorRole,
    ...clinicBrand.credentials,
    clinicBrand.registration,
  ].filter(Boolean).join(' · '));
  const tagline = escapeHtml(clinicBrand.serviceHeadline);
  const invoiceNumber = escapeHtml(invoice.invoice_number);
  const description = escapeHtml(invoice.description);
  const patientCode = escapeHtml(invoice.patients?.patient_code ?? '');
  const hasAmount = Number(invoice.gross_amount) > 0 || Number(invoice.amount) > 0 || Number(invoice.amount_paid) > 0;
  const status = invoice.payment_status === 'paid' ? 'PAID IN FULL' : hasAmount ? 'BALANCE DUE' : 'PAYMENT PENDING';
  const money = (value: number) => Number(value).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const gross = money(invoice.gross_amount);
  const discount = money(invoice.discount_amount);
  const amount = money(invoice.amount);
  const paid = money(invoice.amount_paid);
  const balance = money(invoice.balance_amount);
  const amountWords = escapeHtml(amountInIndianWords(Number(invoice.amount)));
  const billDate = escapeHtml(formatDateTimeDisplay(invoice.created_at));
  const visitDate = escapeHtml(formatDateTimeDisplay(invoice.visited_at ?? invoice.created_at));
  const generatedDate = escapeHtml(formatDateTimeDisplay(generatedAt));
  const paymentDate = escapeHtml(invoice.paid_at ? formatDateTimeDisplay(invoice.paid_at) : 'Payment pending');
  const paymentDetails = hasAmount
    ? `<table><thead><tr><th>Service / description</th><th>Amount (INR)</th></tr></thead><tbody><tr><td>${description}</td><td>₹${gross}</td></tr><tr><td>Discount</td><td>− ₹${discount}</td></tr></tbody></table>
    <div class="totals"><div class="total-row"><span>Subtotal</span><span>₹${gross}</span></div><div class="total-row"><span>Discount</span><span>− ₹${discount}</span></div><div class="total-row net"><span>Net payable</span><span>₹${amount}</span></div></div>
    <div class="received"><div class="total-row"><span>Amount received</span><strong>₹${paid}</strong></div><div class="total-row"><span>Balance due</span><strong>₹${balance}</strong></div></div>
    <p class="amount-words">${amountWords}</p>`
    : '<p class="pending-note">Payment amount has not been entered. Payment details will appear here when the payment is recorded.</p>';

  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Bill ${invoiceNumber}</title><style>
    @page{size:A4;margin:0}*{box-sizing:border-box}body{margin:0;padding:24px;background:${theme.color.mint};color:${theme.color.ink};font:14px/1.55 Arial,Helvetica,sans-serif;-webkit-print-color-adjust:exact;print-color-adjust:exact}
    .sheet{position:relative;width:100%;max-width:760px;min-height:980px;margin:0 auto;background:#fff;overflow:hidden;box-shadow:0 12px 40px rgba(18,49,47,.12)}
    .top{display:flex;justify-content:space-between;align-items:flex-start;gap:24px;padding:30px 34px 26px;background:${theme.color.navy};color:#fff;border-bottom:5px solid ${theme.color.gold}}
    .brand{font-size:23px;font-weight:800;letter-spacing:1.8px}.tagline{margin:3px 0 20px;color:${theme.color.mintDark};font-size:11px;letter-spacing:.5px}
    .doctor{font-family:Georgia,serif;font-size:19px}.qualification{margin-top:3px;color:${theme.color.mintDark};font-size:10px;letter-spacing:.7px;text-transform:uppercase}
    .qr-card{flex:0 0 112px;padding:10px 9px 7px;border-radius:12px;background:#fff;color:${theme.color.ink};text-align:center}.qr-card img{display:block;width:82px;height:82px;margin:0 auto 5px}.qr-card span{font-size:9px;font-weight:800;letter-spacing:1px;color:${theme.color.green}}
    .content{padding:28px 34px 32px}.title-row{display:flex;justify-content:space-between;align-items:flex-start;gap:18px}
    .eyebrow{color:${theme.color.green};font-size:10px;font-weight:800;letter-spacing:1.8px;text-transform:uppercase}
    h1{margin:5px 0 0;font:32px/1.15 Georgia,serif;color:${theme.color.ink}}
    .status{padding:8px 12px;border-radius:30px;background:${invoice.payment_status === 'paid' ? theme.color.mint : theme.color.coralSoft};color:${invoice.payment_status === 'paid' ? theme.color.green : theme.color.coral};font-size:10px;font-weight:800;letter-spacing:.8px}
    .rule{height:1px;margin:20px 0;background:${theme.color.line}}
    .meta{display:grid;grid-template-columns:1fr 1fr;gap:20px}.meta-card{padding:15px 16px;border:1px solid ${theme.color.line};border-radius:11px;background:${theme.color.paper}}
    .label{margin-bottom:5px;color:${theme.color.muted};font-size:9px;font-weight:800;letter-spacing:1.4px;text-transform:uppercase}
    .value{color:${theme.color.ink};font-size:14px;font-weight:700}.small{color:${theme.color.inkSoft};font-size:11px;line-height:1.6;overflow-wrap:anywhere}
    .invoice-meta{display:grid;grid-template-columns:1fr 1fr;gap:14px;margin-top:14px}.invoice-meta .meta-card{background:#fff}
    table{width:100%;margin:26px 0 0;border-collapse:collapse}th{padding:10px 12px;background:${theme.color.mint};color:${theme.color.inkSoft};font-size:9px;letter-spacing:1px;text-align:left;text-transform:uppercase}
    td{padding:13px 12px;border-bottom:1px solid ${theme.color.line};font-size:12px}th:last-child,td:last-child{text-align:right}td:last-child{font-weight:700}
    .totals{width:min(100%,340px);margin:18px 0 0 auto;padding:15px 17px;border-radius:12px;background:${theme.color.paper}}
    .total-row{display:flex;justify-content:space-between;gap:18px;padding:5px 0;color:${theme.color.inkSoft};font-size:11px}.net{margin:6px -17px 0;padding:12px 17px;border-radius:0 0 12px 12px;background:${theme.color.navy};color:#fff;font-size:14px;font-weight:800}
    .received{margin-top:16px;padding:13px 15px;border-left:3px solid ${theme.color.green};border-radius:7px;background:${theme.color.mint}}
    .amount-words{margin:17px 0 0;color:${theme.color.inkSoft};font:italic 12px/1.6 Georgia,serif}
    .pending-note{margin:26px 0;padding:16px;border-left:3px solid ${theme.color.gold};border-radius:7px;background:${theme.color.paper};color:${theme.color.inkSoft}}
    .footer{margin-top:38px;padding-top:15px;border-top:1px solid ${theme.color.line};color:${theme.color.muted};font-size:10px}
    .footer strong{display:block;margin-bottom:3px;color:${theme.color.ink};font:italic 15px Georgia,serif}
    @media print{body{padding:0;background:#fff}.sheet{max-width:none;min-height:297mm;box-shadow:none}.content{padding:25px 32px}.top{padding:27px 32px 23px}.footer{margin-top:28px}}
    @media(max-width:560px){body{padding:0}.sheet{min-height:100vh}.top,.content{padding-left:20px;padding-right:20px}.meta,.invoice-meta{grid-template-columns:1fr}h1{font-size:27px}}
  </style></head><body><main class="sheet">
    <header class="top"><div><div class="brand">${practiceName}</div><div class="tagline">${tagline}</div><div class="doctor">${doctorName}</div><div class="qualification">${doctorCredentials}</div><div class="qualification">${address} · ${phone}</div></div>
    <div class="qr-card"><img src="${qrDataUri}" alt="Invoice QR code"><span>SECURE BILL ID</span></div></header>
    <div class="content"><div class="title-row"><div><div class="eyebrow">Patient billing</div><h1>Consultation bill</h1></div><div class="status">${status}</div></div><div class="rule"></div>
    <div class="meta"><section class="meta-card"><div class="label">Prepared for</div><div class="value">${patient}</div><div class="small">Patient ID · ${patientCode}</div><div class="small">${escapeHtml(invoice.patients?.phone ?? '')}</div></section>
    <section class="meta-card"><div class="label">Clinic</div><div class="value">${clinic}</div><div class="small">${address}</div><div class="small">${phone}</div></section></div>
    <div class="invoice-meta"><section class="meta-card"><div class="label">Invoice number</div><div class="value">${invoiceNumber}</div></section><section class="meta-card"><div class="label">Bill created · date &amp; time</div><div class="value">${billDate}</div></section></div>
    <div class="invoice-meta"><section class="meta-card"><div class="label">Visit date &amp; time</div><div class="value">${visitDate}</div></section><section class="meta-card"><div class="label">Payment date &amp; time</div><div class="value">${paymentDate}</div></section></div>
    <div class="invoice-meta"><section class="meta-card"><div class="label">PDF prepared</div><div class="value">${generatedDate}</div></section></div>
    ${paymentDetails}
    <footer class="footer"><strong>Thank you for trusting us with your care.</strong>This bill contains no clinical notes. For billing questions, please contact the clinic directly.</footer></div></main></body></html>`;
}

export default function BillScreen() {
  const { recordId } = useLocalSearchParams<{ recordId: string }>();
  const [invoice, setInvoice] = useState<Invoice | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [editGross, setEditGross] = useState('');
  const [editDiscount, setEditDiscount] = useState('');
  const [editPaid, setEditPaid] = useState('');
  const [editBalance, setEditBalance] = useState('');
  const [editDescription, setEditDescription] = useState('');
  const [editPaymentDate, setEditPaymentDate] = useState(goaDateInput());
  const [editPaymentMode, setEditPaymentMode] = useState<'cash' | 'online'>('cash');
  const [settlementOpen, setSettlementOpen] = useState(false);
  const [paymentAmount, setPaymentAmount] = useState('');
  const [paymentDate, setPaymentDate] = useState(goaDateInput());
  const [paymentMode, setPaymentMode] = useState<'cash' | 'online'>('cash');
  const [canUpdateRevenue, setCanUpdateRevenue] = useState(false);
  const qrRef = useRef<Svg | null>(null);

  const loadInvoice = useCallback(async () => {
    if (!recordId) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const [{ invoice }, dashboard] = await Promise.all([
        apiGet<{ invoice: Invoice }>('mt-invoice', { id: recordId }),
        apiGet<ClinicDashboard>('mt-dashboard'),
      ]);
      setInvoice(invoice);
      setCanUpdateRevenue(Boolean(dashboard.permissions?.revenue?.update));
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'Could not load this bill.');
    } finally {
      setLoading(false);
    }
  }, [recordId]);

  useEffect(() => {
    const timer = setTimeout(() => { void loadInvoice(); }, 0);
    return () => clearTimeout(timer);
  }, [loadInvoice]);

  const printOrShare = async () => {
    if (!invoice) return;
    setBusy(true);
    setError(null);
    try {
      const qr = qrRef.current;
      if (!qr) throw new Error('The invoice QR code is not ready yet. Please try again.');
      const qrDataUri = await new Promise<string>((resolve) => {
        qr.toDataURL((data) => {
          resolve(data.startsWith('data:') ? data : `data:image/png;base64,${data}`);
        });
      });
      const html = invoiceHtml(invoice, qrDataUri, new Date());
      await printHtmlDocument(html, `Bill ${invoice.invoice_number}`);
      setMessage(Platform.OS === 'web' ? 'Print dialog opened. Choose “Save as PDF” to download this bill.' : 'Bill PDF is ready to print or share.');
    } catch (printError) {
      setError(printError instanceof Error ? printError.message : 'Could not prepare the bill for printing.');
    } finally {
      setBusy(false);
    }
  };

  const markPaid = async () => {
    if (!invoice) return;
    const amount = Number(paymentAmount);
    const paidAt = goaDateTimeStorage(paymentDate, '12:00 PM');
    if (!paymentAmount.trim() || !Number.isFinite(amount) || amount <= 0 || !paidAt) {
      setError('Enter a positive payment amount and valid payment date.');
      return;
    }
    if (amount > Number(invoice.balance_amount)) {
      setError('The payment cannot exceed the remaining balance.');
      return;
    }
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      await apiPatch('mt-module', {
        amount_paid: Number(invoice.amount_paid) + amount,
        paid_at: paidAt,
        payment_mode: paymentMode,
      }, { module: 'revenue', id: invoice.id });
    } catch (paymentError) {
      setBusy(false);
      setError(`Could not record payment: ${paymentError instanceof Error ? paymentError.message : 'server error'}`);
      return;
    }
    setBusy(false);
    setSettlementOpen(false);
    setPaymentAmount('');
    setMessage('Payment recorded. This amount is now included in earned revenue reports.');
    await loadInvoice();
  };

  const startEditing = () => {
    if (!invoice) return;
    setEditGross(String(invoice.gross_amount));
    setEditDiscount(String(invoice.discount_amount));
    setEditPaid(String(invoice.amount_paid));
    setEditBalance(String(invoice.balance_amount));
    setEditDescription(invoice.description);
    setEditPaymentDate(invoice.paid_at ? formatDateDisplay(invoice.paid_at) : goaDateInput());
    setEditPaymentMode(invoice.payment_mode ?? 'cash');
    setError(null);
    setMessage(null);
    setEditing(true);
  };

  const saveChanges = async () => {
    if (!invoice) return;
    const gross = Number(editGross);
    const discount = Number(editDiscount);
    const received = Number(editPaid);
    const balance = Number(editBalance);
    const paidAt = received > 0 ? goaDateTimeStorage(editPaymentDate, '12:00 PM') : null;
    if ([editGross, editDiscount, editPaid, editBalance].some((value) => !value.trim())
      || ![gross, discount, received].every((value) => Number.isFinite(value) && value >= 0)
      || !Number.isFinite(balance)
      || balance < 0
      || discount > gross
      || received > gross - discount
      || balance > gross - discount
      || Math.round((gross - discount - balance) * 100) !== Math.round(received * 100)
      || !editDescription.trim()) {
      setError('Enter valid bill, discount, received amount, balance, and description values. Received plus balance must equal the discounted bill.');
      return;
    }
    if (received > 0 && !paidAt) {
      setError('Enter a valid payment date in DD/MM/YYYY format.');
      return;
    }

    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      await apiPatch('mt-module', {
        gross_amount: gross,
        discount_amount: discount,
        amount_paid: received,
        description: editDescription.trim(),
        paid_at: paidAt,
        payment_mode: received > 0 ? editPaymentMode : null,
      }, { module: 'revenue', id: invoice.id });
      setEditing(false);
      setMessage('Bill updated. Net payable, received amount, balance, and payment status have been recalculated.');
      await loadInvoice();
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'Could not update this bill.');
    } finally {
      setBusy(false);
    }
  };

  const previewNet = Number(editGross) - Number(editDiscount || 0);
  const previewBalance = Number(editBalance);
  const hasInvoiceAmount = Boolean(invoice
    && (Number(invoice.gross_amount) > 0 || Number(invoice.amount) > 0 || Number(invoice.amount_paid) > 0));
  const updateBalanceFromAmounts = (grossText: string, discountText: string, paidText: string) => {
    const gross = Number(grossText);
    const discount = Number(discountText || 0);
    const paid = Number(paidText || 0);
    if ([gross, discount, paid].every(Number.isFinite)) {
      setEditBalance(String(Number((gross - discount - paid).toFixed(2))));
    }
  };
  const updatePaidFromBalance = (grossText: string, discountText: string, balanceText: string) => {
    const gross = Number(grossText);
    const discount = Number(discountText || 0);
    const balance = Number(balanceText);
    if ([gross, discount, balance].every(Number.isFinite)) {
      setEditPaid(String(Number((gross - discount - balance).toFixed(2))));
    }
  };

  return (
    <StaffArea active="New record" title="Patient bill">
      <View style={styles.content}>
        <Pressable onPress={() => router.back()} style={styles.back}>
          <ArrowLeft size={15} color={theme.color.ink} /><Text style={styles.backText}>Back to patient record</Text>
        </Pressable>
        {error ? <Notice tone="error">{error}</Notice> : null}
        {message ? <Notice tone="success">{message}</Notice> : null}
        {loading ? <Text style={styles.loading}>Loading invoice…</Text> : null}
        {invoice ? (
          <>
            {editing ? (
              <Card style={styles.editCard}>
                <View style={styles.editHeading}>
                  <View><Text style={styles.editTitle}>Edit bill</Text><Text style={styles.editHint}>Update this bill’s description, totals, payment, or balance.</Text></View>
                  <Pressable accessibilityRole="button" accessibilityLabel="Cancel bill editing" disabled={busy} onPress={() => setEditing(false)} style={styles.cancelEdit}>
                    <X size={18} color={theme.color.inkSoft} />
                  </Pressable>
                </View>
                <Field label="Bill description" value={editDescription} onChangeText={setEditDescription} maxLength={255} />
                <View style={styles.editRow}>
                  <Field label="Total amount (₹)" value={editGross} onChangeText={(value) => { setEditGross(value); updateBalanceFromAmounts(value, editDiscount, editPaid); }} keyboardType="decimal-pad" />
                  <Field label="Discount (₹)" value={editDiscount} onChangeText={(value) => { setEditDiscount(value); updateBalanceFromAmounts(editGross, value, editPaid); }} keyboardType="decimal-pad" />
                </View>
                <View style={styles.editRow}>
                  <Field label="Amount received (₹)" value={editPaid} onChangeText={(value) => { setEditPaid(value); updateBalanceFromAmounts(editGross, editDiscount, value); }} keyboardType="decimal-pad" />
                  <Field label="Balance due (₹)" value={editBalance} onChangeText={(value) => { setEditBalance(value); updatePaidFromBalance(editGross, editDiscount, value); }} keyboardType="decimal-pad" />
                </View>
                <DateTimeField label="Payment date" mode="date" value={editPaymentDate} onChangeText={setEditPaymentDate} placeholder="05/11/2026" />
                <View style={styles.paymentOptions}>
                  {([
                    { value: 'cash', label: 'Cash' },
                    { value: 'online', label: 'Online' },
                  ] as const).map((option) => (
                    <Pressable key={option.value} onPress={() => setEditPaymentMode(option.value)} style={[styles.paymentOption, editPaymentMode === option.value && styles.paymentOptionActive]}>
                      <Text style={[styles.paymentOptionText, editPaymentMode === option.value && styles.paymentOptionTextActive]}>{option.label}</Text>
                    </Pressable>
                  ))}
                </View>
                <View style={styles.editPreview}>
                  <View style={styles.previewRow}><Text style={styles.previewLabel}>Net payable</Text><Text style={styles.previewValue}>₹{Number.isFinite(previewNet) ? previewNet.toLocaleString('en-IN', { minimumFractionDigits: 2 }) : '—'}</Text></View>
                  <View style={styles.previewRow}><Text style={styles.previewLabel}>Balance due</Text><Text style={[styles.previewValue, styles.balancePreview]}>₹{Number.isFinite(previewBalance) ? previewBalance.toLocaleString('en-IN', { minimumFractionDigits: 2 }) : '—'}</Text></View>
                </View>
                <AppButton onPress={() => void saveChanges()} disabled={busy} icon={<Save size={16} color={theme.color.white} />}>{busy ? 'Saving bill…' : 'Save bill changes'}</AppButton>
              </Card>
            ) : null}
            <Card style={styles.invoice}>
              <View style={styles.invoiceHeader}>
                <View>
                  <Text style={styles.brand}>{clinicBrand.appName}</Text>
                  <Text style={styles.tagline}>{clinicBrand.serviceHeadline}</Text>
                </View>
                <View style={styles.doctorDetails}>
                  <Text style={styles.doctorName}>{clinicBrand.doctorName}</Text>
                  <Text style={styles.doctorRole}>{clinicBrand.doctorRole}</Text>
                  {clinicBrand.credentials.map((credential) => <Text key={credential} style={styles.doctorRole}>{credential}</Text>)}
                  {clinicBrand.registration ? <Text style={styles.doctorRole}>{clinicBrand.registration}</Text> : null}
                </View>
                <View style={styles.qr}>
                  <QRCode
                    getRef={(ref) => { qrRef.current = ref; }}
                    value={`${clinicBrand.id}:invoice:${invoice.invoice_number}`}
                    size={68}
                    color={theme.color.ink}
                    backgroundColor={theme.color.white}
                  />
                  <Text style={styles.qrCaption}>INVOICE</Text>
                </View>
              </View>
              <View style={styles.titleRow}>
                <View>
                  <Text style={styles.invoiceTitle}>Consultation bill</Text>
                  <Text style={styles.invoiceNumber}>{invoice.invoice_number}</Text>
                </View>
                <View style={[styles.statusPill, invoice.payment_status === 'paid' && styles.statusPaid]}>
                  {invoice.payment_status === 'paid' ? <CheckCircle2 size={13} color={theme.color.green} /> : null}
                  <Text style={[styles.statusText, invoice.payment_status === 'paid' && styles.statusTextPaid]}>
                    {invoice.payment_status === 'paid' ? 'PAID' : hasInvoiceAmount ? 'PAYMENT DUE' : 'PAYMENT PENDING'}
                  </Text>
                </View>
              </View>
              <View style={styles.detailRow}>
                <View style={styles.detailBox}>
                  <Text style={styles.detailLabel}>PATIENT</Text>
                  <Text style={styles.patientName}>{invoice.patients?.full_name ?? 'Patient'}</Text>
                  <Text style={styles.detailValue}>Patient ID · {invoice.patients?.patient_code ?? '—'}</Text>
                </View>
                <View style={styles.detailBox}>
                  <Text style={styles.detailLabel}>CLINIC</Text>
                  <Text style={styles.clinicName}>{invoice.clinics?.name ?? 'Clinic'}</Text>
                  <Text style={styles.detailValue}>{invoice.clinics?.address ?? ''}</Text>
                  <Text style={styles.detailValue}>{invoice.clinics?.phone ?? ''}</Text>
                </View>
              </View>
              <View style={styles.invoiceTimestamps}>
                <View>
                  <Text style={styles.detailLabel}>BILL CREATED · DATE & TIME</Text>
                  <Text style={styles.detailValue}>{formatDateTimeDisplay(invoice.created_at)}</Text>
                </View>
                <View>
                  <Text style={styles.detailLabel}>VISIT DATE & TIME</Text>
                  <Text style={styles.detailValue}>{formatDateTimeDisplay(invoice.visited_at ?? invoice.created_at)}</Text>
                </View>
              </View>
              {hasInvoiceAmount ? (
                <>
                  <View style={styles.tableHeader}><Text style={styles.detailLabel}>DESCRIPTION</Text><Text style={styles.detailLabel}>AMOUNT</Text></View>
                  <View style={styles.lineItem}>
                    <View>
                      <Text style={styles.description}>{invoice.description}</Text>
                      <Text style={styles.date}>{invoice.paid_at ? `Payment date & time · ${formatDateTimeDisplay(invoice.paid_at)}` : 'Payment pending'}</Text>
                    </View>
                    <Text style={styles.amount}>₹{Number(invoice.gross_amount).toLocaleString('en-IN', { minimumFractionDigits: 2 })}</Text>
                  </View>
                  <View style={styles.totalRow}><Text style={styles.totalLabel}>Discount</Text><Text style={styles.amount}>−₹{Number(invoice.discount_amount).toLocaleString('en-IN', { minimumFractionDigits: 2 })}</Text></View>
                  <View style={styles.totalRow}><Text style={styles.totalLabel}>Total due</Text><Text style={styles.totalAmount}>₹{Number(invoice.amount).toLocaleString('en-IN', { minimumFractionDigits: 2 })}</Text></View>
                  <View style={styles.totalRow}><Text style={styles.totalLabel}>Amount received</Text><Text style={styles.amount}>₹{Number(invoice.amount_paid).toLocaleString('en-IN', { minimumFractionDigits: 2 })}</Text></View>
                  <View style={styles.totalRow}><Text style={styles.totalLabel}>Balance</Text><Text style={styles.amount}>₹{Number(invoice.balance_amount).toLocaleString('en-IN', { minimumFractionDigits: 2 })}</Text></View>
                </>
              ) : (
                <Text style={styles.pendingNote}>No payment amount was entered. Record the amount when payment is received.</Text>
              )}
              <View style={styles.invoiceFooter}>
                <Text style={styles.footerMessage}>Thank you for trusting us with your care.</Text>
              </View>
              <Text style={styles.disclaimer}>This bill does not contain clinical notes. Please contact the clinic for billing questions.</Text>
            </Card>
            <View style={styles.actions}>
              <AppButton onPress={() => void printOrShare()} disabled={busy} icon={<Printer size={16} color={theme.color.white} />}>
                {busy ? 'Preparing…' : Platform.OS === 'web' ? 'Print / save as PDF' : 'Print / share PDF'}
              </AppButton>
              {canUpdateRevenue && invoice.payment_status === 'pending' ? (
                <AppButton variant="outline" onPress={() => setSettlementOpen((open) => !open)} disabled={busy}>
                  {settlementOpen ? 'Cancel payment entry' : 'Record payment'}
                </AppButton>
              ) : null}
              {canUpdateRevenue && !editing ? (
                <AppButton variant="outline" onPress={startEditing} disabled={busy} icon={<Pencil size={15} color={theme.color.ink} />}>
                  Edit bill
                </AppButton>
              ) : null}
            </View>
            {canUpdateRevenue && settlementOpen && invoice.payment_status === 'pending' ? (
              <Card style={styles.settlementCard}>
                <Text style={styles.editTitle}>Record payment</Text>
                <Field label="Amount received (INR)" value={paymentAmount} onChangeText={setPaymentAmount} placeholder="0.00" keyboardType="decimal-pad" />
                <DateTimeField label="Payment date" mode="date" value={paymentDate} onChangeText={setPaymentDate} placeholder="05/11/2026" />
                <View style={styles.paymentOptions}>
                  {([
                    { value: 'cash', label: 'Cash' },
                    { value: 'online', label: 'Online' },
                  ] as const).map((option) => (
                    <Pressable key={option.value} onPress={() => setPaymentMode(option.value)} style={[styles.paymentOption, paymentMode === option.value && styles.paymentOptionActive]}>
                      <Text style={[styles.paymentOptionText, paymentMode === option.value && styles.paymentOptionTextActive]}>{option.label}</Text>
                    </Pressable>
                  ))}
                </View>
                <AppButton onPress={() => void markPaid()} disabled={busy}>
                  {busy ? 'Saving payment…' : 'Save payment'}
                </AppButton>
              </Card>
            ) : null}
          </>
        ) : null}
      </View>
    </StaffArea>
  );
}

const styles = StyleSheet.create({
  content: { gap: 14, paddingBottom: 30, maxWidth: 850, width: '100%', alignSelf: 'center' },
  back: { flexDirection: 'row', alignItems: 'center', gap: 7, paddingVertical: 6 },
  backText: { color: theme.color.ink, fontSize: 14, fontWeight: '700' },
  loading: { color: theme.color.muted, fontSize: 15 },
  invoice: { padding: 32, gap: 20 },
  editCard: { gap: 5, borderColor: theme.color.mintDark, borderTopWidth: 3, borderTopColor: theme.color.green },
  editHeading: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', marginBottom: 8 },
  editTitle: { color: theme.color.ink, fontSize: 20, fontWeight: '800' },
  editHint: { color: theme.color.muted, fontSize: 13, marginTop: 4 },
  settlementCard: { gap: 8, borderColor: theme.color.mintDark },
  paymentOptions: { flexDirection: 'row', gap: 8, marginBottom: 8 },
  paymentOption: { borderWidth: 1, borderColor: theme.color.line, borderRadius: 17, paddingHorizontal: 13, paddingVertical: 9 },
  paymentOptionActive: { backgroundColor: theme.color.ink, borderColor: theme.color.ink },
  paymentOptionText: { color: theme.color.ink, fontSize: 13, fontWeight: '700' },
  paymentOptionTextActive: { color: theme.color.white },
  cancelEdit: { padding: 7, borderRadius: theme.radius.pill, backgroundColor: theme.color.mint },
  editRow: { flexDirection: 'row', gap: 12 },
  editPreview: { gap: 8, padding: 14, marginBottom: 12, borderRadius: 14, backgroundColor: theme.color.mint },
  previewRow: { flexDirection: 'row', justifyContent: 'space-between', gap: 12 },
  previewLabel: { color: theme.color.inkSoft, fontSize: 14, fontWeight: '600' },
  previewValue: { color: theme.color.ink, fontSize: 15, fontWeight: '800' },
  balancePreview: { color: theme.color.coral },
  invoiceHeader: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 14, paddingBottom: 20, borderBottomWidth: 1, borderColor: theme.color.line },
  brand: { color: theme.color.ink, fontSize: 21, fontWeight: '800', letterSpacing: -0.5 },
  tagline: { color: theme.color.muted, fontSize: 14, marginTop: 4 },
  doctorDetails: { alignItems: 'flex-end', gap: 4 },
  doctorName: { color: theme.color.ink, fontSize: 16, fontWeight: '700' },
  doctorRole: { color: theme.color.muted, fontSize: 13, letterSpacing: 0.6 },
  titleRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  invoiceTitle: { color: theme.color.ink, fontSize: 25, fontWeight: '600' },
  invoiceNumber: { color: theme.color.green, fontSize: 14, fontWeight: '800', marginTop: 5, letterSpacing: 0.7 },
  statusPill: { backgroundColor: theme.color.coralSoft, borderRadius: 18, paddingHorizontal: 11, paddingVertical: 7, flexDirection: 'row', alignItems: 'center', gap: 5 },
  statusPaid: { backgroundColor: theme.color.mint },
  statusText: { color: theme.color.coral, fontSize: 13, fontWeight: '800', letterSpacing: 0.6 },
  statusTextPaid: { color: theme.color.green },
  detailRow: { flexDirection: 'row', gap: 30 },
  detailBox: { flex: 1, gap: 6 },
  detailLabel: { color: theme.color.muted, fontSize: 13, fontWeight: '800', letterSpacing: 1 },
  patientName: { color: theme.color.ink, fontSize: 14, fontWeight: '700' },
  clinicName: { color: theme.color.ink, fontSize: 15, fontWeight: '700' },
  detailValue: { color: theme.color.muted, fontSize: 13, lineHeight: 19 },
  invoiceTimestamps: { flexDirection: 'row', flexWrap: 'wrap', gap: 20, padding: 14, borderRadius: 12, backgroundColor: theme.color.paper },
  tableHeader: { flexDirection: 'row', justifyContent: 'space-between', borderBottomWidth: 1, borderColor: theme.color.line, paddingBottom: 9 },
  lineItem: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 14, borderBottomWidth: 1, borderColor: theme.color.line },
  description: { color: theme.color.ink, fontSize: 14, fontWeight: '700' },
  date: { color: theme.color.muted, fontSize: 13, marginTop: 5 },
  amount: { color: theme.color.ink, fontSize: 14, fontWeight: '700' },
  totalRow: { flexDirection: 'row', justifyContent: 'flex-end', alignItems: 'center', gap: 45, paddingTop: 2 },
  totalLabel: { color: theme.color.inkSoft, fontSize: 13, fontWeight: '700' },
  totalAmount: { color: theme.color.ink, fontSize: 20, fontWeight: '800' },
  invoiceFooter: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 7 },
  footerMessage: { color: theme.color.inkSoft, fontFamily: 'Georgia', fontStyle: 'italic', fontSize: 13 },
  qr: { alignItems: 'center', gap: 4, marginLeft: 'auto' },
  qrCaption: { color: theme.color.muted, fontSize: 7, fontWeight: '800', letterSpacing: 0.7 },
  disclaimer: { color: theme.color.muted, fontSize: 13, lineHeight: 20, borderTopWidth: 1, borderColor: theme.color.line, paddingTop: 12 },
  pendingNote: { color: theme.color.inkSoft, fontSize: 14, lineHeight: 21, paddingVertical: 18 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
});
