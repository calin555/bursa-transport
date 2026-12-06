-- Amprenta de dispozitiv e grosieră (UA + limbă + fus orar + ecran): mii de utilizatori reali cu același model de telefon
-- o împart. Blocarea la 5 conturi/zi ar refuza clienți legitimi în ziua lansării. Rămâne doar semnalul „shared_device”
-- (register_company_quick) care ridică scorul de risc pentru revizuire manuală; plafonul global signup_guard rămâne.
drop trigger if exists fingerprint_guard on device_fingerprints;
drop function if exists private.fingerprint_guard();
