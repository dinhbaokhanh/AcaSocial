const fs = require('node:fs');
const path = require('node:path');
const readline = require('node:readline');

async function main() {
  const root = process.argv[2];
  const port = Number(process.argv[3]);
  let host = process.env.PGHOST;
  let database = process.env.PGDATABASE;
  let user = process.env.PGUSER;
  let password = process.env.PGPASSWORD;
  let postgresModule = 'pg';
  if (root) {
    const service = path.join(root, 'services', 'discussion-service');
    const { parse } = require(path.join(service, 'node_modules', 'dotenv'));
    const common = parse(fs.readFileSync(path.join(root, '.env')));
    const discussion = parse(fs.readFileSync(path.join(service, '.env')));
    host = '127.0.0.1';
    database = discussion.DB_NAME;
    user = common.DB_USERNAME;
    password = common.DB_PASSWORD;
    postgresModule = path.join(service, 'node_modules', 'pg');
  }

  if (!host || !database || !user || !password) {
    throw new Error('Thiếu cấu hình kết nối PostgreSQL của Step 7.');
  }

  const { Pool } = require(postgresModule);
  const pool = new Pool({
    host,
    port,
    database,
    user,
    password,
    options: '-c search_path=step7,pg_catalog',
    max: 1,
    connectionTimeoutMillis: 5000,
    statement_timeout: 10000,
    application_name: 'acasocial-step7',
  });
  function logConnectionError(error) {
    console.error('PostgreSQL Step 7:', error.code ?? error.name);
  }
  pool.on('error', logConnectionError);

  let transaction;
  const input = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
  try {
    for await (const line of input) {
      try {
        const { operation, sql, parameters } = JSON.parse(line);
        let result;
        if (operation === 'begin') {
          transaction = await pool.connect();
          transaction.on('error', logConnectionError);
          try {
            await transaction.query('BEGIN');
          } catch (error) {
            transaction.removeListener('error', logConnectionError);
            transaction.release(error);
            transaction = undefined;
            throw error;
          }
        } else if (operation === 'commit' || operation === 'rollback') {
          let releaseError;
          try {
            await transaction.query(operation === 'commit' ? 'COMMIT' : 'ROLLBACK');
          } catch (error) {
            releaseError = error;
            throw error;
          } finally {
            transaction.removeListener('error', logConnectionError);
            transaction.release(releaseError);
            transaction = undefined;
          }
        } else {
          result = await transaction.query(sql, parameters);
        }
        process.stdout.write(JSON.stringify(result ? { rows: result.rows, rowcount: result.rowCount } : {}) + '\n');
      } catch (error) {
        process.stdout.write(JSON.stringify({ error: error.code ?? error.name }) + '\n');
      }
    }
  } finally {
    if (transaction) {
      transaction.release(true);
    }
    await pool.end();
  }
}

main().catch((error) => {
  console.error('Không thể khởi tạo kết nối PostgreSQL Step 7:', error.code ?? error.name);
  process.exitCode = 1;
});
