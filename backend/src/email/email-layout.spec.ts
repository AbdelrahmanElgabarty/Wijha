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

  it('is built for email clients: tables, inline styles, no <style> block, an Outlook width fix', () => {
    const { html } = renderEmail(base, 'https://app.example.com');
    expect(html).toContain('role="presentation"');
    expect(html).not.toMatch(/<style/i);
    expect(html).not.toMatch(/<script/i);
    expect(html).toContain('<!--[if mso]>');
    expect(html).toContain('max-width:600px');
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
