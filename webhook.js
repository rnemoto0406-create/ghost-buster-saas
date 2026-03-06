'use strict';

async function pushToWebhook(webhookUrl, jobs, meta = {}, timeoutMs = 15000) {
  const payload = {
    source:         'Ghost Buster Server',
    timestamp:      new Date().toISOString(),
    total_scanned:  meta.totalScanned || 0,
    low_risk_count: jobs.length,
    jobs
  };

  try {
    // Node.js v24内蔵のfetchを使用
    const res = await fetch(webhookUrl, {
      method:  'POST',
      headers: { 'Content-Type': 'application/json' },
      body:    JSON.stringify(payload)
    });

    if (res.ok) {
      return { ok: true };
    } else {
      return { ok: false, status: res.status };
    }
  } catch (err) {
    return { ok: false, error: err.message };
  }
}

module.exports = { pushToWebhook };