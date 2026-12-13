-- Raportul de trafic: execuție doar pentru utilizatori autentificați (funcția verifică oricum rolul de admin).
-- Supabase acordă implicit EXECUTE și rolului anon pe funcțiile noi din public; îl retragem explicit.
revoke execute on function public.admin_site_traffic(int) from anon;
