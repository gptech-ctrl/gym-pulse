// The same minimal .xlsx writer the send-reports Edge Function uses (no new dependency).
export { buildXlsx, type Cell, type Sheet } from '@/supabase/functions/_shared/xlsx';
