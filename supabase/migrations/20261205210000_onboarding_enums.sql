-- Valori noi de enum (separat: o valoare nouă nu poate fi folosită în aceeași tranzacție în care e adăugată)
alter type company_type add value if not exists 'forwarder';                 -- Casă de expediții
alter type verification_kind add value if not exists 'representation_right'; -- dreptul de a reprezenta firma
alter type verification_status add value if not exists 'expired';            -- document expirat (marcat automat)
alter type verification_status add value if not exists 'superseded';         -- înlocuit (ex. IBAN schimbat, denumire schimbată)
