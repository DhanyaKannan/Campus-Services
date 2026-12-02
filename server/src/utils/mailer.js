const nodemailer = require('nodemailer');
const { env } = require('../config/env');

let cachedTransporter = null;

function getTransporter() {
  if (cachedTransporter) return cachedTransporter;

  if (env.SMTP_HOST) {
    cachedTransporter = nodemailer.createTransport({
      host: env.SMTP_HOST,
      port: env.SMTP_PORT,
      secure: env.SMTP_SECURE,
      auth: env.SMTP_USER
        ? {
            user: env.SMTP_USER,
            pass: env.SMTP_PASS,
          }
        : undefined,
    });
  } else {
    // Development fallback transport that captures emails in memory without network calls
    cachedTransporter = nodemailer.createTransport({
      jsonTransport: true,
    });
  }

  return cachedTransporter;
}

/**
 * Sends an email verification link.
 * In development (or when SMTP_HOST is unconfigured), prints the verification link to the console.
 */
async function sendVerificationEmail({ to, name, token }) {
  const verificationUrl = `${env.CLIENT_URL.replace(/\/$/, '')}/verify-email?token=${encodeURIComponent(token)}`;
  const transporter = getTransporter();

  const subject = 'Verify your Campus Services email';
  const text = `Hello ${name},\n\nPlease verify your Campus Services account by opening this link:\n${verificationUrl}\n\nThis link expires in 24 hours.`;
  const html = `
    <p>Hello ${name},</p>
    <p>Please verify your Campus Services account by clicking the link below:</p>
    <p><a href="${verificationUrl}">Verify Email Address</a></p>
    <p>This link expires in 24 hours.</p>
  `;

  await transporter.sendMail({
    from: env.SMTP_FROM,
    to,
    subject,
    text,
    html,
  });

  if (env.NODE_ENV === 'development' || !env.SMTP_HOST) {
    if (env.NODE_ENV !== 'test') {
      // eslint-disable-next-line no-console
      console.log(`[Email Verification] To: ${to} | Link: ${verificationUrl}`);
    }
  }

  return verificationUrl;
}

/**
 * Sends a password reset link (1 hour expiry).
 * In development (or when SMTP_HOST is unconfigured), prints the link to the console.
 */
async function sendPasswordResetEmail({ to, name, token }) {
  const resetUrl = `${env.CLIENT_URL.replace(/\/$/, '')}/reset-password?token=${encodeURIComponent(token)}`;
  const transporter = getTransporter();

  const subject = 'Reset your Campus Services password';
  const text = `Hello ${name},\n\nUse the link below to reset your Campus Services password (valid for 1 hour):\n${resetUrl}\n\nIf you did not request this, you can ignore this email.`;
  const html = `
    <p>Hello ${name},</p>
    <p>Use the link below to reset your Campus Services password (valid for 1 hour):</p>
    <p><a href="${resetUrl}">Reset Password</a></p>
    <p>If you did not request this, you can ignore this email.</p>
  `;

  await transporter.sendMail({
    from: env.SMTP_FROM,
    to,
    subject,
    text,
    html,
  });

  if (env.NODE_ENV === 'development' || !env.SMTP_HOST) {
    if (env.NODE_ENV !== 'test') {
      // eslint-disable-next-line no-console
      console.log(`[Password Reset] To: ${to} | Link: ${resetUrl}`);
    }
  }

  return resetUrl;
}

/**
 * Sends an urgent notice email batch using BCC so recipient addresses stay private.
 */
async function sendUrgentNoticeEmailBatch({ recipients, title, body }) {
  if (!Array.isArray(recipients) || recipients.length === 0) {
    return;
  }
  const transporter = getTransporter();
  const subject = `[URGENT] ${title}`;
  const text = `${title}\n\n${body}\n\n— Campus Services Portal`;

  await transporter.sendMail({
    from: env.SMTP_FROM,
    to: env.SMTP_FROM,
    bcc: recipients,
    subject,
    text,
  });

  if (env.NODE_ENV === 'development' || !env.SMTP_HOST) {
    if (env.NODE_ENV !== 'test') {
      // eslint-disable-next-line no-console
      console.log(`[Urgent Notice Email] Batch size: ${recipients.length} | Subject: ${subject}`);
    }
  }
}

module.exports = {
  sendVerificationEmail,
  sendPasswordResetEmail,
  sendUrgentNoticeEmailBatch,
};
