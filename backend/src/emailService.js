const { Resend } = require('resend');

let resend = null;

function getResend() {
  if (!process.env.RESEND_API_KEY) return null;
  resend ||= new Resend(process.env.RESEND_API_KEY);
  return resend;
}

async function sendEmail({ to, subject, text, html }) {
  const client = getResend();
  if (!client) return { configured: false, delivered: false };
  if (!to) return { configured: true, delivered: false, reason: 'Recipient email not provided' };

  const fromName = process.env.RESEND_FROM_NAME || 'KJR';
  const fromEmail = process.env.RESEND_FROM_EMAIL || 'onboarding@resend.dev';
  const response = await client.emails.send({
    from: `${fromName} <${fromEmail}>`,
    to: Array.isArray(to) ? to : [to],
    subject,
    text,
    html
  });
  return { configured: true, delivered: Boolean(response?.data?.id), id: response?.data?.id };
}

module.exports = { sendEmail };
