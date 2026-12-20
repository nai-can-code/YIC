import test from 'node:test';
import assert from 'node:assert/strict';
import {database} from './database';
import {firstRunSql,organizerSql} from '../scripts/prepare-supabase-setup.mjs';

test('first-call SQL installs a fresh event, preserves organizer roles and refuses a repeat install',async()=>{
 const db=await database();
 try{
  // Preserve the Supabase auth/storage fixtures; remove the prior test app schema.
  await db.exec('delete from storage.buckets;drop schema private cascade;drop schema public cascade;create schema public;');
  const sql=firstRunSql(' Organizer@Example.com ',"Organizer's name");
  const results=await db.exec(sql),checks=results.at(-1)!.rows as {check_name:string;passed:boolean}[];
  assert.equal(checks.length,7);assert.ok(checks.every(c=>c.passed),JSON.stringify(checks));
  assert.equal((await db.query('select email,name from public.roster')).rows[0].email,'organizer@example.com');
  await db.exec("update public.roster set roles=array['judge'],active=false");
  await db.exec(organizerSql('organizer@example.com','Organizer'));
  const row=(await db.query('select roles,active from public.roster')).rows[0];
  assert.deepEqual(row.roles,['judge','organizer']);assert.equal(row.active,true);
  await assert.rejects(db.exec(sql),/public tables already/);await db.exec('rollback;');
  assert.equal((await db.query('select count(*)::integer as n from public.roster')).rows[0].n,1);
  assert.throws(()=>firstRunSql('invalid','Name'),/Provide --email/);
 }finally{await db.close();}
});
