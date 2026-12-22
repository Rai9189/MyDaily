// src/lib/supabase.ts
import { createClient } from '@supabase/supabase-js';

// Get environment variables
const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

// Validate environment variables
if (!supabaseUrl || !supabaseAnonKey) {
  throw new Error(
    'Missing Supabase environment variables. ' +
    'Please check your .env file and ensure VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY are set.'
  );
}

// Create Supabase client
export const supabase = createClient(supabaseUrl, supabaseAnonKey, {
  auth: {
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: true,
  },
});

// SECURITY: /reset-password must only accept a session opened from a recovery email link.
// PASSWORD_RECOVERY fires once while the client reads the link from the URL, before the
// page mounts, so it is recorded here. Kept in memory only: a reload needs a new link.
let passwordRecoveryActive = false;
export const isPasswordRecovery = () => passwordRecoveryActive;
supabase.auth.onAuthStateChange((event) => {
  if (event === 'PASSWORD_RECOVERY') passwordRecoveryActive = true;
  if (event === 'SIGNED_OUT') passwordRecoveryActive = false;
});

// Export types for TypeScript
export type { User, Session } from '@supabase/supabase-js';

// ============================================
// SECURITY: Obscure error messages
// Pesan error dari Supabase bisa mengungkap info sensitif
// (misal: "User not found" → attacker tahu email tidak terdaftar)
// Semua error auth disamarkan menjadi pesan generik.
// ============================================

// Daftar pesan Supabase yang perlu disamarkan
const OBSCURE_AUTH_ERRORS = [
  'invalid login credentials',
  'invalid password',
  'user not found',
  'email not confirmed',
  'invalid email or password',
  'no user found with that email',
  'wrong password',
  'password is incorrect',
  'invalid credentials',
  'email already in use',         // Jangan beri tahu email sudah terdaftar
  'user already registered',
  'email address is already registered',
];

const GENERIC_AUTH_ERROR = 'Invalid email or password.';
const GENERIC_SIGNUP_ERROR = 'Registration failed. Please try again.';

export function handleSupabaseError(error: unknown, context: 'signin' | 'signup' | 'general' = 'general'): string {
  if (!error || typeof error !== 'object' || !('message' in error)) {
    return 'An unknown error occurred';
  }

  const message = (error as { message: string }).message.toLowerCase();

  // Samarkan semua error autentikasi yang sensitif
  const isAuthError = OBSCURE_AUTH_ERRORS.some(pattern => message.includes(pattern));
  if (isAuthError) {
    if (context === 'signup') return GENERIC_SIGNUP_ERROR;
    return GENERIC_AUTH_ERROR;
  }

  // Error jaringan / server
  if (message.includes('fetch') || message.includes('network') || message.includes('timeout')) {
    return 'Connection error. Please check your internet and try again.';
  }

  // Error rate limit dari Supabase server-side
  if (message.includes('too many requests') || message.includes('rate limit')) {
    return 'Too many attempts. Please wait a moment and try again.';
  }

  // Error umum yang aman ditampilkan
  return (error as { message: string }).message;
}

// ============================================
// FILE UPLOAD HELPERS
// ============================================

// attachments.url still holds the public-style URL; only its path is used now.
export function extractStoragePath(urlOrPath: string): string {
  if (!urlOrPath.startsWith('http')) return urlOrPath;
  try {
    const parsed = new URL(urlOrPath);
    const marker = '/object/public/attachments/';
    const idx = parsed.pathname.indexOf(marker);
    if (idx !== -1) return decodeURIComponent(parsed.pathname.slice(idx + marker.length));
  } catch {
    // fallback
  }
  return urlOrPath;
}

export async function uploadFile(
  bucket: string,
  path: string,
  file: File
): Promise<{ url: string | null; path: string | null; error: string | null }> {
  try {
    const maxSize = 10 * 1024 * 1024;
    if (file.size > maxSize) {
      return { url: null, path: null, error: 'File terlalu besar. Maksimal 10MB.' };
    }

    const allowedTypes = ['image/jpeg', 'image/jpg', 'image/png', 'image/gif', 'image/webp', 'application/pdf'];
    if (!allowedTypes.includes(file.type)) {
      return { url: null, path: null, error: 'Tipe file tidak didukung. Hanya gambar (JPEG, PNG, GIF, WebP) dan PDF.' };
    }

    const { data, error } = await supabase.storage
      .from(bucket)
      .upload(path, file, {
        cacheControl: '3600',
        upsert: false,
      });

    if (error) {
      // The attachments upload policy refuses new files once the user's total reaches 200 MB
      // (migration 20261214000004); the app's own paths always pass its folder check.
      const quotaHit = bucket === 'attachments' && /row-level security/i.test(error.message);
      return {
        url: null,
        path: null,
        error: quotaHit
          ? 'Storage full: your attachments have reached the 200 MB limit. Delete some files and try again.'
          : error.message,
      };
    }

    const { data: urlData } = supabase.storage.from(bucket).getPublicUrl(data.path);
    return { url: urlData.publicUrl, path: data.path, error: null };
  } catch (error) {
    return { url: null, path: null, error: handleSupabaseError(error) };
  }
}

export async function deleteFile(
  bucket: string,
  path: string
): Promise<{ success: boolean; error: string | null }> {
  try {
    const { error } = await supabase.storage.from(bucket).remove([path]);
    if (error) return { success: false, error: error.message };
    return { success: true, error: null };
  } catch (error) {
    return { success: false, error: handleSupabaseError(error) };
  }
}

export async function deleteFiles(
  bucket: string,
  paths: string[]
): Promise<{ success: boolean; error: string | null }> {
  try {
    const { error } = await supabase.storage.from(bucket).remove(paths);
    if (error) return { success: false, error: error.message };
    return { success: true, error: null };
  } catch (error) {
    return { success: false, error: handleSupabaseError(error) };
  }
}

export function generateUniqueFileName(originalName: string): string {
  const timestamp = Date.now();
  const randomString = Math.random().toString(36).substring(2, 15);
  const parts = originalName.split('.');
  const extension = parts.length > 1 ? parts.pop() : null;
  return extension ? `${timestamp}-${randomString}.${extension}` : `${timestamp}-${randomString}`;
}

export function getFileExtension(filename: string): string {
  return filename.split('.').pop()?.toLowerCase() || '';
}

export function isImageFile(filename: string): boolean {
  const imageExtensions = ['jpg', 'jpeg', 'png', 'gif', 'webp', 'svg'];
  return imageExtensions.includes(getFileExtension(filename));
}

export function formatFileSize(bytes: number): string {
  if (bytes === 0) return '0 Bytes';
  const k = 1024;
  const sizes = ['Bytes', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return Math.round(bytes / Math.pow(k, i) * 100) / 100 + ' ' + sizes[i];
}