-- search_path fix pentru funcțiile de formatare adăugate în 20261206110000
alter function private.money_eur(numeric) set search_path = public, pg_temp;
alter function private.route_label(loads) set search_path = public, pg_temp;
