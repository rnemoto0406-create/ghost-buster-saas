'use strict';

/**
 * Score a job listing from the Upwork feed state.
 * Returns { risk: 0-100, flags: string[] }
 */
function scoreJob(client) {
  let risk = 0;
  const flags = [];

  // Payment verification (paymentVerificationStatus === 2 means verified)
  if (client.paymentVerificationStatus !== 2) {
    risk += 25;
    flags.push('Payment not verified');
  }

  // Spend history
  if (!client.totalSpent || client.totalSpent === 0) {
    risk += 15;
    flags.push('$0 spent');
  }

  // Hire history
  if (client.totalHires === 0) {
    risk += 10;
    flags.push('No hires');
  }

  // No reviews despite having hires
  if (client.totalReviews === 0 && client.totalHires > 0) {
    risk += 10;
    flags.push('No reviews despite hires');
  }

  // Low rating
  if (client.totalFeedback > 0 && client.totalFeedback < 3.5) {
    risk += 25;
    flags.push(`Low rating: ${client.totalFeedback}`);
  }

  return { risk: Math.min(risk, 100), flags };
}

/**
 * Build a clean payload object for a single job to be sent to the webhook.
 */
function buildJobPayload(job) {
  const { risk, flags } = scoreJob(job.client);

  let budget = null;
  if (job.hourlyBudget && (job.hourlyBudget.min || job.hourlyBudget.max)) {
    budget = `$${job.hourlyBudget.min || 0}-$${job.hourlyBudget.max || 0}/hr`;
  } else if (job.amount && job.amount.amount) {
    budget = `$${job.amount.amount} fixed`;
  }

  const skills = (job.skills || [])
    .map(s => s.prettyName || s.name)
    .filter(Boolean)
    .join(', ');

  return {
    title:       job.title,
    url:         `https://www.upwork.com/jobs/${job.ciphertext}`,
    description: (job.description || '').substring(0, 300) +
                 (job.description && job.description.length > 300 ? '...' : ''),
    budget,
    skills,
    posted_date: job.publishedOn || job.createdOn,
    applicants:  job.proposalsTier || null,
    risk_score:  risk,
    risk_flags:  flags,
    client: {
      country:          job.client.location?.country || 'Unknown',
      total_hires:      job.client.totalHires || 0,
      total_spent:      job.client.totalSpent || 0,
      total_feedback:   job.client.totalFeedback || 0,
      total_reviews:    job.client.totalReviews || 0,
      payment_verified: job.client.paymentVerificationStatus === 2
    }
  };
}

module.exports = { buildJobPayload, scoreJob };