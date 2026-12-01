import React, { useState, useEffect, useMemo, useRef } from 'react';
import { useAppContext } from '../context/AppContext';
import { useAuth } from '../context/AuthContext';
import { computeFinancialSummary } from '../utils/financeMetrics';
import {
  GEMINI_MODELS,
  callGeminiApi,
  generateLocalAnswer,
  verifyGeminiApiKey
} from '../services/aiAssistantEngine';
import {
  Bot,
  Sparkles,
  Send,
  Key,
  Trash2,
  Copy,
  Check,
  AlertTriangle,
  RefreshCw,
  ExternalLink,
  Zap
} from 'lucide-react';

const QUICK_PROMPTS = [
  { label: '📊 Arus Kas & Laba', prompt: 'Bagaimana analisis arus kas dan posisi laba bersih perusahaan saat ini?' },
  { label: '💳 Piutang Belum Lunas', prompt: 'Berapa total piutang dan siapa saja pelanggan yang belum melunasi faktur?' },
  { label: '🏢 Tagihan Vendor', prompt: 'Apakah ada tagihan utang supplier atau PO yang belum dibayar?' },
  { label: '💰 Cek Saldo Bank', prompt: 'Berapa total saldo kas & rekening bank saat ini?' },
  { label: '💡 Saran Efisiensi Biaya', prompt: 'Berikan saran efisiensi dan penghematan biaya operasional pabrik berdasarkan data terkini.' },
  { label: '❓ Cara Buat Faktur', prompt: 'Bagaimana cara membuat faktur penjualan baru di aplikasi ini?' }
];

const formatTimestamp = () =>
  new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });

const buildWelcomeText = (name) =>
  `Halo ${name}! 👋 Saya AI Asisten Finansial Asia Plastik.\n\nSaya terhubung langsung secara real-time dengan seluruh pembukuan Anda: rekening bank, faktur penjualan, tagihan pembelian bahan baku, serta pengeluaran pabrik.\n\nAda yang bisa saya bantu atau analisis hari ini? Anda bisa langsung mengetik pertanyaan atau memilih salah satu tombol cepat di bawah!`;

export default function AiAsisten() {
  const {
    bankAccounts = [],
    salesDocs = [],
    purchaseDocs = [],
    expenses = [],
    products = [],
    vendors = [],
    personalNotes = [],
    notify
  } = useAppContext();
  const { user } = useAuth();

  const currentUserName = useMemo(() => {
    return user?.displayName || user?.name || (user?.email ? user.email.split('@')[0] : 'Rekan Finansial');
  }, [user]);

  const [apiKey, setApiKey] = useState(() => {
    return localStorage.getItem('asia_plastic_gemini_key') || import.meta.env.VITE_GEMINI_API_KEY || '';
  });
  const [activeModelId, setActiveModelId] = useState(() => {
    return localStorage.getItem('asia_plastic_gemini_model') || GEMINI_MODELS[0].id;
  });
  const activeModelLabel = useMemo(() => {
    return GEMINI_MODELS.find((m) => m.id === activeModelId)?.label || GEMINI_MODELS[0].label;
  }, [activeModelId]);

  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [tempApiKey, setTempApiKey] = useState(apiKey);
  const [isTestingKey, setIsTestingKey] = useState(false);
  const [testKeyError, setTestKeyError] = useState('');
  const [copiedIndex, setCopiedIndex] = useState(null);

  const [messages, setMessages] = useState(() => {
    try {
      const saved = sessionStorage.getItem('ap_ai_chat_history');
      if (saved) return JSON.parse(saved);
    } catch {}
    return [
      {
        id: 'msg-0',
        role: 'assistant',
        text: buildWelcomeText(currentUserName),
        timestamp: formatTimestamp()
      }
    ];
  });

  useEffect(() => {
    setMessages((prev) => {
      if (prev.length === 1 && prev[0].id === 'msg-0') {
        return [{ ...prev[0], text: buildWelcomeText(currentUserName) }];
      }
      return prev;
    });
  }, [currentUserName]);

  const [input, setInput] = useState('');
  const [isThinking, setIsThinking] = useState(false);
  const chatBottomRef = useRef(null);

  useEffect(() => {
    chatBottomRef.current?.scrollIntoView({ behavior: 'smooth' });
    try {
      sessionStorage.setItem('ap_ai_chat_history', JSON.stringify(messages));
    } catch {}
  }, [messages, isThinking]);

  const financialSummary = useMemo(
    () =>
      computeFinancialSummary({
        bankAccounts,
        salesDocs,
        purchaseDocs,
        expenses,
        products,
        vendors,
        personalNotes
      }),
    [bankAccounts, salesDocs, purchaseDocs, expenses, products, vendors, personalNotes]
  );

  const openKeySettings = () => {
    setTempApiKey(apiKey);
    setTestKeyError('');
    setIsSettingsOpen(true);
  };

  const handleSend = async (textToSend) => {
    const prompt = (textToSend || input).trim();
    if (!prompt || isThinking) return;

    setInput('');
    const userMessage = {
      id: `msg-${Date.now()}`,
      role: 'user',
      text: prompt,
      timestamp: formatTimestamp()
    };

    setMessages((prev) => [...prev, userMessage]);
    setIsThinking(true);

    try {
      const result = await callGeminiApi({
        apiKey,
        activeModelId,
        userPrompt: prompt,
        messages,
        currentUserName,
        financialSummary
      });

      if (result.modelId && result.modelId !== activeModelId) {
        setActiveModelId(result.modelId);
        localStorage.setItem('asia_plastic_gemini_model', result.modelId);
      }

      setMessages((prev) => [
        ...prev,
        {
          id: `msg-${Date.now() + 1}`,
          role: 'assistant',
          text: result.text,
          timestamp: formatTimestamp()
        }
      ]);
    } catch {
      setMessages((prev) => [
        ...prev,
        {
          id: `msg-${Date.now() + 1}`,
          role: 'assistant',
          text: generateLocalAnswer(prompt, { currentUserName, financialSummary }),
          timestamp: formatTimestamp()
        }
      ]);
    } finally {
      setIsThinking(false);
    }
  };

  const handleCopy = (text, idx) => {
    navigator.clipboard.writeText(text);
    setCopiedIndex(idx);
    notify('Jawaban disalin ke clipboard.');
    setTimeout(() => setCopiedIndex(null), 2000);
  };

  const handleClearChat = () => {
    setMessages([
      {
        id: 'msg-reset',
        role: 'assistant',
        text: 'Riwayat percakapan telah dibersihkan. Silakan tanyakan hal lain terkait laporan finansial Asia Plastik!',
        timestamp: formatTimestamp()
      }
    ]);
    sessionStorage.removeItem('ap_ai_chat_history');
    notify('Percakapan telah di-reset.');
  };

  const handleSaveApiKey = async () => {
    const clean = tempApiKey.trim();
    if (!clean) {
      setApiKey('');
      localStorage.removeItem('asia_plastic_gemini_key');
      localStorage.removeItem('asia_plastic_gemini_model');
      setIsSettingsOpen(false);
      setTestKeyError('');
      notify('API Key dihapus. Beralih ke AI Finansial bawaan.');
      return;
    }

    setIsTestingKey(true);
    setTestKeyError('');
    const result = await verifyGeminiApiKey(clean);

    if (result.ok) {
      setApiKey(clean);
      setActiveModelId(result.model.id);
      localStorage.setItem('asia_plastic_gemini_key', clean);
      localStorage.setItem('asia_plastic_gemini_model', result.model.id);
      setIsSettingsOpen(false);
      notify(`API Key valid! Terhubung ke ${result.model.label}.`);
    } else {
      setTestKeyError(
        `Koneksi key gagal: ${result.error}. Pastikan key dibuat melalui Google AI Studio (aistudio.google.com/app/apikey).`
      );
    }
    setIsTestingKey(false);
  };

  return (
    <div className="space-y-5 pb-8 max-w-6xl mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-2 border-b border-slate-100">
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-950">AI Asisten Finansial</h1>
            <span
              className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold ${
                apiKey
                  ? 'bg-indigo-50 text-indigo-700 border border-indigo-200'
                  : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
              }`}
            >
              <Sparkles className="h-3 w-3" />
              <span>{apiKey ? `${activeModelLabel} Aktif` : 'AI Finansial Aktif'}</span>
            </span>
          </div>
          <p className="mt-1 text-xs text-slate-500">
            CFO Virtual terhubung langsung ke data kas, penjualan, utang, dan pengeluaran Asia Plastik
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={openKeySettings}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors shadow-2xs cursor-pointer"
          >
            <Key className="h-3.5 w-3.5 text-blue-600" />
            <span>{apiKey ? 'Ubah Gemini Key' : 'Pasang Gemini API Key'}</span>
          </button>

          <button
            type="button"
            onClick={handleClearChat}
            className="p-2 rounded-xl border border-slate-200 bg-white text-slate-400 hover:text-rose-600 hover:bg-slate-50 transition-colors cursor-pointer"
            title="Bersihkan Percakapan"
          >
            <Trash2 className="h-4 w-4" />
          </button>
        </div>
      </div>

      {!apiKey && (
        <div className="p-3.5 rounded-2xl bg-gradient-to-r from-blue-50 via-indigo-50 to-sky-50 border border-blue-200/80 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-2xs">
          <div className="flex items-center gap-3">
            <div className="h-9 w-9 rounded-xl bg-blue-600 text-white flex items-center justify-center shrink-0 shadow-sm">
              <Sparkles className="h-4 w-4" />
            </div>
            <div>
              <p className="text-xs font-bold text-slate-800">
                Aktifkan AI Generatif Interaktif (Google Gemini Flash)
              </p>
              <p className="text-[11px] text-slate-500">
                Hubungkan API Key gratis dari Google AI Studio untuk percakapan bebas tanpa batas, analisis strategi, dan draf surat resmi.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={openKeySettings}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700 transition-colors shadow-2xs shrink-0 cursor-pointer"
          >
            <Key className="h-3.5 w-3.5" />
            <span>Pasang Key Gratis</span>
          </button>
        </div>
      )}

      <div className="rounded-3xl border border-slate-200/90 bg-white shadow-sm flex flex-col h-[640px] overflow-hidden">
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-4 bg-slate-50/40">
          {messages.map((m, idx) => {
            const isUser = m.role === 'user';
            return (
              <div key={m.id || idx} className={`flex gap-3 ${isUser ? 'justify-end' : 'justify-start'} animate-fade-in`}>
                {!isUser && (
                  <div className="flex h-9 w-9 items-center justify-center rounded-2xl bg-blue-600 text-white shadow-sm shrink-0 mt-0.5">
                    <Bot className="h-5 w-5" />
                  </div>
                )}

                <div
                  className={`group relative max-w-2xl rounded-2xl p-4 text-xs sm:text-[13px] leading-relaxed shadow-2xs ${
                    isUser
                      ? 'bg-blue-600 text-white font-medium rounded-tr-xs'
                      : 'bg-white text-slate-800 border border-slate-100 rounded-tl-xs'
                  }`}
                >
                  <div className="whitespace-pre-wrap">{m.text}</div>

                  <div
                    className={`mt-2 flex items-center justify-between text-[10px] pt-1 border-t ${
                      isUser ? 'border-blue-500/50 text-blue-100' : 'border-slate-100 text-slate-400'
                    }`}
                  >
                    <span>{m.timestamp || 'Hari ini'}</span>
                    {!isUser && (
                      <button
                        type="button"
                        onClick={() => handleCopy(m.text, idx)}
                        className="opacity-0 group-hover:opacity-100 transition-opacity flex items-center gap-1 hover:text-blue-600 text-[10px] font-semibold cursor-pointer"
                      >
                        {copiedIndex === idx ? <Check className="h-3 w-3 text-emerald-600" /> : <Copy className="h-3 w-3" />}
                        <span>{copiedIndex === idx ? 'Tersalin' : 'Salin'}</span>
                      </button>
                    )}
                  </div>
                </div>

                {isUser && (
                  <div className="flex h-9 w-9 items-center justify-center rounded-2xl bg-slate-800 text-white shadow-sm shrink-0 mt-0.5 text-xs font-bold">
                    {(currentUserName || 'U')[0].toUpperCase()}
                  </div>
                )}
              </div>
            );
          })}

          {isThinking && (
            <div className="flex gap-3 justify-start items-center animate-fade-in">
              <div className="flex h-9 w-9 items-center justify-center rounded-2xl bg-blue-600 text-white shadow-sm shrink-0">
                <Bot className="h-5 w-5" />
              </div>
              <div className="bg-white border border-slate-200 rounded-2xl px-4 py-3 text-xs text-slate-600 flex items-center gap-2 shadow-2xs">
                <RefreshCw className="h-3.5 w-3.5 animate-spin text-blue-600" />
                <span>AI sedang menganalisis data finansial...</span>
              </div>
            </div>
          )}

          <div ref={chatBottomRef} />
        </div>

        <div className="px-4 py-2 bg-white border-t border-slate-100 flex items-center gap-2 overflow-x-auto no-scrollbar">
          <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider shrink-0 flex items-center gap-1">
            <Zap className="h-3 w-3 text-amber-500" /> Cepat:
          </span>
          {QUICK_PROMPTS.map((qp, idx) => (
            <button
              key={idx}
              type="button"
              disabled={isThinking}
              onClick={() => handleSend(qp.prompt)}
              className="shrink-0 rounded-full border border-slate-200 bg-slate-50/80 hover:bg-blue-50 hover:border-blue-200 hover:text-blue-700 px-3 py-1 text-[11px] font-medium text-slate-600 transition-colors cursor-pointer"
            >
              {qp.label}
            </button>
          ))}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleSend();
          }}
          className="p-4 bg-white border-t border-slate-100 flex items-center gap-2.5"
        >
          <input
            type="text"
            value={input}
            disabled={isThinking}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Tanyakan sesuatu ke AI (misal: 'halo', 'bagaimana cara buat faktur?', atau cek kas)..."
            className="flex-1 rounded-2xl border border-slate-200 bg-slate-50/80 px-4 py-3 text-xs text-slate-900 placeholder-slate-400 focus:outline-none focus:border-blue-500 focus:bg-white transition-all shadow-inner"
          />
          <button
            type="submit"
            disabled={!input.trim() || isThinking}
            className="flex h-11 w-11 items-center justify-center rounded-2xl bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-40 transition-all shadow-md shadow-blue-500/25 shrink-0 cursor-pointer"
          >
            <Send className="h-4 w-4" />
          </button>
        </form>
      </div>

      {isSettingsOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs" onClick={() => setIsSettingsOpen(false)} />
          <div className="relative z-10 w-full max-w-md rounded-3xl bg-white p-6 shadow-2xl border border-slate-100 animate-scale-in">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
                  <Sparkles className="h-4 w-4" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900">Koneksi Google Gemini API</h3>
                  <p className="text-[10px] text-slate-400">Aktifkan Generative AI penuh untuk tanya jawab bebas</p>
                </div>
              </div>
              <button
                onClick={() => setIsSettingsOpen(false)}
                className="text-slate-400 hover:text-slate-600 text-xs font-bold cursor-pointer"
              >
                ✕
              </button>
            </div>

            <div className="mt-4 space-y-3.5">
              <p className="text-xs text-slate-600 leading-relaxed">
                Anda dapat menghubungkan <strong>Google Gemini API Key</strong> (gratis dari Google AI Studio) agar AI dapat diajak berdiskusi tentang analisis strategi, draf surat penagihan, simulasi laba rugi, dan pertanyaan bebas lainnya.
              </p>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Gemini API Key</label>
                <input
                  type="password"
                  value={tempApiKey}
                  onChange={(e) => {
                    setTempApiKey(e.target.value);
                    setTestKeyError('');
                  }}
                  placeholder="AIzaSy..."
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-xs font-mono focus:border-blue-500 focus:outline-none"
                />
                <div className="mt-1.5 flex items-center justify-between text-[11px]">
                  <a
                    href="https://aistudio.google.com/app/apikey"
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-blue-600 font-semibold hover:underline"
                  >
                    <span>Dapatkan Key Gratis di Google AI Studio</span>
                    <ExternalLink className="h-3 w-3" />
                  </a>
                </div>
              </div>

              {testKeyError && (
                <div className="rounded-2xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-700 flex items-start gap-2">
                  <AlertTriangle className="h-4 w-4 shrink-0 text-rose-600 mt-0.5" />
                  <span className="leading-relaxed">{testKeyError}</span>
                </div>
              )}

              <div className="rounded-2xl border border-blue-100 bg-blue-50/60 p-3 text-xs text-blue-800 leading-relaxed">
                ℹ️ <strong>Tanpa API Key:</strong> AI tetap berfungsi menggunakan <strong>AI Finansial bawaan</strong> untuk menjawab panduan alur, serta menghitung saldo, piutang, utang, omset, dan laba rugi.
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  disabled={isTestingKey}
                  onClick={() => setIsSettingsOpen(false)}
                  className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50 cursor-pointer disabled:opacity-50"
                >
                  Batal
                </button>
                <button
                  type="button"
                  disabled={isTestingKey}
                  onClick={handleSaveApiKey}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700 shadow-xs cursor-pointer disabled:opacity-50"
                >
                  {isTestingKey ? (
                    <>
                      <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                      <span>Menguji Key...</span>
                    </>
                  ) : (
                    <span>Uji &amp; Simpan Key</span>
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
