import {pool} from './db.js';
import {initializeSchema} from './migrations.js';
import {fileURLToPath} from 'node:url';
try{await initializeSchema(pool,fileURLToPath(new URL('../',import.meta.url)));console.log('Migrações concluídas.');}
catch(e){console.error('Falha de migração:',e.code||e.name);process.exitCode=1;}
finally{await pool.end();}
