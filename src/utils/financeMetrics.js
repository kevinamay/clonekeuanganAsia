const PAID_STATUSES = new Set(['lunas', 'paid']);
const MONTH_LABELS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Des'];

export function isPaidStatus(status) {
  return PAID_STATUSES.has(String(status || '').trim().toLowerCase());
}

export function getDocAmount(doc) {
  if (!doc || typeof doc !== 'object') return 0;
  return Number(doc.totalAmount ?? doc.amount ?? doc.total) || 0;
}

export function getAccountBalance(acc) {
  if (!acc || typeof acc !== 'object') return 0;
  return Number(acc.balance ?? acc.balanceBank) || 0;
}

export function computeFinancialSummary({
  bankAccounts = [],
  salesDocs = [],
  purchaseDocs = [],
  expenses = [],
  products = [],
  vendors = [],
  personalNotes = []
} = {}) {
  const safeBanks = Array.isArray(bankAccounts) ? bankAccounts : [];
  const safeSales = Array.isArray(salesDocs) ? salesDocs : [];
  const safePurchases = Array.isArray(purchaseDocs) ? purchaseDocs : [];
  const safeExpenses = Array.isArray(expenses) ? expenses : [];
  const safeProducts = Array.isArray(products) ? products : [];
  const safeVendors = Array.isArray(vendors) ? vendors : [];
  const safeNotes = Array.isArray(personalNotes) ? personalNotes : [];

  const totalCash = safeBanks.reduce((sum, acc) => sum + getAccountBalance(acc), 0);

  const incomeLunasDocs = safeSales.filter((d) => isPaidStatus(d.status));
  const incomeBelumLunasDocs = safeSales.filter((d) => !isPaidStatus(d.status));
  const totalIncomePaid = incomeLunasDocs.reduce((sum, d) => sum + getDocAmount(d), 0);
  const totalPiutang = incomeBelumLunasDocs.reduce((sum, d) => sum + getDocAmount(d), 0);
  const totalOmset = totalIncomePaid + totalPiutang;

  const paidPurchaseDocs = safePurchases.filter((p) => isPaidStatus(p.status));
  const unpaidPurchaseDocs = safePurchases.filter((p) => !isPaidStatus(p.status));
  const totalPurchasesPaid = paidPurchaseDocs.reduce((sum, p) => sum + getDocAmount(p), 0);
  const totalUtang = unpaidPurchaseDocs.reduce((sum, p) => sum + getDocAmount(p), 0);

  const totalOpEx = safeExpenses.reduce((sum, e) => sum + getDocAmount(e), 0);
  const totalExpenses = totalOpEx + totalPurchasesPaid;
  const netFlow = totalIncomePaid - totalExpenses;

  const marginLabaPct = totalOmset > 0 ? ((netFlow / totalOmset) * 100).toFixed(1) : '0';
  const pctLunas = totalOmset > 0 ? Math.round((totalIncomePaid / totalOmset) * 100) : 0;
  const pctBelumLunas = totalOmset > 0 ? 100 - pctLunas : 0;

  return {
    totalCash,
    incomeLunasDocs,
    incomeBelumLunasDocs,
    paidPurchaseDocs,
    unpaidPurchaseDocs,
    totalIncomePaid,
    totalPiutang,
    totalOmset,
    totalUtang,
    totalExpenses,
    netFlow,
    marginLabaPct,
    pctLunas,
    pctBelumLunas,
    expensesCount: safeExpenses.length + paidPurchaseDocs.length,
    bankAccounts: safeBanks.map((a) => ({
      name: a.name,
      balance: getAccountBalance(a),
      number: a.accountNo || a.number || '-'
    })),
    unpaidInvoices: incomeBelumLunasDocs.map((i) => ({
      customer: i.customer || i.clientName || 'Pelanggan',
      invoiceNo: i.number || i.docNumber || i.id,
      amount: getDocAmount(i),
      dueDate: i.dueDate || i.date
    })),
    unpaidBills: unpaidPurchaseDocs.map((b) => ({
      vendor: b.vendor || b.supplier || 'Vendor',
      poNo: b.number || b.docNumber || b.id,
      amount: getDocAmount(b),
      dueDate: b.dueDate || b.date
    })),
    productsCount: safeProducts.length,
    vendorsCount: safeVendors.length,
    pendingTasksCount: safeNotes.filter((n) => !n.completed).length
  };
}

export function computeMonthlyFlowData({
  salesDocs = [],
  expenses = [],
  paidPurchaseDocs = []
} = {}) {
  const months = MONTH_LABELS.map((month) => ({
    month,
    income: 0,
    incomePaid: 0,
    incomeUnpaid: 0,
    outflow: 0
  }));

  const parseMonthIndex = (dateStr) => {
    if (!dateStr) return -1;
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return -1;
    const mIdx = d.getMonth();
    return mIdx >= 0 && mIdx < 12 ? mIdx : -1;
  };

  (salesDocs || []).forEach((doc) => {
    const mIdx = parseMonthIndex(doc.date);
    if (mIdx < 0) return;
    const amt = getDocAmount(doc);
    months[mIdx].income += amt;
    if (isPaidStatus(doc.status)) {
      months[mIdx].incomePaid += amt;
    } else {
      months[mIdx].incomeUnpaid += amt;
    }
  });

  (expenses || []).forEach((exp) => {
    const mIdx = parseMonthIndex(exp.date);
    if (mIdx >= 0) months[mIdx].outflow += getDocAmount(exp);
  });

  (paidPurchaseDocs || []).forEach((p) => {
    const mIdx = parseMonthIndex(p.date);
    if (mIdx >= 0) months[mIdx].outflow += getDocAmount(p);
  });

  return months;
}

export function computeAgingBuckets(unpaidDocs = [], nowMs = Date.now()) {
  const buckets = { b30: 0, b60: 0, b90: 0, b90p: 0 };
  (unpaidDocs || []).forEach((doc) => {
    const amt = getDocAmount(doc);
    const refDate = doc.dueDate || doc.date;
    const parsed = refDate ? new Date(refDate) : null;
    const ageDays =
      parsed && !isNaN(parsed.getTime())
        ? Math.max(0, Math.floor((nowMs - parsed.getTime()) / (1000 * 60 * 60 * 24)))
        : 0;
    if (ageDays <= 30) buckets.b30 += amt;
    else if (ageDays <= 60) buckets.b60 += amt;
    else if (ageDays <= 90) buckets.b90 += amt;
    else buckets.b90p += amt;
  });
  return buckets;
}
