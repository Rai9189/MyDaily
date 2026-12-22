// src/app/context/AuthContext.tsx
import { createContext, useContext, useEffect, useState, useRef, ReactNode } from 'react';
import { supabase, handleSupabaseError } from '../../lib/supabase';
import { withErrorHandling, withErrorHandlingNoData } from '../../lib/errorHandler';
import { disablePush } from '../../lib/push';
import { isAuthRetryableFetchError, type Session } from '@supabase/supabase-js';
import { User } from '../types';

interface AuthContextType {
  user: User | null;
  session: Session | null;
  loading: boolean;
  profileLoading: boolean;
  reconnecting: boolean;
  error: string | null;
  signUp: (email: string, password: string, name: string) => Promise<{ success: boolean; error: string | null }>;
  signIn: (email: string, password: string) => Promise<{ success: boolean; error: string | null }>;
  signOut: () => Promise<void>;
  resetPassword: (email: string) => Promise<{ success: boolean; error: string | null }>;
  updateProfile: (updates: Partial<User>) => Promise<{ success: boolean; error: string | null }>;
  savePin: (pin: string, pinType: 'pin4' | 'pin6' | 'password') => Promise<{ success: boolean; error: string | null }>;
  verifyPin: (pin: string) => Promise<{ success: boolean; locked?: boolean; lockedUntil?: string; error: string | null }>;
  verifyPassword: (password: string) => Promise<{ success: boolean; error: string | null }>;
  hasPin: () => boolean;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

// ✅ SHA-256 hash — one-way, tidak bisa di-reverse
async function hashPin(pin: string): Promise<string> {
  const encoder = new TextEncoder();
  const data = encoder.encode(pin);
  const hashBuffer = await crypto.subtle.digest('SHA-256', data);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map(b => b.toString(16).padStart(2, '0')).join('');
}

// ✅ Catat activity log ke database
async function logActivity(
  userId: string,
  action: string,
  metadata?: Record<string, unknown>
) {
  try {
    await supabase.from('activity_logs').insert({
      user_id: userId,
      action,
      metadata: metadata ?? null,
    });
  } catch {
    // Log gagal tidak boleh break flow utama
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);
  const [profileLoading, setProfileLoading] = useState(false);
  const [reconnecting, setReconnecting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const initialized = useRef(false);
  const isSigningUp = useRef(false);
  const lastFetchedUserId = useRef<string | null>(null);

  const fetchUserProfile = async (userId: string, retries = 3): Promise<User | null> => {
    for (let attempt = 1; attempt <= retries; attempt++) {
      try {
        const { data, error } = await supabase
          .from('users')
          .select('id, name, email, avatar, pin_type, pin_length, pin_attempts, pin_locked_until, has_pin, created_at, updated_at')
          .eq('id', userId)
          .single();

        if (error) {
          console.error(`fetchUserProfile attempt ${attempt} error:`, error);
          if (attempt === retries) return null;
          await new Promise(res => setTimeout(res, 1000 * attempt));
          continue;
        }

        return data as User;
      } catch (err) {
        console.error(`fetchUserProfile attempt ${attempt} network error:`, err);
        if (attempt === retries) return null;
        await new Promise(res => setTimeout(res, 1000 * attempt));
      }
    }
    return null;
  };

  useEffect(() => {
    let isMounted = true;

    const initAuth = async () => {
      try {
        // An expired access token is refreshed here. If the network isn't up yet
        // (tab restored after a long idle), supabase keeps the session stored but
        // returns null + a retryable error. Keep waiting instead of showing the login page:
        // the user is still signed in. supabase replays a failed refresh for 60 s before it
        // asks the server again, so recovery can take that long (a reload skips the wait).
        let { data: { session: initialSession }, error: sessionError } = await supabase.auth.getSession();
        while (sessionError && isAuthRetryableFetchError(sessionError)) {
          setReconnecting(true);
          await new Promise(res => setTimeout(res, 3000));
          if (!isMounted) return;
          ({ data: { session: initialSession }, error: sessionError } = await supabase.auth.getSession());
        }

        if (!isMounted) return;
        setReconnecting(false);

        if (!initialSession) {
          // Only wipe storage on a clean "no session"; on an error the stored
          // refresh token may still be valid (supabase removes dead sessions itself).
          if (!sessionError) {
            Object.keys(localStorage).forEach(key => {
              if (key.startsWith('sb-')) localStorage.removeItem(key);
            });
          }
          sessionStorage.removeItem('pinUnlocked');
          setUser(null);
          setSession(null);
        } else {
          setSession(initialSession);
          setProfileLoading(true);

          const profile = await fetchUserProfile(initialSession.user.id);
          if (!isMounted) return;

          lastFetchedUserId.current = initialSession.user.id;
          setUser(profile);
          setProfileLoading(false);
        }
      } catch (err) {
        console.error('initAuth error:', err);
        if (isMounted) setProfileLoading(false);
      } finally {
        if (isMounted) {
          initialized.current = true;
          setLoading(false);
        }
      }
    };

    initAuth();

    const { data: { subscription } } = supabase.auth.onAuthStateChange(
      async (_event, session) => {
        if (!isMounted) return;
        if (!initialized.current) return;

        if (_event === 'TOKEN_REFRESHED') {
          setSession(prev =>
            prev?.access_token === session?.access_token ? prev : session
          );
          return;
        }

        if (_event === 'SIGNED_OUT' || !session) {
          lastFetchedUserId.current = null;
          setUser(null);
          setSession(null);
          return;
        }

        if (_event === 'SIGNED_IN') {
          if (isSigningUp.current) return;

          if (lastFetchedUserId.current === session.user.id) {
            setSession(prev =>
              prev?.access_token === session?.access_token ? prev : session
            );
            return;
          }

          setSession(session);
          setProfileLoading(true);
          const profile = await fetchUserProfile(session.user.id);
          if (!isMounted) return;

          lastFetchedUserId.current = session.user.id;
          setUser(profile);
          setProfileLoading(false);
        }
      }
    );

    return () => {
      isMounted = false;
      subscription.unsubscribe();
    };
  }, []);

  const signUp = async (email: string, password: string, name: string) => {
    try {
      setError(null);
      isSigningUp.current = true;

      const { data: authData, error: authError } = await supabase.auth.signUp({ email, password });
      if (authError) throw authError;
      if (!authData.user) throw new Error('User creation failed');

      const { error: profileError } = await supabase
        .rpc('create_user_profile', {
          user_id: authData.user.id,
          user_name: name,
          user_email: email,
        });

      if (profileError) throw profileError;

      const profile = await fetchUserProfile(authData.user.id);
      lastFetchedUserId.current = authData.user.id;
      setUser(profile);
      setSession(authData.session);

      return { success: true, error: null };
    } catch (err) {
      const errorMessage = handleSupabaseError(err);
      setError(errorMessage);
      return { success: false, error: errorMessage };
    } finally {
      isSigningUp.current = false;
    }
  };

  const signIn = async (email: string, password: string) => {
    setError(null);
    return withErrorHandling<any>(
      () => supabase.auth.signInWithPassword({ email, password }),
      { setError, context: 'signin' }
    ).then(async result => {
      if (result.success && result.data?.user) {
        // ✅ Log activity login berhasil
        await logActivity(result.data.user.id, 'login', {
          email: result.data.user.email,
          timestamp: new Date().toISOString(),
        });
      }
      return { success: result.success, error: result.error };
    });
  };

  const signOut = async () => {
    try {
      setError(null);

      // ✅ Log activity logout sebelum session dihapus
      if (user) {
        await logActivity(user.id, 'logout', {
          timestamp: new Date().toISOString(),
        });
      }

      // Stop notifications for this device before the session (and RLS access) is gone
      await disablePush().catch(() => {});

      // This device only: the default scope also signs out the user's other devices
      await supabase.auth.signOut({ scope: 'local' });

      sessionStorage.removeItem('pinUnlocked');
      sessionStorage.removeItem('pinAttempts');
      sessionStorage.removeItem('pinLockUntil');

      Object.keys(localStorage).forEach(key => {
        if (key.startsWith('sb-')) localStorage.removeItem(key);
      });

      lastFetchedUserId.current = null;
      setUser(null);
      setSession(null);
    } catch (err) {
      setError(handleSupabaseError(err));
    }
  };

  const resetPassword = async (email: string) => {
    setError(null);
    const appUrl = import.meta.env.VITE_APP_URL || window.location.origin;
    const redirectTo = `${appUrl}/reset-password`;

    return withErrorHandlingNoData(
      () => supabase.auth.resetPasswordForEmail(email, { redirectTo }),
      { setError }
    );
  };

  const updateProfile = async (updates: Partial<User>) => {
    setError(null);
    if (!user) {
      const msg = 'No user logged in';
      setError(msg);
      return { success: false, error: msg };
    }

    return withErrorHandlingNoData(
      () => supabase.from('users').update(updates).eq('id', user.id),
      { setError }
    ).then(result => {
      if (result.success) setUser({ ...user, ...updates });
      return result;
    });
  };

  const savePin = async (pin: string, pinType: 'pin4' | 'pin6' | 'password') => {
    try {
      setError(null);
      if (!user) throw new Error('No user logged in');

      const pinHash = await hashPin(pin);
      const dbPinType = pinType === 'password' ? 'password' : 'numeric';
      const pinLength = pinType === 'pin6' ? 6 : pinType === 'pin4' ? 4 : null;

      const { error } = await supabase.rpc('set_pin', {
        p_pin_hash: pinHash,
        p_pin_type: dbPinType,
        p_pin_length: pinLength,
      });

      if (error) throw error;

      setUser(prev => prev ? {
        ...prev,
        has_pin: true,
        pin_type: dbPinType,
        pin_length: pinLength,
        pin_attempts: 0,
        pin_locked_until: null,
      } : prev);

      sessionStorage.setItem('pinUnlocked', 'true');

      await logActivity(user.id, 'pin_updated', {
        pin_type: pinType,
        timestamp: new Date().toISOString(),
      });

      return { success: true, error: null };
    } catch (err) {
      const errorMessage = handleSupabaseError(err);
      setError(errorMessage);
      return { success: false, error: errorMessage };
    }
  };

  const verifyPin = async (pin: string) => {
    try {
      setError(null);

      const { data: { session: currentSession } } = await supabase.auth.getSession();
      if (!currentSession?.user) throw new Error('No active session');

      // Attempts and lockout are enforced by the verify_pin RPC
      const { data, error } = await supabase.rpc('verify_pin', { p_pin_hash: await hashPin(pin) });
      if (error) throw error;
      if (data.no_pin) return { success: false, error: 'PIN not set up yet' };

      if (data.success) {
        setUser(prev => prev ? { ...prev, pin_attempts: 0, pin_locked_until: null } : prev);

        sessionStorage.setItem('pinUnlocked', 'true');

        await logActivity(currentSession.user.id, 'pin_unlocked', {
          timestamp: new Date().toISOString(),
        });

        return { success: true, error: null };
      }

      // attempts is missing when the app was already locked
      if (data.attempts !== undefined) {
        setUser(prev => prev ? {
          ...prev,
          pin_attempts: data.attempts,
          pin_locked_until: data.locked_until,
        } : prev);

        await logActivity(currentSession.user.id, data.locked ? 'pin_locked' : 'pin_failed', {
          attempts: data.attempts,
          locked_until: data.locked_until,
          timestamp: new Date().toISOString(),
        });
      }

      if (data.locked) {
        return {
          success: false,
          locked: true,
          lockedUntil: data.locked_until as string,
          error: 'Too many failed attempts.',
        };
      }

      return {
        success: false,
        error: `Wrong PIN! ${data.attempts_left} attempts remaining before lockout.`,
      };
    } catch (err) {
      const errorMessage = handleSupabaseError(err);
      return { success: false, error: errorMessage };
    }
  };

  // Re-authenticates the current user (e.g. before resetting a forgotten PIN)
  const verifyPassword = async (password: string) => {
    const email = session?.user.email;
    if (!email) return { success: false, error: 'No user logged in' };
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) return { success: false, error: 'Incorrect password.' };
    return { success: true, error: null };
  };

  const hasPin = () => user?.has_pin === true;

  const value = {
    user, session, loading, profileLoading, reconnecting, error,
    signUp, signIn, signOut, resetPassword,
    updateProfile, savePin, verifyPin, verifyPassword, hasPin,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used within AuthProvider');
  return context;
}