/**
 * The one designed layout for every email the platform sends (live test row 21 and Ahmed's 2026-12-08 request
 * for a proper email design). Each email gets an HTML part, so links are real buttons in Gmail and desktop
 * Outlook, and a matching plain-text part for clients that show text only.
 *
 * Email clients ignore <style> blocks and most modern CSS, so the HTML uses tables for layout and inline styles
 * only. Outlook for Windows draws with Word: the `<!--[if mso]>` table fixes the width there, and the button is
 * a padded table cell (a "bulletproof" button), not a styled link alone. Colours match the app's light theme.
 * Every value that comes from data (names, titles, messages) is HTML-escaped.
 */

export const EMAIL_BRAND_NAME = 'Travel Planning and Booking Platform';

const COLORS = {
  page: '#f5f3ee',
  card: '#fcfbf8',
  border: '#dfdbd0',
  text: '#22232a',
  muted: '#5a5b63',
  primary: '#2d6370',
  onPrimary: '#ffffff',
  soft: '#ece9e1',
} as const;

const FONT = "Arial, 'Helvetica Neue', Helvetica, sans-serif";

export interface EmailAction {
  label: string;
  /** An absolute http(s) URL. Anything else is dropped (never rendered as a link). */
  url: string;
}

export interface EmailContent {
  subject: string;
  /** The grey preview line most inboxes show after the subject. Defaults to the first paragraph. */
  preheader?: string;
  heading: string;
  paragraphs: string[];
  /** Label / value rows shown in a shaded box, e.g. the email and temporary password of a new account. */
  details?: { label: string; value: string }[];
  action?: EmailAction;
  /** Small print under the button: how long a link works, what to do if it was not you. */
  notes?: string[];
}

export interface RenderedEmail {
  subject: string;
  text: string;
  html: string;
}

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function isWebUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

/** The site's own address (FRONTEND_URL without a trailing slash) joined with an in-app path. */
export function appUrl(frontendUrl: string | undefined, path = '/'): string {
  const base = (frontendUrl ?? 'http://localhost:3000').replace(/\/+$/, '');
  return `${base}${path.startsWith('/') ? path : `/${path}`}`;
}

function renderText(content: EmailContent, action: EmailAction | undefined, siteUrl: string): string {
  const blocks: string[] = [content.heading, ...content.paragraphs];
  if (content.details?.length) blocks.push(content.details.map((d) => `${d.label}: ${d.value}`).join('\n'));
  // The link stays on one line of its own after the label: the first URL in the text is always the action link.
  if (action) blocks.push(`${action.label}: ${action.url}`);
  if (content.notes?.length) blocks.push(...content.notes);
  blocks.push(`-- \n${EMAIL_BRAND_NAME}\n${siteUrl}\nThis is an automated email; replies are not read.`);
  return blocks.join('\n\n');
}

function renderHtml(content: EmailContent, action: EmailAction | undefined, siteUrl: string): string {
  const p = (text: string, style = '') =>
    `<p style="margin:0 0 16px 0;${style}">${escapeHtml(text)}</p>`;
  const preheader = content.preheader ?? content.paragraphs[0] ?? content.heading;

  const details = content.details?.length
    ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 20px 0;background-color:${COLORS.soft};border-radius:6px;">` +
      content.details
        .map(
          (d) =>
            `<tr><td style="padding:10px 16px;font-family:${FONT};font-size:14px;line-height:20px;color:${COLORS.muted};width:40%;vertical-align:top;">${escapeHtml(d.label)}</td>` +
            `<td style="padding:10px 16px;font-family:${FONT};font-size:15px;line-height:20px;color:${COLORS.text};font-weight:bold;word-break:break-all;">${escapeHtml(d.value)}</td></tr>`,
        )
        .join('') +
      '</table>'
    : '';

  const button = action
    ? `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:8px 0 24px 0;"><tr>` +
      `<td align="center" bgcolor="${COLORS.primary}" style="border-radius:6px;background-color:${COLORS.primary};">` +
      `<a href="${escapeHtml(action.url)}" target="_blank" style="display:inline-block;padding:14px 28px;font-family:${FONT};font-size:16px;line-height:20px;font-weight:bold;color:${COLORS.onPrimary};text-decoration:none;border-radius:6px;">${escapeHtml(action.label)}</a>` +
      `</td></tr></table>` +
      p('If the button does not work, copy this link into your browser:', `font-size:13px;line-height:18px;color:${COLORS.muted};margin-bottom:4px;`) +
      `<p style="margin:0 0 20px 0;font-size:13px;line-height:18px;word-break:break-all;"><a href="${escapeHtml(action.url)}" target="_blank" style="color:${COLORS.primary};">${escapeHtml(action.url)}</a></p>`
    : '';

  const notes = (content.notes ?? []).map((n) => p(n, `font-size:14px;line-height:20px;color:${COLORS.muted};`)).join('');

  return [
    '<!DOCTYPE html>',
    '<html lang="en" xmlns="http://www.w3.org/1999/xhtml">',
    '<head>',
    '<meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width, initial-scale=1">',
    '<meta name="color-scheme" content="light">',
    '<meta name="supported-color-schemes" content="light">',
    `<title>${escapeHtml(content.subject)}</title>`,
    '</head>',
    `<body style="margin:0;padding:0;background-color:${COLORS.page};">`,
    // Preview text: hidden in the message, shown in the inbox list.
    `<div style="display:none;font-size:1px;line-height:1px;max-height:0;max-width:0;opacity:0;overflow:hidden;mso-hide:all;">${escapeHtml(preheader)}</div>`,
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:${COLORS.page};">`,
    '<tr><td align="center" style="padding:24px 12px;">',
    '<!--[if mso]><table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0"><tr><td><![endif]-->',
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:600px;background-color:${COLORS.card};border:1px solid ${COLORS.border};border-radius:8px;">`,
    // Header band with the platform name.
    `<tr><td bgcolor="${COLORS.primary}" style="background-color:${COLORS.primary};padding:20px 32px;border-radius:8px 8px 0 0;font-family:${FONT};font-size:18px;line-height:24px;font-weight:bold;color:${COLORS.onPrimary};">` +
      `<a href="${escapeHtml(siteUrl)}" target="_blank" style="color:${COLORS.onPrimary};text-decoration:none;">&#9992;&nbsp; ${escapeHtml(EMAIL_BRAND_NAME)}</a></td></tr>`,
    // Body.
    `<tr><td style="padding:32px;font-family:${FONT};font-size:16px;line-height:24px;color:${COLORS.text};">`,
    `<h1 style="margin:0 0 16px 0;font-family:${FONT};font-size:22px;line-height:28px;font-weight:bold;color:${COLORS.text};">${escapeHtml(content.heading)}</h1>`,
    content.paragraphs.map((text) => p(text)).join(''),
    details,
    button,
    notes,
    '</td></tr>',
    // Footer.
    `<tr><td style="padding:16px 32px 24px 32px;border-top:1px solid ${COLORS.border};font-family:${FONT};font-size:12px;line-height:18px;color:${COLORS.muted};">` +
      `This is an automated email from ${escapeHtml(EMAIL_BRAND_NAME)}; replies are not read.<br>` +
      `<a href="${escapeHtml(siteUrl)}" target="_blank" style="color:${COLORS.muted};">${escapeHtml(siteUrl.replace(/^https?:\/\//, '').replace(/\/$/, ''))}</a></td></tr>`,
    '</table>',
    '<!--[if mso]></td></tr></table><![endif]-->',
    '</td></tr></table>',
    '</body>',
    '</html>',
  ].join('\n');
}

/** Builds the subject, the plain-text part and the HTML part of one email from the shared layout. */
export function renderEmail(content: EmailContent, frontendUrl: string | undefined): RenderedEmail {
  const siteUrl = appUrl(frontendUrl, '/');
  const action = content.action && isWebUrl(content.action.url) ? content.action : undefined;
  return {
    subject: content.subject,
    text: renderText(content, action, siteUrl),
    html: renderHtml(content, action, siteUrl),
  };
}
