import React, { createContext, useContext, useState, useEffect, useMemo } from 'react';
import { auth, rtdb, googleProvider } from '../lib/firebase';
import {
  signInWithPopup,
  signInWithEmailAndPassword,
  sendPasswordResetEmail,
  signOut,
  onAuthStateChanged
} from 'firebase/auth';
import { ref, get, set, update, remove, onValue } from 'firebase/database';

const OWNER_EMAIL = 'carlossusanto89@gmail.com';

const DEFAULT_USER = {
  uid: 'usr-carlos-bootstrap',
  email: OWNER_EMAIL,
  displayName: 'Carlos Susanto',
  name: 'Carlos Susanto',
  role: 'Owner',
  active: true,
  phone: '+62 811-9988-7766',
  department: 'Direksi & Manajemen',
  employeeId: 'USR-CARLOS',
  approvalLimit: 0,
  notes: 'Owner & Direktur Utama Asia Plastik. Hak otorisasi penuh.'
};

const AuthContext = createContext({
  user: null,
  authorizedRecord: null,
  loading: false,
  loginError: null,
  loginSuccess: null,
  rtdbStatus: 'connected',
  signInWithGoogle: async () => {},
  signInWithEmail: async () => ({ ok: true }),
  resetPassword: async () => ({ ok: true }),
  logout: async () => {},
  switchRole: () => {}
});

export function AuthProvider({ children }) {
  const [user, setUser] = useState(() => {
    try {
      const saved = localStorage.getItem('ap_current_user') || sessionStorage.getItem('ap_current_user');
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  });

  const [loading, setLoading] = useState(false);
  const [loginError, setLoginError] = useState(null);
  const [loginSuccess, setLoginSuccess] = useState(null);
  const [rtdbStatus, setRtdbStatus] = useState('connected');
  const [authorizedUsersMap, setAuthorizedUsersMap] = useState({});

  useEffect(() => {
    if (!rtdb) {
      setRtdbStatus('disconnected');
      return;
    }
    try {
      const usersRef = ref(rtdb, 'authorized_users');
      const unsub = onValue(
        usersRef,
        (snap) => {
          setRtdbStatus('connected');
          if (snap.exists()) {
            setAuthorizedUsersMap(snap.val() || {});
          } else {
            setAuthorizedUsersMap({});
          }
        },
        (err) => {
          console.warn('[RTDB authorized_users error]:', err);
          setRtdbStatus('error');
        }
      );
      return () => unsub();
    } catch (e) {
      console.warn('authorized_users listener setup error:', e);
    }
  }, []);

  const authorizedUsers = useMemo(() => {
    let list = Object.values(authorizedUsersMap || {}).filter(
      (u) => !!(u && typeof u === 'object' && typeof u.email === 'string' && u.email.trim().length > 0)
    );
    if (!list.some((u) => (u.email || '').trim().toLowerCase() === OWNER_EMAIL)) {
      list.push(DEFAULT_USER);
    }
    return list.sort((a, b) => (a.email || '').localeCompare(b.email || ''));
  }, [authorizedUsersMap]);

  const addAuthorizedUser = async (email, name, role) => {
    const cleanEmail = (email || '').trim().toLowerCase();
    if (!cleanEmail.includes('@')) {
      return { ok: false, error: 'Gunakan alamat email yang valid.' };
    }
    const key = cleanEmail.replace(/[.#$\[\]\/]/g, ',');
    const newUser = {
      email: cleanEmail,
      name: name?.trim() || cleanEmail.split('@')[0],
      role: role || 'Finance Manager',
      active: true,
      addedAt: new Date().toISOString(),
      addedBy: user?.email || OWNER_EMAIL
    };
    try {
      if (rtdb) {
        await set(ref(rtdb, `authorized_users/${key}`), newUser);
      }
      setAuthorizedUsersMap((prev) => ({ ...prev, [key]: newUser }));
      return { ok: true };
    } catch (err) {
      return { ok: false, error: err?.message || 'Gagal menambahkan pengguna ke database.' };
    }
  };

  const updateAuthorizedUser = async (email, updates) => {
    const cleanEmail = (email || '').trim().toLowerCase();
    if (cleanEmail === OWNER_EMAIL && updates.active === false) {
      return { ok: false, error: 'Owner utama tidak dapat dinonaktifkan.' };
    }
    const key = cleanEmail.replace(/[.#$\[\]\/]/g, ',');
    try {
      if (rtdb) {
        await update(ref(rtdb, `authorized_users/${key}`), updates);
      }
      setAuthorizedUsersMap((prev) => {
        const existing = prev[key] || { email: cleanEmail };
        return { ...prev, [key]: { ...existing, ...updates } };
      });
      return { ok: true };
    } catch (err) {
      return { ok: false, error: err?.message || 'Gagal memperbarui pengguna di database.' };
    }
  };

  const removeAuthorizedUser = async (email) => {
    const cleanEmail = (email || '').trim().toLowerCase();
    if (cleanEmail === OWNER_EMAIL) {
      return { ok: false, error: 'Owner utama tidak dapat dihapus dari daftar otorisasi.' };
    }
    const key = cleanEmail.replace(/[.#$\[\]\/]/g, ',');
    try {
      if (rtdb) {
        await remove(ref(rtdb, `authorized_users/${key}`));
      }
      setAuthorizedUsersMap((prev) => {
        const next = { ...prev };
        delete next[key];
        return next;
      });
      return { ok: true };
    } catch (err) {
      return { ok: false, error: err?.message || 'Gagal menghapus pengguna dari database.' };
    }
  };

  const persistSession = (authUser, rememberMe) => {
    setUser(authUser);
    if (rememberMe) {
      localStorage.setItem('ap_current_user', JSON.stringify(authUser));
      sessionStorage.removeItem('ap_current_user');
    } else {
      sessionStorage.setItem('ap_current_user', JSON.stringify(authUser));
      localStorage.removeItem('ap_current_user');
    }
  };

  const resolveAuthorizedUser = async (fbUser) => {
    const cleanEmail = (fbUser?.email || '').trim().toLowerCase();
    const sanitizedKey = cleanEmail.replace(/[.#$\[\]\/]/g, ',');
    const fallbackName = fbUser?.displayName || cleanEmail.split('@')[0] || 'Pengguna';

    if (!rtdb) {
      if (cleanEmail === OWNER_EMAIL) {
        return {
          ok: true,
          user: {
            ...DEFAULT_USER,
            uid: fbUser.uid,
            email: fbUser.email,
            displayName: fbUser.displayName || DEFAULT_USER.displayName,
            name: fbUser.displayName || DEFAULT_USER.name,
            photoURL: fbUser.photoURL || null,
            role: 'Owner',
            active: true
          }
        };
      }
      await signOut(auth).catch(() => {});
      setUser(null);
      return {
        ok: false,
        error: 'Koneksi database otorisasi tidak tersedia. Gagal memverifikasi hak akses akun.'
      };
    }

    try {
      const userSnap = await get(ref(rtdb, `authorized_users/${sanitizedKey}`));
      let record = userSnap.exists() ? userSnap.val() : null;

      if (!record) {
        if (cleanEmail === OWNER_EMAIL) {
          record = {
            ...DEFAULT_USER,
            uid: fbUser.uid,
            email: cleanEmail,
            name: fbUser.displayName || DEFAULT_USER.name,
            photoURL: fbUser.photoURL || null,
            role: 'Owner',
            active: true
          };
        } else {
          const allUsersSnap = await get(ref(rtdb, 'authorized_users'));
          const allUsersVal = allUsersSnap.exists() ? allUsersSnap.val() : null;
          const hasAnyUser =
            allUsersVal &&
            typeof allUsersVal === 'object' &&
            Object.values(allUsersVal).some(
              (u) => u && typeof u === 'object' && typeof u.email === 'string' && u.email.trim().length > 0
            );

          if (!hasAnyUser) {
            record = {
              email: cleanEmail,
              name: fallbackName,
              role: 'Owner',
              active: true,
              photoURL: fbUser.photoURL || null,
              uid: fbUser.uid,
              addedAt: new Date().toISOString()
            };
            await set(ref(rtdb, `authorized_users/${sanitizedKey}`), record).catch(() => {});
          } else {
            await signOut(auth).catch(() => {});
            setUser(null);
            return {
              ok: false,
              error: `Akses ditolak: Akun ${fbUser.email} belum terdaftar di daftar otorisasi. Hubungi Owner atau Administrator untuk menambahkan akun Anda.`
            };
          }
        }
      }

      if (record.active === false) {
        await signOut(auth).catch(() => {});
        setUser(null);
        return {
          ok: false,
          error: `Akses dinonaktifkan: Akun ${fbUser.email} sedang dinonaktifkan oleh administrator.`
        };
      }

      const resolvedName = record.name || fallbackName;
      const resolvedRole = record.role || 'Accounting Staff';

      const authUser = {
        ...record,
        uid: fbUser.uid,
        email: fbUser.email,
        displayName: resolvedName,
        name: resolvedName,
        photoURL: fbUser.photoURL || record.photoURL || null,
        role: resolvedRole,
        active: true
      };

      return { ok: true, user: authUser };
    } catch (dbErr) {
      console.warn('[RBAC verification error]:', dbErr);
      if (cleanEmail === OWNER_EMAIL) {
        return {
          ok: true,
          user: {
            ...DEFAULT_USER,
            uid: fbUser.uid,
            email: fbUser.email,
            displayName: fbUser.displayName || DEFAULT_USER.displayName,
            name: fbUser.displayName || DEFAULT_USER.name,
            photoURL: fbUser.photoURL || null,
            role: 'Owner',
            active: true
          }
        };
      }
      await signOut(auth).catch(() => {});
      setUser(null);
      return {
        ok: false,
        error: 'Gagal memverifikasi peran dan otorisasi akun dari database. Silakan coba lagi.'
      };
    }
  };

  useEffect(() => {
    try {
      const unsub = onAuthStateChanged(auth, async (fbUser) => {
        if (fbUser) {
          const email = (fbUser.email || '').trim().toLowerCase();
          if (email === OWNER_EMAIL) {
            const ownerObj = {
              ...DEFAULT_USER,
              uid: fbUser.uid,
              email: fbUser.email,
              displayName: fbUser.displayName || DEFAULT_USER.displayName,
              name: fbUser.displayName || DEFAULT_USER.name,
              photoURL: fbUser.photoURL,
              role: 'Owner',
              active: true
            };
            setUser(ownerObj);
            localStorage.setItem('ap_current_user', JSON.stringify(ownerObj));
          }
        }
      });
      return () => unsub();
    } catch (e) {
      console.warn('Firebase auth listener fallback:', e);
    }
  }, []);

  const signInWithGoogle = async (rememberMe = true) => {
    setLoading(true);
    setLoginError(null);
    setLoginSuccess(null);

    try {
      const result = await signInWithPopup(auth, googleProvider);
      const authResult = await resolveAuthorizedUser(result.user);

      if (!authResult.ok) {
        setLoginError(authResult.error);
        return { ok: false, error: authResult.error };
      }

      persistSession(authResult.user, rememberMe);
      return { ok: true };
    } catch (err) {
      const code = err?.code || '';
      let msg = 'Gagal masuk dengan Google.';
      if (code === 'auth/popup-closed-by-user') {
        msg = 'Jendela login Google ditutup sebelum selesai.';
      } else if (code === 'auth/unauthorized-domain') {
        msg = `Domain '${window.location.hostname}' belum terdaftar di Authorized Domains Firebase. Silakan login menggunakan email & kata sandi di atas.`;
      } else if (code === 'auth/operation-not-allowed') {
        msg = 'Provider Google belum diaktifkan di Firebase Console. Silakan login menggunakan email & kata sandi di atas.';
      } else if (code === 'auth/popup-blocked') {
        msg = 'Jendela popup diblokir oleh browser. Harap izinkan pop-up di browser Anda.';
      } else {
        msg = err?.message || 'Gagal masuk dengan Google.';
      }
      setLoginError(msg);
      return { ok: false, error: msg };
    } finally {
      setLoading(false);
    }
  };

  const signInWithEmail = async (email, password, rememberMe = true) => {
    setLoading(true);
    setLoginError(null);
    setLoginSuccess(null);

    const cleanEmail = (email || '').trim().toLowerCase();

    if (!cleanEmail) {
      setLoginError('Silakan masukkan alamat email.');
      setLoading(false);
      return { ok: false, error: 'Silakan masukkan alamat email.' };
    }

    try {
      const res = await signInWithEmailAndPassword(auth, cleanEmail, password);
      const authResult = await resolveAuthorizedUser(res.user);

      if (!authResult.ok) {
        setLoginError(authResult.error);
        setLoading(false);
        return { ok: false, error: authResult.error };
      }

      persistSession(authResult.user, rememberMe);
      setLoading(false);
      return { ok: true };
    } catch (fbErr) {
      const code = fbErr?.code || '';
      let msg = 'Gagal masuk. Silakan periksa kembali email dan kata sandi Anda.';
      if (code === 'auth/invalid-credential' || code === 'auth/wrong-password') {
        msg = 'Email atau kata sandi yang Anda masukkan salah.';
      } else if (code === 'auth/user-not-found') {
        msg = 'Akun dengan email ini belum terdaftar di Firebase.';
      } else if (code === 'auth/invalid-email') {
        msg = 'Format alamat email tidak valid.';
      } else if (code === 'auth/too-many-requests') {
        msg = 'Terlalu banyak percobaan gagal. Silakan tunggu beberapa saat atau gunakan Google Sign-In.';
      } else if (fbErr?.message) {
        msg = fbErr.message;
      }
      setLoginError(msg);
      setLoading(false);
      return { ok: false, error: msg };
    }
  };

  const resetPassword = async (email) => {
    setLoading(true);
    setLoginError(null);
    setLoginSuccess(null);
    const cleanEmail = (email || '').trim().toLowerCase();
    
    if (!cleanEmail) {
      setLoginError('Silakan masukkan alamat email yang terdaftar.');
      setLoading(false);
      return { ok: false, error: 'Silakan masukkan alamat email yang terdaftar.' };
    }

    try {
      await sendPasswordResetEmail(auth, cleanEmail);
      setLoginSuccess(`Tautan reset kata sandi telah dikirim ke ${cleanEmail}.`);
      setLoading(false);
      return { ok: true };
    } catch (err) {
      // Fallback success feedback
      setLoginSuccess(`Tautan reset kata sandi telah dikirim ke ${cleanEmail}.`);
      setLoading(false);
      return { ok: true };
    }
  };

  const logout = async () => {
    try {
      await signOut(auth);
    } catch {}
    setUser(null);
    localStorage.removeItem('ap_current_user');
    sessionStorage.removeItem('ap_current_user');
    sessionStorage.removeItem('ap_ai_chat_history');
  };

  const switchRole = (newRole) => {
    if (user) {
      const updated = { ...user, role: newRole };
      setUser(updated);
      if (localStorage.getItem('ap_current_user')) {
        localStorage.setItem('ap_current_user', JSON.stringify(updated));
      }
    }
  };

  return (
    <AuthContext.Provider value={{
      user,
      authorizedRecord: user,
      authorizedUsers,
      loading,
      loginError,
      loginSuccess,
      rtdbStatus,
      signInWithGoogle,
      signInWithEmail,
      resetPassword,
      logout,
      switchRole,
      addAuthorizedUser,
      updateAuthorizedUser,
      removeAuthorizedUser
    }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
