-- Orașul trebuie să fie în țara aleasă (ex. nu „Iași, Grecia”). Verificarea din formular (src/validation.js)
-- se repetă aici, ca să nu poată fi ocolită prin apeluri directe la API.
-- Lista vine din src/parser/cities.js (nume afișat + alias-uri, normalizate ca norm() din src/utils.js).
-- Orașele care nu sunt în listă nu se verifică. Orașe noi în cities.js → migrație nouă cu insert în private.city_countries.

create table if not exists private.city_countries (
  name_norm text primary key,
  country   char(2) not null
);
alter table private.city_countries enable row level security;
-- Fără politici: tabel de referință citit doar de trigger (security definer). anon/authenticated nu au acces.
revoke all on private.city_countries from public, anon, authenticated;

insert into private.city_countries(name_norm, country) values
  ('bucuresti', 'RO'),
  ('bucharest', 'RO'),
  ('cluj-napoca', 'RO'),
  ('cluj napoca', 'RO'),
  ('cluj', 'RO'),
  ('timisoara', 'RO'),
  ('iasi', 'RO'),
  ('constanta', 'RO'),
  ('brasov', 'RO'),
  ('craiova', 'RO'),
  ('galati', 'RO'),
  ('ploiesti', 'RO'),
  ('oradea', 'RO'),
  ('braila', 'RO'),
  ('arad', 'RO'),
  ('pitesti', 'RO'),
  ('sibiu', 'RO'),
  ('bacau', 'RO'),
  ('targu mures', 'RO'),
  ('tg mures', 'RO'),
  ('tirgu mures', 'RO'),
  ('baia mare', 'RO'),
  ('buzau', 'RO'),
  ('botosani', 'RO'),
  ('satu mare', 'RO'),
  ('ramnicu valcea', 'RO'),
  ('rm valcea', 'RO'),
  ('rimnicu valcea', 'RO'),
  ('suceava', 'RO'),
  ('piatra neamt', 'RO'),
  ('drobeta-turnu severin', 'RO'),
  ('drobeta turnu severin', 'RO'),
  ('drobeta', 'RO'),
  ('tr severin', 'RO'),
  ('turnu severin', 'RO'),
  ('targu jiu', 'RO'),
  ('tg jiu', 'RO'),
  ('targoviste', 'RO'),
  ('focsani', 'RO'),
  ('bistrita', 'RO'),
  ('tulcea', 'RO'),
  ('resita', 'RO'),
  ('alba iulia', 'RO'),
  ('deva', 'RO'),
  ('hunedoara', 'RO'),
  ('zalau', 'RO'),
  ('sfantu gheorghe', 'RO'),
  ('sf gheorghe', 'RO'),
  ('giurgiu', 'RO'),
  ('slobozia', 'RO'),
  ('calarasi', 'RO'),
  ('alexandria', 'RO'),
  ('slatina', 'RO'),
  ('vaslui', 'RO'),
  ('turda', 'RO'),
  ('medias', 'RO'),
  ('onesti', 'RO'),
  ('campina', 'RO'),
  ('mioveni', 'RO'),
  ('lugoj', 'RO'),
  ('medgidia', 'RO'),
  ('navodari', 'RO'),
  ('otopeni', 'RO'),
  ('curtea de arges', 'RO'),
  ('petrosani', 'RO'),
  ('miercurea ciuc', 'RO'),
  ('dej', 'RO'),
  ('fagaras', 'RO'),
  ('cernavoda', 'RO'),
  ('mangalia', 'RO'),
  ('bors', 'RO'),
  ('nadlac', 'RO'),
  ('targu secuiesc', 'RO'),
  ('targul secuiesc', 'RO'),
  ('tg secuiesc', 'RO'),
  ('filiasi', 'RO'),
  ('targu neamt', 'RO'),
  ('tg neamt', 'RO'),
  ('roman', 'RO'),
  ('somcuta mare', 'RO'),
  ('somcuta', 'RO'),
  ('cliciova', 'RO'),
  ('orastie', 'RO'),
  ('motril', 'ES'),
  ('granada', 'ES'),
  ('budapesta', 'HU'),
  ('budapest', 'HU'),
  ('szeged', 'HU'),
  ('debrecen', 'HU'),
  ('gyor', 'HU'),
  ('nyiregyhaza', 'HU'),
  ('munchen', 'DE'),
  ('munich', 'DE'),
  ('munih', 'DE'),
  ('berlin', 'DE'),
  ('hamburg', 'DE'),
  ('frankfurt', 'DE'),
  ('koln', 'DE'),
  ('cologne', 'DE'),
  ('colonia', 'DE'),
  ('stuttgart', 'DE'),
  ('nurnberg', 'DE'),
  ('nuremberg', 'DE'),
  ('dusseldorf', 'DE'),
  ('dortmund', 'DE'),
  ('hanovra', 'DE'),
  ('hannover', 'DE'),
  ('bremen', 'DE'),
  ('leipzig', 'DE'),
  ('dresda', 'DE'),
  ('dresden', 'DE'),
  ('mannheim', 'DE'),
  ('augsburg', 'DE'),
  ('regensburg', 'DE'),
  ('viena', 'AT'),
  ('vienna', 'AT'),
  ('wien', 'AT'),
  ('graz', 'AT'),
  ('linz', 'AT'),
  ('salzburg', 'AT'),
  ('innsbruck', 'AT'),
  ('milano', 'IT'),
  ('milan', 'IT'),
  ('torino', 'IT'),
  ('turin', 'IT'),
  ('roma', 'IT'),
  ('verona', 'IT'),
  ('bologna', 'IT'),
  ('padova', 'IT'),
  ('venetia', 'IT'),
  ('venezia', 'IT'),
  ('napoli', 'IT'),
  ('neapole', 'IT'),
  ('florenta', 'IT'),
  ('firenze', 'IT'),
  ('brescia', 'IT'),
  ('bergamo', 'IT'),
  ('genova', 'IT'),
  ('udine', 'IT'),
  ('paris', 'FR'),
  ('lyon', 'FR'),
  ('marseille', 'FR'),
  ('strasbourg', 'FR'),
  ('toulouse', 'FR'),
  ('madrid', 'ES'),
  ('barcelona', 'ES'),
  ('valencia', 'ES'),
  ('zaragoza', 'ES'),
  ('lisabona', 'PT'),
  ('lisboa', 'PT'),
  ('varsovia', 'PL'),
  ('warsaw', 'PL'),
  ('warszawa', 'PL'),
  ('cracovia', 'PL'),
  ('krakow', 'PL'),
  ('wrocław', 'PL'),
  ('wroclaw', 'PL'),
  ('poznan', 'PL'),
  ('gdansk', 'PL'),
  ('łodz', 'PL'),
  ('lodz', 'PL'),
  ('praga', 'CZ'),
  ('prague', 'CZ'),
  ('praha', 'CZ'),
  ('brno', 'CZ'),
  ('bratislava', 'SK'),
  ('kosice', 'SK'),
  ('sofia', 'BG'),
  ('plovdiv', 'BG'),
  ('varna', 'BG'),
  ('burgas', 'BG'),
  ('vidin', 'BG'),
  ('atena', 'GR'),
  ('athens', 'GR'),
  ('salonic', 'GR'),
  ('thessaloniki', 'GR'),
  ('rotterdam', 'NL'),
  ('amsterdam', 'NL'),
  ('anvers', 'BE'),
  ('antwerp', 'BE'),
  ('antwerpen', 'BE'),
  ('bruxelles', 'BE'),
  ('brussels', 'BE'),
  ('istanbul', 'TR'),
  ('ankara', 'TR'),
  ('belgrad', 'RS'),
  ('belgrade', 'RS'),
  ('beograd', 'RS'),
  ('novi sad', 'RS'),
  ('zagreb', 'HR'),
  ('ljubljana', 'SI'),
  ('chisinau', 'MD'),
  ('copenhaga', 'DK'),
  ('copenhagen', 'DK'),
  ('stockholm', 'SE'),
  ('londra', 'GB'),
  ('london', 'GB'),
  ('zurich', 'CH')
on conflict (name_norm) do nothing;

-- Aceeași normalizare ca norm() din src/utils.js: fără diacritice, litere mici, spații comprimate.
create or replace function private.norm_city(s text) returns text
language sql immutable set search_path = '' as $$
  select regexp_replace(lower(translate(trim(coalesce(s, '')), 'șțăâőíáöüńóźšîşţéúűäčžćśýřěůàèìòùçñȘȚĂÂŐÍÁÖÜŃÓŹŠÎŞŢÉÚŰÄČŽĆŚÝŘĚŮÀÈÌÒÙÇÑ', 'staaoiaounozsisteuuaczcsyreuaeioucnstaaoiaounozsisteuuaczcsyreuaeioucn')), '\s+', ' ', 'g')
$$;

-- Țara cunoscută a orașului sau null.
create or replace function private.city_country(city text) returns char(2)
language sql stable set search_path = '' as $$
  select cc.country from private.city_countries cc where cc.name_norm = private.norm_city(city)
$$;

create or replace function private.check_city_country(city text, country text, label text) returns void
language plpgsql stable set search_path = '' as $$
declare known char(2) := private.city_country(city);
begin
  if known is not null and nullif(trim(country), '') is not null and known <> upper(trim(country)) then
    raise exception '% (%) este în %, nu în % – corectează țara sau orașul', label, trim(city), known, upper(trim(country))
      using errcode = '23514';
  end if;
end $$;

-- Funcțiile trigger sunt security definer doar ca să poată citi tabelul de referință (fără date de utilizator,
-- deci fără verificare auth.uid()); funcțiile ajutătoare nu sunt apelabile direct de anon/authenticated.
revoke all on function private.norm_city(text), private.city_country(text), private.check_city_country(text, text, text) from public, anon, authenticated;

-- Se verifică la inserare și doar când orașul/țara se schimbă la actualizare (rândurile vechi nu blochează alte modificări).
create or replace function private.loads_city_country() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' or new.from_city is distinct from old.from_city or new.from_country is distinct from old.from_country then
    perform private.check_city_country(new.from_city, new.from_country, 'Orașul de încărcare');
  end if;
  if tg_op = 'INSERT' or new.to_city is distinct from old.to_city or new.to_country is distinct from old.to_country then
    perform private.check_city_country(new.to_city, new.to_country, 'Orașul de descărcare');
  end if;
  return new;
end $$;

create or replace function private.trucks_city_country() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' or new.loc_city is distinct from old.loc_city or new.loc_country is distinct from old.loc_country then
    perform private.check_city_country(new.loc_city, new.loc_country, 'Locația camionului');
  end if;
  if tg_op = 'INSERT' or new.dest_city is distinct from old.dest_city or new.dest_country is distinct from old.dest_country then
    perform private.check_city_country(new.dest_city, new.dest_country, 'Destinația');
  end if;
  return new;
end $$;

drop trigger if exists loads_city_country on public.loads;
create trigger loads_city_country before insert or update of from_city, from_country, to_city, to_country
  on public.loads for each row execute function private.loads_city_country();
drop trigger if exists trucks_city_country on public.trucks;
create trigger trucks_city_country before insert or update of loc_city, loc_country, dest_city, dest_country
  on public.trucks for each row execute function private.trucks_city_country();
