-- Întărire după Supabase advisors: search_path fix pentru funcțiile noi
alter function private.demo_commercial() set search_path = public, private;
alter function private.ro_cui_valid(text) set search_path = public, private;
alter function private.iban_valid(text) set search_path = public, private;
comment on table public.lookup_events is 'Jurnal de rată pentru funcția company-lookup (hash IP). Fără politici: accesibil doar cu service role.';
