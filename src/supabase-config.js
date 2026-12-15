const SUPABASE_URL = 'https://lpymfclioonbuahicgaq.supabase.co';
const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_Yd14kppRp-dJl2l9SZOGgQ_7-NJYIr-';

const supabaseFactory = typeof window !== 'undefined' ? window.supabase : null;

if (!supabaseFactory?.createClient) {
  throw new Error('Supabase JS no esta cargado. Incluye /public/vendor/supabase.js antes del modulo principal.');
}

export function createSupabaseClient(options = {}) {
  return supabaseFactory.createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, options);
}

export const supabase = createSupabaseClient({
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true
  }
});

export { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY };
