import { formatRupiah, formatDate } from '../utils/format';

export const GEMINI_MODELS = [
  { id: 'gemini-3.5-flash-lite', label: 'Gemini 3.5 Flash-Lite' },
  { id: 'gemini-3.5-flash', label: 'Gemini 3.5 Flash' },
  { id: 'gemini-2.5-flash', label: 'Gemini 2.5 Flash' },
  { id: 'gemini-2.0-flash', label: 'Gemini 2.0 Flash' }
];

const REQUEST_TIMEOUT_MS = 6000;

export function hasWholeWord(text, phrase) {
  const escaped = phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(^|[\\s.,!?;:()/"'])${escaped}($|[\\s.,!?;:()/"'])`, 'i').test(text);
}

const matchesAnySubstring = (text, keywords) => keywords.some((k) => text.includes(k));
const matchesAnyWord = (text, words) => words.some((w) => hasWholeWord(text, w));

const SOP_GUIDES = [
  {
    match: (q) => matchesAnySubstring(q, ['faktur', 'invoice', 'jual', 'penjualan']),
    response:
      '**Panduan Membuat Faktur Penjualan:**\n1. Buka menu **Invoices & Penjualan** di sidebar kiri.\n2. Klik tombol **+ Buat Faktur Penjualan** di pojok kanan atas.\n3. Pilih nama pelanggan, masukkan item produk (misal Biji Plastik HDPE/PP), kuantiti, harga satuan, dan tenor pembayaran.\n4. Klik **Simpan & Terbitkan Faktur**.\n\n*Setelah disimpan, piutang dan omset akan langsung terupdate di dashboard dan terbaca oleh saya.*'
  },
  {
    match: (q) => matchesAnySubstring(q, ['rekening', 'bank', 'saldo']) || hasWholeWord(q, 'kas'),
    response:
      '**Panduan Menambah Rekening Kas & Bank:**\n1. Buka menu **Kas & Bank** di sidebar kiri.\n2. Klik tombol **+ Tambah Rekening**.\n3. Masukkan nama bank (BCA, Mandiri, dll.), nomor rekening, dan saldo awal.\n4. Klik **Simpan Rekening**.\n\n*Saldo otomatis akan menjadi modal kas operasional awal perusahaan.*'
  },
  {
    match: (q) => hasWholeWord(q, 'po') || matchesAnySubstring(q, ['beli', 'pembelian', 'supplier']),
    response:
      '**Panduan Input Pembelian (PO Bahan Baku):**\n1. Buka menu **Pembelian & Tagihan** di sidebar kiri.\n2. Klik tombol **+ Buat Purchase Order (PO)**.\n3. Pilih vendor pemasok bahan baku, masukkan kuantiti resin, harga satuan, dan tanggal jatuh tempo.\n4. Klik **Terbitkan PO**.\n\n*Tagihan akan tercatat di daftar utang usaha hingga Anda menandainya lunas.*'
  },
  {
    match: (q) => matchesAnySubstring(q, ['rekonsiliasi', 'cocok']),
    response:
      '**Panduan Rekonsiliasi Bank:**\n1. Buka menu **Rekonsiliasi** di sidebar kiri.\n2. Bandingkan mutasi rekening koran di kolom kiri dengan catatan pembukuan di kolom kanan.\n3. Klik **Cocokkan** pada transaksi yang sesuai untuk mengunci rekonsiliasi.'
  },
  {
    match: (q) => matchesAnySubstring(q, ['pajak', 'coretax', 'ppn']),
    response:
      '**Panduan Pajak & Coretax:**\n1. Buka menu **Pajak & Coretax** di sidebar kiri.\n2. Sistem otomatis menghitung PPN 11% Keluaran dari penjualan dan Masukan dari pembelian bahan baku.\n3. Anda dapat mengunduh rekapitulasi untuk pelaporan SPT Masa ke portal DJP Coretax.'
  }
];

const GREETING_WORDS = [
  'halo', 'hai', 'hi', 'hey', 'helo', 'hello', 'pagi', 'siang', 'sore', 'malam',
  'assalamu', 'tes', 'test', 'ping', 'apa kabar'
];

const THANKS_WORDS = [
  'makasih', 'terima kasih', 'thanks', 'thx', 'oke', 'ok', 'sip', 'siap',
  'mantap', 'bagus', 'keren', 'baiklah'
];

const INTENT_HANDLERS = [
  {
    match: (q) =>
      matchesAnySubstring(q, ['siapa kamu', 'kamu siapa', 'bisa apa', 'fitur apa', 'fungsi kamu', 'bisa bantu apa', 'tentang kamu']),
    respond: () =>
      'Saya adalah **CFO Virtual & AI Asisten Finansial** untuk PT Asia Plastik Indonesia. 🤖💼\n\n**Kemampuan Utama Saya:**\n1. **Analisis Data Real-Time**: Terhubung langsung ke database Firebase Anda (Kas, Penjualan, Pembelian, Biaya).\n2. **Monitoring Piutang & Utang**: Menampilkan rincian invoice dan tagihan supplier yang belum lunas.\n3. **Kalkulasi Cash Flow**: Menghitung net cash flow, surplus/defisit, dan rasio likuiditas.\n4. **Konsultasi SOP & Akuntansi**: Membimbing alur pembukuan pabrik dan cara penggunaan aplikasi.\n5. **Dukungan Generative AI**: Dapat dihubungkan ke Google Gemini API untuk konsultasi strategi bisnis bebas tanpa batas.'
  },
  {
    match: (q) => matchesAnySubstring(q, ['cara', 'bagaimana', 'gimana', 'tutorial', 'panduan']),
    respond: ({ q }) => {
      const guide = SOP_GUIDES.find((g) => g.match(q));
      return (
        guide?.response ||
        '**Pusat Bantuan & Panduan Cepat:**\n- Untuk panduan lengkap standar pembukuan pabrik, Anda juga bisa membaca menu **Dokumentasi & Panduan** di sidebar.\n- Atau tanyakan hal spesifik seperti: *"Bagaimana cara input faktur penjualan?"* atau *"Bagaimana cara tambah rekening bank?"*.'
      );
    }
  },
  {
    match: (q) => matchesAnySubstring(q, ['saldo', 'rekening', 'bank', 'uang']) || hasWholeWord(q, 'kas'),
    respond: ({ financialSummary }) => {
      if (financialSummary.bankAccounts.length === 0) {
        return 'Saat ini **belum ada rekening bank atau saldo kas yang tercatat (Saldo: Rp 0)** karena database baru saja di-reset untuk simulasi.\n\n👉 **Langkah Awal:** Silakan buka menu **Kas & Bank** lalu klik **+ Tambah Rekening** untuk memasukkan rekening operasional (misal BCA Operasional atau Kas Besar) beserta saldo awalnya. Begitu rekening dibuat, saldonya akan langsung terpantau di sini!';
      }
      const list = financialSummary.bankAccounts
        .map((a) => `- **${a.name}** (${a.number}): ${formatRupiah(a.balance)}`)
        .join('\n');
      return `**Ringkasan Saldo Kas & Bank Asia Plastik:**\n\nTotal Likuiditas: **${formatRupiah(financialSummary.totalCash)}**\n\nRincian Rekening:\n${list}\n\n*Status: Dana siap dialokasikan untuk operasional pabrik dan pembayaran supplier.*`;
    }
  },
  {
    match: (q) => matchesAnySubstring(q, ['piutang', 'belum lunas', 'tagihan pelanggan', 'invoice', 'penagihan']),
    respond: ({ financialSummary }) => {
      if (financialSummary.unpaidInvoices.length === 0) {
        return 'Kabar baik! Saat ini **tidak ada piutang penjualan yang tertunggak (Total Piutang: Rp 0)**.\n\n👉 Jika Anda ingin mensimulasikan penagihan, buat faktur baru di menu **Invoices & Penjualan** dengan status belum lunas (tempo). Faktur tersebut akan langsung muncul di daftar pantauan piutang saya.';
      }
      const list = financialSummary.unpaidInvoices
        .slice(0, 10)
        .map((i) => `- **${i.customer}** (${i.invoiceNo}): ${formatRupiah(i.amount)} ${i.dueDate ? `· Jatuh Tempo: ${formatDate(i.dueDate)}` : ''}`)
        .join('\n');
      return `**Laporan Piutang Usaha (Trade Receivables):**\n\nTotal Piutang Aktif: **${formatRupiah(financialSummary.totalPiutang)}** (${financialSummary.unpaidInvoices.length} Faktur Berjalan)\n\nDaftar Pelanggan Belum Lunas:\n${list}\n\n💡 *Saran AI: Lakukan follow-up berkala sebelum tanggal jatuh tempo agar arus kas tunai tetap lancar.*`;
    }
  },
  {
    match: (q) => matchesAnySubstring(q, ['omset', 'penjualan', 'pendapatan', 'income']),
    respond: ({ financialSummary }) => {
      const totalOmset = financialSummary.totalIncomePaid + financialSummary.totalPiutang;
      if (totalOmset === 0) {
        return 'Saat ini **belum ada transaksi penjualan yang dicatat (Total Omset: Rp 0)**.\n\n👉 Anda bisa membuat faktur penjualan pertama di menu **Invoices & Penjualan**. Saya akan otomatis menghitung omset, realisasi kas lunas, dan piutang berjalan.';
      }
      return `**Laporan Kinerja Penjualan (Revenue):**\n\n- **Total Omset Bruto:** ${formatRupiah(totalOmset)}\n- **Kas Diterima (Sudah Lunas):** ${formatRupiah(financialSummary.totalIncomePaid)}\n- **Piutang Berjalan:** ${formatRupiah(financialSummary.totalPiutang)}\n\nRealisasi penerimaan kas penjualan berada pada rasio **${Math.round((financialSummary.totalIncomePaid / totalOmset) * 100)}%**.`;
    }
  },
  {
    match: (q) => matchesAnySubstring(q, ['utang', 'hutang', 'supplier', 'vendor', 'tagihan masuk']) || hasWholeWord(q, 'po'),
    respond: ({ financialSummary }) => {
      if (financialSummary.unpaidBills.length === 0) {
        return 'Saat ini **tidak ada kewajiban atau utang supplier yang tertunggak (Total Utang Usaha: Rp 0)**.\n\n👉 Anda bisa mencatat pembelian bahan baku resin di menu **Pembelian & Tagihan**. Tagihan yang belum dibayar akan langsung saya ingatkan tanggal jatuh temponya di sini.';
      }
      const list = financialSummary.unpaidBills
        .slice(0, 10)
        .map((b) => `- **${b.vendor}** (${b.poNo}): ${formatRupiah(b.amount)} ${b.dueDate ? `· Jatuh Tempo: ${formatDate(b.dueDate)}` : ''}`)
        .join('\n');
      return `**Daftar Utang Usaha ke Pemasok/Vendor:**\n\nTotal Utang Belum Lunas: **${formatRupiah(financialSummary.totalUtang)}** (${financialSummary.unpaidBills.length} Tagihan Pending)\n\nRincian Tagihan:\n${list}\n\n💡 *Pastikan alokasi saldo kas mencukupi sebelum tanggal jatuh tempo supplier bahan baku.*`;
    }
  },
  {
    match: (q) => matchesAnySubstring(q, ['biaya', 'pengeluaran', 'beban', 'expenses']),
    respond: ({ financialSummary }) => {
      if (financialSummary.totalExpenses === 0) {
        return 'Saat ini **belum ada pengeluaran atau beban operasional yang dicatat (Rp 0)**.\n\n👉 Anda dapat mencatat pengeluaran operasional di menu **Budgeting & Biaya** atau mencatat PO di menu **Pembelian & Tagihan**.';
      }
      return `**Ringkasan Pengeluaran & Beban Operasional:**\n\n- **Total Pengeluaran Real:** ${formatRupiah(financialSummary.totalExpenses)}\n- Beban operasional mencakup belanja bahan baku, logistik pengiriman pabrik, utilitas listrik, serta upah tenaga kerja.\n\n💡 *Saran AI: Pantau batas plafon anggaran di menu Budgeting & Biaya agar tidak melebihi anggaran yang telah ditetapkan.*`;
    }
  },
  {
    match: (q) => matchesAnySubstring(q, ['laba', 'profit', 'arus kas', 'net flow', 'kesehatan', 'keuangan']),
    respond: ({ financialSummary }) => {
      if (financialSummary.totalIncomePaid === 0 && financialSummary.totalExpenses === 0) {
        return 'Saat ini **posisi arus kas masih nol (Rp 0)** karena belum ada pencatatan transaksi masuk atau keluar.\n\n👉 Begitu Anda mulai mencatat faktur penjualan yang lunas dan pengeluaran operasional, saya akan menghitung laba bersih tunai, margin laba, dan rasio likuiditas secara otomatis!';
      }
      const statusFlow = financialSummary.netFlow >= 0 ? 'Surplus (Positif)' : 'Defisit (Negatif)';
      return `**Analisis Kesehatan Arus Kas (Cash Flow Health):**\n\n- **Pemasukan Kas (Lunas):** ${formatRupiah(financialSummary.totalIncomePaid)}\n- **Total Pengeluaran Real:** ${formatRupiah(financialSummary.totalExpenses)}\n- **Net Cash Flow (Laba Bersih Tunai):** **${financialSummary.netFlow >= 0 ? '+' : ''}${formatRupiah(financialSummary.netFlow)}** (${statusFlow})\n\n**Rasio Likuiditas:** Saldo Kas saat ini **${formatRupiah(financialSummary.totalCash)}** berbanding utang supplier **${formatRupiah(financialSummary.totalUtang)}**.\n\n*Kesimpulan AI: ${financialSummary.totalCash >= financialSummary.totalUtang ? 'Kondisi likuiditas aman untuk memenuhi seluruh kewajiban lancar.' : 'Perlu percepatan penagihan piutang pelanggan untuk menutup kewajiban yang akan datang.'}*`;
    }
  },
  {
    match: (q) => matchesAnySubstring(q, ['stok', 'inventori', 'gudang', 'produk', 'barang']),
    respond: ({ financialSummary }) =>
      `**Status Gudang & Inventori Asia Plastik:**\n\n- Total Produk Terdaftar: **${financialSummary.productsCount} Item**\n- Mitra Vendor Aktif: **${financialSummary.vendorsCount} Pemasok**\n\n*Anda dapat mengelola stok biji plastik HDPE/PP dan proses work order produksi di modul **Inventori & Gudang**.*`
  },
  {
    match: (q) => matchesAnyWord(q, GREETING_WORDS),
    respond: ({ currentUserName }) =>
      `Halo ${currentUserName}! 👋 Ada yang bisa saya bantu terkait pembukuan atau operasional Asia Plastik hari ini?`
  },
  {
    match: (q) => matchesAnyWord(q, THANKS_WORDS),
    respond: ({ currentUserName }) =>
      `Sama-sama, ${currentUserName}! 😊 Jika ada data transaksi lain yang ingin ditanyakan, langsung beri tahu saja ya.`
  }
];

export function generateLocalAnswer(query, { currentUserName, financialSummary }) {
  const q = (query || '').toLowerCase().trim();
  const matched = INTENT_HANDLERS.find((handler) => handler.match(q));
  if (matched) {
    return matched.respond({ q, query, currentUserName, financialSummary });
  }

  return `Saya memahami Anda menanyakan perihal *"${query}"*.\n\n**Ringkasan Data Saat Ini:**\n- 💰 **Kas & Bank:** ${formatRupiah(financialSummary.totalCash)}\n- 📈 **Penjualan Lunas:** ${formatRupiah(financialSummary.totalIncomePaid)}\n- ⏳ **Piutang Berjalan:** ${formatRupiah(financialSummary.totalPiutang)}\n- 📋 **Utang Supplier:** ${formatRupiah(financialSummary.totalUtang)}\n\n💡 *Untuk diskusi bebas di luar data di atas, hubungkan Google Gemini API Key lewat tombol di pojok kanan atas.*`;
}

export function buildGeminiContents(messages, userPrompt) {
  const rawHistory = (messages || [])
    .filter((m) => m.id !== 'msg-0' && m.id !== 'msg-reset' && m.text?.trim())
    .slice(-6)
    .map((m) => ({
      role: m.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: m.text }]
    }));

  while (rawHistory.length > 0 && rawHistory[0].role !== 'user') {
    rawHistory.shift();
  }

  const contents = [];
  for (const turn of rawHistory) {
    const prev = contents[contents.length - 1];
    if (prev && prev.role === turn.role) {
      prev.parts[0].text += `\n\n${turn.parts[0].text}`;
    } else {
      contents.push(turn);
    }
  }

  const lastTurn = contents[contents.length - 1];
  if (lastTurn && lastTurn.role === 'user') {
    lastTurn.parts[0].text += `\n\n${userPrompt}`;
  } else {
    contents.push({
      role: 'user',
      parts: [{ text: userPrompt }]
    });
  }

  return contents;
}

function buildSystemPrompt(currentUserName, financialSummary) {
  const promptData = {
    totalCash: financialSummary.totalCash,
    bankAccounts: financialSummary.bankAccounts,
    totalIncomePaid: financialSummary.totalIncomePaid,
    totalPiutang: financialSummary.totalPiutang,
    unpaidInvoices: financialSummary.unpaidInvoices,
    totalUtang: financialSummary.totalUtang,
    unpaidBills: financialSummary.unpaidBills,
    totalExpenses: financialSummary.totalExpenses,
    netFlow: financialSummary.netFlow,
    productsCount: financialSummary.productsCount,
    vendorsCount: financialSummary.vendorsCount,
    pendingTasksCount: financialSummary.pendingTasksCount
  };

  return `Anda adalah CFO Virtual dan AI Asisten Finansial untuk PT Asia Plastik Indonesia (pabrik manufaktur plastik dan kemasan packaging).
Pengguna yang saat ini sedang aktif mengobrol bersama Anda bernama: "${currentUserName}".

Data ringkasan keuangan riil perusahaan terkini:
${JSON.stringify(promptData, null, 2)}

Aturan Penting Gaya Bicara & Respon:
1. Jawab langsung ke inti apa yang ditanyakan pengguna secara alami, luwes, dan to-the-point seperti manusia mengobrol normal (jangan kaku seperti robot).
2. DILARANG KERAS menempelkan daftar menu template/pilihan bantuan (seperti "Berikut hal yang bisa kita kerjakan: * Pencatatan Awal... * Draf Dokumen... * Analisis Biaya Pabrik...") di akhir setiap pesan. Jangan pernah mengulang-ulang daftar kapabilitas Anda di setiap jawaban!
3. Jika pengguna menyapa (seperti "halo", "hai", "selamat pagi", "apa kabar"), balas sapaan dengan ramah dan sebut nama "${currentUserName}".
4. Gunakan data finansial di atas jika relevan dalam format Rupiah (contoh: Rp 15.000.000). Jika data masih Rp 0, jelaskan secara santai bahwa transaksi belum mulai diinput.
5. Hanya berikan rincian panjang atau poin-poin jika memang diminta secara spesifik oleh pengguna.`;
}

export async function callGeminiApi({
  apiKey,
  activeModelId,
  userPrompt,
  messages,
  currentUserName,
  financialSummary
}) {
  const cleanKey = (apiKey || '').trim();
  if (!cleanKey) {
    return {
      text: generateLocalAnswer(userPrompt, { currentUserName, financialSummary }),
      modelId: activeModelId
    };
  }

  const systemPrompt = buildSystemPrompt(currentUserName, financialSummary);
  const contents = buildGeminiContents(messages, userPrompt);
  const orderedModels = [
    ...GEMINI_MODELS.filter((m) => m.id === activeModelId),
    ...GEMINI_MODELS.filter((m) => m.id !== activeModelId)
  ];

  let lastError = null;

  for (const model of orderedModels) {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
    try {
      const response = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model.id}:generateContent?key=${cleanKey}`,
        {
          signal: controller.signal,
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            systemInstruction: {
              parts: [{ text: systemPrompt }]
            },
            contents,
            generationConfig: {
              temperature: 0.7,
              maxOutputTokens: 1200
            }
          })
        }
      );
      clearTimeout(timeoutId);

      if (response.ok) {
        const data = await response.json();
        const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
        if (text) {
          return { text, modelId: model.id };
        }
      } else {
        const errData = await response.json().catch(() => ({}));
        lastError = errData?.error?.message || response.statusText;
      }
    } catch (err) {
      clearTimeout(timeoutId);
      lastError = err.name === 'AbortError' ? 'Waktu request habis (timeout)' : err.message;
    }
  }

  console.warn('[Gemini Call Failed]', lastError);
  return {
    text: `${generateLocalAnswer(userPrompt, { currentUserName, financialSummary })}\n\n*(Catatan: Panggilan Google Gemini API gagal: ${lastError || 'Kendala koneksi'}. Pastikan API Key dibuat di Google AI Studio (aistudio.google.com/app/apikey). Jawaban di atas dijawab oleh AI Finansial bawaan).*`,
    modelId: activeModelId
  };
}

export async function verifyGeminiApiKey(rawKey) {
  const cleanKey = (rawKey || '').trim();
  let lastError = '';

  for (const model of GEMINI_MODELS) {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
    try {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model.id}:generateContent?key=${cleanKey}`,
        {
          signal: controller.signal,
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ contents: [{ role: 'user', parts: [{ text: 'ping' }] }] })
        }
      );
      clearTimeout(timeoutId);
      if (res.ok) {
        return { ok: true, model };
      }
      const err = await res.json().catch(() => ({}));
      lastError = err?.error?.message || `Kode respon Google: ${res.statusText}`;
    } catch (err) {
      clearTimeout(timeoutId);
      lastError = err.name === 'AbortError' ? 'Waktu verifikasi habis (timeout)' : err.message;
    }
  }

  return { ok: false, error: lastError };
}
