import { supabaseAdmin } from '@/lib/supabase-server';

/**
 * Profile ids whose first or last name contains every word of `search` (case-insensitive),
 * so "juan cruz" matches Juan Dela Cruz.
 */
export async function findProfileIdsByName(search: string): Promise<string[]> {
  // Only letters, digits, spaces, . ' - reach the PostgREST or() filter; anything else could alter it
  const words = search.replace(/[^\p{L}\p{N}\s.'-]/gu, '').split(/\s+/).filter(Boolean);
  if (!supabaseAdmin || words.length === 0) return [];

  let query = supabaseAdmin.from('profiles').select('id');
  for (const w of words) {
    query = query.or(`first_name.ilike."%${w}%",last_name.ilike."%${w}%"`);
  }

  const { data, error } = await query;
  if (error) throw error;
  return (data || []).map((p) => p.id);
}
