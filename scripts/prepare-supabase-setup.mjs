import {readFileSync,mkdirSync,writeFileSync} from 'node:fs';
import {resolve,dirname} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
const root=fileURLToPath(new URL('../',import.meta.url));
const read=path=>readFileSync(resolve(root,path),'utf8');
const escape=value=>value.replaceAll("'","''");
export function organizerSql(email,name){
 email=email?.trim().toLowerCase();name=name?.trim();
 if(!email||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||!name)throw Error('Provide --email with the organizer Google email and --name with their display name.');
 return read('supabase/bootstrap-organizer.sql').replace("'__ORGANIZER_EMAIL__'",`'${escape(email)}'`).replace("'__ORGANIZER_NAME__'",`'${escape(name)}'`);
}
export function firstRunSql(email,name){
 const bootstrap=organizerSql(email,name);
 return `-- YIC FIRST INSTALL: paste into SQL Editor of a NEW, EMPTY YIC Supabase project.\n-- No API keys or Google secrets are included. Do not run against an existing event.\nbegin;\ndo $fresh$ begin\n if exists(select 1 from pg_tables where schemaname='public') then\n  raise exception 'This database has public tables already. Stop: verify the project; do not reset it.';\n end if;\n if to_regclass('auth.users') is null or to_regclass('storage.buckets') is null then\n  raise exception 'This is not an initialized Supabase project.';\n end if;\nend $fresh$;\n\n${read('supabase/migrations/202611280001_platform.sql')}\n${read('supabase/seed.sql')}\n${read('supabase/migrations/202611280002_scoring_and_event_controls.sql').replace(/^begin;$/m, '').replace(/^commit;$/m, '')}\n${read('supabase/migrations/202611280003_participants_and_zip.sql').replace(/^begin;$/m, '').replace(/^commit;$/m, '')}\n${read('supabase/migrations/202611280004_checkpoint_graders.sql').replace(/^begin;$/m, '').replace(/^commit;$/m, '')}\n${read('supabase/migrations/202611280005_pitch_panel.sql').replace(/^begin;$/m, '').replace(/^commit;$/m, '')}\n${read('supabase/migrations/202611280006_advisor_averages.sql').replace(/^begin;$/m, '').replace(/^commit;$/m, '')}\n${read('supabase/migrations/202611280007_checkpoint_viewers.sql').replace(/^begin;$/m, '').replace(/^commit;$/m, '')}\n${read('supabase/migrations/202611280008_pptx_presentations.sql').replace(/^begin;$/m, '').replace(/^commit;$/m, '')}\n${bootstrap}\ncommit;\n\n${read('supabase/verify-setup.sql')}`;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
 const args=process.argv.slice(2),value=flag=>args[args.indexOf(flag)+1];
 try{
  const sql=firstRunSql(args.includes('--email')?value('--email'):null,args.includes('--name')?value('--name'):null);
  const output=resolve(args.includes('--output')?value('--output'):resolve(root,'.setup/yic-first-run.sql'));
  mkdirSync(dirname(output),{recursive:true});writeFileSync(output,sql);
  console.log(`Prepared ${output}\nPaste the whole file into a new Supabase SQL Editor query. It refuses databases that already have public tables.`);
 }catch(error){console.error(error.message);process.exitCode=1;}
}
