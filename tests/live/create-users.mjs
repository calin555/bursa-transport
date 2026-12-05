// Generează SQL pentru 7 conturi de test (2 expeditori, 4 transportatori, 1 admin) cu emailuri @example.com,
// email confirmat și parolă aleatoare. Rulezi SQL-ul în proiect (SQL editor / MCP), apoi `npm run test:live`.
// Folosire: node tests/live/create-users.mjs /cale/in/afara/repo   → scrie test-users.json + create-test-users.sql
// La final: tests/live/cleanup.sql. NU comite fișierele generate (conțin parola).
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
const out = process.argv[2] || '/tmp/bursa-test';
fs.mkdirSync(out, { recursive: true });
const pw = 'Bt-' + crypto.randomBytes(12).toString('base64url');
const users = [['s1', 'shipper'], ['s2', 'shipper'], ['c1', 'carrier'], ['c2', 'carrier'], ['c3', 'carrier'], ['c4', 'carrier'], ['adm', 'carrier']]
  .map(([k, t], i) => ({ key: k, type: t, id: crypto.randomUUID(), email: `bt-e2e-${k}@example.com`, company: `[TEST] ${k.toUpperCase()} Logistic SRL`, phone: `+40 700 000 9${10 + i}` }));
let sql = 'begin;\n';
for (const u of users) {
  sql += `insert into auth.users(instance_id,id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at,confirmation_token,recovery_token,email_change_token_new,email_change) values ('00000000-0000-0000-0000-000000000000','${u.id}','authenticated','authenticated','${u.email}',extensions.crypt('${pw}',extensions.gen_salt('bf')),now(),'{"provider":"email","providers":["email"]}','{}',now(),now(),'','','','');
insert into auth.identities(id,provider_id,user_id,identity_data,provider,last_sign_in_at,created_at,updated_at) values (gen_random_uuid(),'${u.id}','${u.id}',jsonb_build_object('sub','${u.id}','email','${u.email}','email_verified',true),'email',now(),now(),now());
with c as (insert into companies(name,type,city,phone,contact_name) values ('${u.company}','${u.type}','Cluj-Napoca','${u.phone}','Test ${u.key}') returning id) update profiles set company_id=(select id from c)${u.key === 'adm' ? ', is_admin=true' : ''} where id='${u.id}';
`;
}
sql += 'commit;\n';
fs.writeFileSync(path.join(out, 'test-users.json'), JSON.stringify({ password: pw, users }, null, 1));
fs.writeFileSync(path.join(out, 'create-test-users.sql'), sql);
console.log('Scris în', out);
