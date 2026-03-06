'use strict';

const { Client } = require('pg');
const { createClient } = require('redis');
const { runScanner } = require('./scraper');

async function startSaaS() {
  // 1. 接続設定（環境変数から読み込み）
  const pgClient = new Client({ connectionString: process.env.DATABASE_URL });
  const redisClient = createClient({ url: process.env.REDIS_URL });

  try {
    await pgClient.connect();
    await redisClient.connect();
    console.log('✅ DB Connected (Postgres & Redis)');

    while (true) {
      console.log('🔄 Starting new scan round...');

      // 2. DBから巡回アカウントと通知先ユーザーを最新状態で取得
      const { rows: accounts } = await pgClient.query("SELECT * FROM burner_accounts WHERE status = 'active' LIMIT 1");
      const { rows: users } = await pgClient.query("SELECT * FROM users WHERE is_active = true");

      if (accounts.length === 0 || users.length === 0) {
        console.log('⚠️ No active accounts or users found. Retrying in 5 mins...');
        await new Promise(r => setTimeout(r, 300000));
        continue;
      }

      // 3. スキャン実行（1つのアカウントで全ユーザー分をスキャン）
      try {
        await runScanner({
          account: accounts[0],
          users: users,
          redis: redisClient,
          pg: pgClient
        });
      } catch (scanError) {
        console.error('❌ Scan Round Failed:', scanError.message);
      }

      // スキャン間隔（例：5分おき）
      await new Promise(r => setTimeout(r, 300000));
    }
  } catch (err) {
    console.error('💀 Fatal Error:', err);
    process.exit(1); // 致命的なエラー時はRailwayの自動再起動に任せる
  }
}

startSaaS();