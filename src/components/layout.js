import { brandXLink } from './brand-social.js';
import { ageGateMarkup } from './age-gate.js';
import { directoryFaq } from './faq.js';
import { escape } from '../lib/html.js';
import { schemaMarkup } from '../services/schema.js';
import { metadata } from '../services/seo.js';
import { lightboxMarkup } from './lightbox.js';
export function shell(title, content, directory = false, seo = {}) {
  // Track only public production pages, not previews, localhost or admin.
  const pageUrl = seo.url ? new URL(String(seo.url)) : null;
  const googleAnalytics = pageUrl?.hostname === 'nextobsession.fans' &&
    !/^\/admin(?:\/|$)/.test(pageUrl.pathname) && !seo.contactEmbed
    ? `<script async src="https://www.googletagmanager.com/gtag/js?id=G-ZREGT0CHLQ"></script>
<script data-google-analytics>
  window.dataLayer = window.dataLayer || [];
  function gtag(){dataLayer.push(arguments);}
  gtag('js', new Date());
  gtag('config', 'G-ZREGT0CHLQ', {
    allow_google_signals: false,
    allow_ad_personalization_signals: false
  });
</script>`
    : '';
  const ageGate = directory || Boolean(seo.adult);
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="theme-color" content="#101014"><meta name="application-name" content="NextObsession"><meta name="apple-mobile-web-app-title" content="NextObsession"><link rel="icon" href="/favicon.svg?v=1" type="image/svg+xml" sizes="any"><link rel="icon" href="/favicon-32x32.png?v=1" type="image/png" sizes="32x32"><link rel="apple-touch-icon" href="/apple-touch-icon.png?v=1" sizes="180x180"><link rel="manifest" href="/site.webmanifest">${googleAnalytics}${metadata(title,seo)}${schemaMarkup(title,{...seo,faq:directory})}<link rel="stylesheet" href="/assets/css/site.css?v=5"><link rel="stylesheet" href="/assets/css/brand-social.css?v=1"><link rel="stylesheet" href="/assets/css/creators.css?v=3"><link rel="stylesheet" href="/assets/css/avatar-placeholder.css?v=1"><link rel="stylesheet" href="/assets/css/banner-placeholder.css?v=1"><link rel="stylesheet" href="/assets/css/lightbox.css?v=4">${directory || seo.contactEmbed ? '<link rel="stylesheet" href="/assets/css/listing-contact.css?v=2">' : ''}${directory ? '<link rel="stylesheet" href="/assets/css/directory.css?v=3"><link rel="stylesheet" href="/assets/css/filters.css?v=1">' : ''}${ageGate ? '<link rel="stylesheet" href="/assets/css/age-gate.css?v=1">' : ''}${seo.randomPhotos ? '<link rel="stylesheet" href="/assets/css/random-photos.css?v=2">' : ''}${seo.relatedCreators ? '<link rel="stylesheet" href="/assets/css/related-creators.css?v=1">' : ''}<link rel="stylesheet" href="/assets/css/analytics.css?v=1"></head><body${seo.contactEmbed ? ' class="contact-embed"' : ''}><header><nav class="nav"><a class="brand" href="/"><img class="brand-icon" src="/logo.svg" width="40" height="40" alt="">Next<span>Obsession</span></a><div class="nav-actions"><a class="nav-discovery" href="/random-photos">Random Photos</a>${brandXLink('Follow on X')}</div></nav></header><main class="wrap">${content}${directory ? directoryFaq() : ''}</main><footer><nav class="footer-links" aria-label="Site information"><a href="/about">About</a><a href="/terms">Terms</a><a href="/privacy">Privacy</a><a href="/contact">Contact</a><a href="/removal">Remove a profile</a>${brandXLink()}</nav>NextObsession. Independent creator discovery. Not affiliated with OnlyFans.<br>For adults 18+. Profile information may change. Counters can include rounded source values.</footer>${ageGate ? ageGateMarkup + '<script src="/assets/js/age-gate.js?v=1" defer></script>' : ''}${seo.randomPhotos ? '<script src="/assets/js/random-photos.js?v=2" defer></script>' : ''}${seo.relatedCreators ? '<script src="/assets/js/related-creators.js?v=2" defer></script>' : ''}${lightboxMarkup}<script src="/assets/js/lightbox.js?v=6" defer></script>${directory ? '<script src="/assets/js/listing-contact.js?v=1" defer></script><script src="/assets/js/directory.js?v=4" defer></script><script src="/assets/js/filters.js?v=2" defer></script>' : ''}<script src="/assets/js/analytics.js?v=3" defer></script></body></html>`;
}
