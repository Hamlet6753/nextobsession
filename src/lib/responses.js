export function htmlResponse(content, status = 200, {turnstile=false,selfFrames=false,allowEmbedding=false}={}) {
  const nonce=crypto.randomUUID();
  content=content.replace('<script type="application/ld+json" data-site-schema>', '<script type="application/ld+json" data-site-schema nonce="'+nonce+'">');
  const googleAnalytics = content.includes('<script data-google-analytics>');
  content=content.replace('<script data-google-analytics>', '<script data-google-analytics nonce="'+nonce+'">');
  const analyticsScripts=googleAnalytics?' https://www.googletagmanager.com':'';
  const analyticsConnections=googleAnalytics?' https://www.googletagmanager.com https://*.google-analytics.com https://*.google.com':'';
  const challenge=turnstile?' https://challenges.cloudflare.com':'';
  return new Response(content, { status, headers: {
    'Content-Type':'text/html; charset=utf-8',
    'Cache-Control':'no-store',
    'X-Content-Type-Options':'nosniff',
    'Referrer-Policy':'no-referrer',
    'Content-Security-Policy':`default-src 'none'; manifest-src 'self'; connect-src 'self'${challenge}${analyticsConnections}; script-src 'self' 'nonce-${nonce}'${challenge}${analyticsScripts}; frame-src ${[selfFrames?"'self'":'',turnstile?'https://challenges.cloudflare.com':''].filter(Boolean).join(' ')||"'none'"}; img-src https: http:; style-src 'self' 'unsafe-inline'; form-action 'self'; base-uri 'none'; frame-ancestors ${allowEmbedding?"'self'":"'none'"}`
  }});
}
