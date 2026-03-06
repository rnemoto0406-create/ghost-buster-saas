'use strict';

const { chromium } = require('playwright');
const { pushToWebhook } = require('./webhook');
const { buildJobPayload } = require('./scorer'); // ループの外に移動して効率化

async function runScanner(config) {
  const { account, users, redis, pg } = config;
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext();

  try {
    // DBから取得したクッキーをセット
    await context.addCookies(account.session_json);
    const page = await context.newPage();
    
    await page.goto('https://www.upwork.com/nx/find-work/most-recent');

    // BAN検知（ログイン画面に戻されたらステータス更新）
    if (page.url().includes('/login')) {
      await pg.query("UPDATE burner_accounts SET status = 'banned' WHERE id = $1", [account.id]);
      console.log(`🚫 Account ${account.email} is banned. Status updated in DB.`);
      throw new Error(`Account ${account.email} might be banned.`);
    }

    // ページから案件データを取得
    const jobs = await page.evaluate(() => window.__NUXT__?.state?.feedMostRecent?.jobs || []);
    console.log(`👀 Scraped ${jobs.length} jobs.`);

    for (const job of jobs) {
      // Redisで重複チェック（SADDは新規追加なら1を返す）
      const isNew = await redis.sAdd('seen_job_ids', job.ciphertext);
      if (!isNew) continue;

      // 初めて見た案件なら、データが溜まりすぎないよう7日間の期限を設定
      await redis.expire('seen_job_ids', 60 * 60 * 24 * 7);

      const payload = buildJobPayload(job);

      // 全ユーザーの条件と照合して配信
      for (const user of users) {
        if (payload.risk_score <= user.max_risk) {
          console.log(`🎯 Match! Sending to User ${user.id}...`);
          await pushToWebhook(user.webhook_url, [payload]);
        }
      }
    }
  } catch (error) {
    console.error(`❌ Scraper Error: ${error.message}`);
    throw error;
  } finally {
    await browser.close();
  }
}

module.exports = { runScanner };