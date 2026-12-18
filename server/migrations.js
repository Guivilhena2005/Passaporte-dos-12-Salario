import path from 'node:path';
import {readFile} from 'node:fs/promises';
export const migrations=['schema.sql','migrations/001-finance.sql','migrations/002-hardening.sql'];
export async function initializeSchema(pool,root,{auto=true}={}){
  const client=await pool.connect();
  try{
    await client.query('BEGIN');
    if(auto){
      await client.query('SELECT pg_advisory_xact_lock(120012)');
      await client.query('CREATE TABLE IF NOT EXISTS schema_migrations (nome TEXT PRIMARY KEY, aplicado_em TIMESTAMPTZ NOT NULL DEFAULT NOW())');
    }
    const {rows}=await client.query('SELECT nome FROM schema_migrations');
    const applied=new Set(rows.map(r=>r.nome));
    for(const name of migrations){
      if(applied.has(name))continue;
      if(!auto)throw new Error('Migração pendente. Execute npm run migrate antes de iniciar.');
      await client.query(await readFile(path.join(root,'database',name),'utf8'));
      await client.query('INSERT INTO schema_migrations(nome) VALUES($1)',[name]);
    }
    await client.query('COMMIT');
  }catch(e){await client.query('ROLLBACK');throw e;}finally{client.release();}
}
