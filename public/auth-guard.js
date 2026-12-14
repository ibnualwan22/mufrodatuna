import { BASE } from './learn-shared.js';

/**
 * Memastikan santri sudah login dan kategori permainan aktif untuk programnya.
 * Jika belum login atau modul tidak aktif, kembalikan ke beranda / landing page.
 */
export async function ensureSubpageAccess(category) {
  try {
    const res = await fetch(`${BASE}/api/auth/me`, { cache: 'no-store' });
    const data = await res.json();
    if (!res.ok || !data?.authenticated) {
      location.replace(`${BASE || '.'}/`);
      return null;
    }
    if (category && category !== 'tahfidz' && !data.gameConfig?.[category]?.enabled) {
      location.replace(`${BASE || '.'}/`);
      return null;
    }
    return data;
  } catch {
    location.replace(`${BASE || '.'}/`);
    return null;
  }
}
