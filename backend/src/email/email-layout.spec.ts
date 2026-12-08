import { appUrl, EMAIL_BRAND_NAME, escapeHtml, renderEmail } from './email-layout';

describe('renderEmail (shared email layout, row 21)', () => {
  const base = {
    subject: 'Verify your email address',
    heading: 'Verify your email address',
    paragraphs: ['Hello Ali!', 'Confirm your email address.'],
    action: { label: 'Verify my email', url: 'https://app.example.com/verify-email?token=abc&x=1' },
    notes: ['The link is valid for 24 hours.'],
  };

  it('returns the subject, a plain-text part and an HTML part', () => {
    const email = renderEmail(base, 'https://app.example.com/');
    expect(email.subject).toBe('Verify your email address');
    expect(email.text).toContain('Hello Ali!');
    expect(email.html.startsWith('<!DOCTYPE html>')).toBe(true);
  });

  it('the action link is the first URL of the text part, on a line of its own', () => {
    const { text } = renderEmail(base, 'https://app.example.com');
    expect(/https?:\/\/\S+/.exec(text)![0]).toBe(base.action.url);
    expect(text).toMatch(/^Verify my email: https:\/\/app\.example\.com\/verify-email\?token=abc&x=1$/m);
    expect(text).toContain('The link is valid for 24 hours.');
    expect(text).toContain(EMAIL_BRAND_NAME);
  });

  it('the HTML has a clickable button and a copyable fallback link, with & escaped in the href', () => {
    const { html } = renderEmail(base, 'https://app.example.com');
    const href = 'href="https://app.example.com/verify-email?token=abc&amp;x=1"';
    expect(html.split(href).length - 1).toBe(2); // the button and the fallback link
    expect(html).toContain('>Verify my email</a>');
    expect(html).toContain('If the button does not work');
  });

  it('is built for email clients: tables, inline styles, only the dark-mode style block, an Outlook width fix', () => {
    const { html } = renderEmail(base, 'https://app.example.com');
    expect(html).toContain('role="presentation"');
    // The light look is all inline; the one <style> block, in <head>, holds only the dark-mode overrides.
    expect(html.match(/<style/gi)).toHaveLength(1);
    expect(html.indexOf('<style>')).toBeLessThan(html.indexOf('</head>'));
    expect(html).toContain('background-color:#f5f3ee');
    expect(html).not.toMatch(/<script/i);
    expect(html).toContain('<!--[if mso]>');
    expect(html).toContain('max-width:600px');
  });

  it('has a dark mode: prefers-color-scheme and Outlook.com selectors switch the em-* classes to dark colours', () => {
    const { html } = renderEmail({ ...base, details: [{ label: 'Reference', value: 'TRV-1' }] }, 'https://app.example.com');
    expect(html).toContain('<meta name="color-scheme" content="light dark">');
    expect(html).toContain('@media (prefers-color-scheme: dark){');
    expect(html).toContain('.em-page{background-color:#171614 !important;}');
    expect(html).toContain('[data-ogsc] .em-text,[data-ogsb] .em-text{color:#ece8e0 !important;}');
    // Each part of the email carries the class its dark colour hangs on.
    for (const cls of ['em-page', 'em-card', 'em-soft', 'em-text', 'em-muted', 'em-link', 'em-band', 'em-band-text']) {
      expect(html).toContain(`class="${cls}"`);
    }
  });

  it('uses the site dark accent (--primary #88b9c3, --on-primary #0f2024) for the header band and the button in dark mode', () => {
    const { html } = renderEmail(base, 'https://app.example.com');
    expect(html).toContain('.em-band{background-color:#88b9c3 !important;}');
    expect(html).toContain('.em-band-text{color:#0f2024 !important;}');
    expect(html).toContain('[data-ogsc] .em-band-text,[data-ogsb] .em-band-text{color:#0f2024 !important;}');
    // The header band and the button both carry the band classes.
    expect(html).toMatch(/<td class="em-band em-band-text" bgcolor/);
    expect(html).toMatch(/<td class="em-band" align="center"[^>]*>\s*<a href="[^"]*" class="em-band-text"/);
  });

  it('escapes every data value in the HTML', () => {
    const { html } = renderEmail(
      {
        subject: '<Subject>',
        heading: 'Hi <img src=x onerror=alert(1)>',
        paragraphs: ['"quoted" & \'single\''],
        details: [{ label: 'Name', value: '<script>x</script>' }],
      },
      'https://app.example.com',
    );
    expect(html).not.toContain('<img');
    expect(html).not.toContain('<script>');
    expect(html).toContain('Hi &lt;img src=x onerror=alert(1)&gt;');
    expect(html).toContain('&quot;quoted&quot; &amp; &#39;single&#39;');
    expect(html).toContain('<title>&lt;Subject&gt;</title>');
  });

  it('shows label / value details in both parts', () => {
    const email = renderEmail(
      { ...base, details: [{ label: 'Temporary password', value: 'A7secret' }] },
      'https://app.example.com',
    );
    expect(email.text).toContain('Temporary password: A7secret');
    expect(email.html).toContain('Temporary password');
    expect(email.html).toContain('A7secret');
  });

  it('drops an action whose URL is not http(s), in both parts', () => {
    const email = renderEmail({ ...base, action: { label: 'Click', url: 'javascript:alert(1)' } }, undefined);
    expect(email.text).not.toContain('javascript:');
    expect(email.html).not.toContain('javascript:');
    expect(email.html).not.toContain('If the button does not work');
  });

  it('uses the preheader, or the first paragraph, as the hidden inbox preview', () => {
    expect(renderEmail(base, undefined).html).toContain('mso-hide:all;">Hello Ali!</div>');
    expect(renderEmail({ ...base, preheader: 'Preview' }, undefined).html).toContain('mso-hide:all;">Preview</div>');
  });
});

describe('appUrl and escapeHtml', () => {
  it('joins FRONTEND_URL and a path without double slashes, defaulting to localhost:3000', () => {
    expect(appUrl('https://app.example.com///', '/login')).toBe('https://app.example.com/login');
    expect(appUrl(undefined, 'login')).toBe('http://localhost:3000/login');
    expect(appUrl(undefined)).toBe('http://localhost:3000/');
  });

  it('escapes the five HTML characters', () => {
    expect(escapeHtml(`<a href="x">'&'</a>`)).toBe('&lt;a href=&quot;x&quot;&gt;&#39;&amp;&#39;&lt;/a&gt;');
  });
});
