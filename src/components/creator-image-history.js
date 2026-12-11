import { escape } from '../lib/html.js';
import { avatarUrl } from '../lib/avatar.js';
import { bannerUrl } from '../lib/banner.js';

export async function creatorImageHistory(db, row) {
  const result = await db.prepare(`
    SELECT id, kind, image_url, recorded_at
    FROM creator_image_history
    WHERE username = ?
      AND image_url IS NOT (
        CASE
          WHEN kind = 'avatar' THEN trim(?)
          ELSE trim(?)
        END
      )
    ORDER BY id DESC
    LIMIT 120
  `).bind(
    row.username,
    row.avatar_url ?? null,
    row.banner_url ?? null
  ).all();

  const currentUrls = new Set(
    [
      avatarUrl(row.avatar_url),
      bannerUrl(row.banner_url)
    ].filter(Boolean)
  );

  const seen = new Set();

  const photos = (result.results || []).flatMap(item => {
    const url = item.kind === 'avatar'
      ? avatarUrl(item.image_url)
      : bannerUrl(item.image_url);

    if (!url || currentUrls.has(url) || seen.has(url)) {
      return [];
    }

    seen.add(url);

    return [{ ...item, url }];
  });

  if (!photos.length) return '';

  const name = row.name || row.username;

  const items = photos.map(item => {
    const label = item.kind === 'avatar'
      ? 'Previous avatar'
      : 'Previous banner';

    const title = `${name} - ${label.toLowerCase()}`;

    return `
      <figure class="image-history-item">
        <button
          type="button"
          class="photo-open image-history-open"
          data-image-url="${escape(item.url)}"
          data-image-title="${escape(title)}"
          aria-label="${escape('Open ' + title)}"
          aria-haspopup="dialog"
        >
          <img
            src="${escape(item.url)}"
            alt="${escape(title)}"
            loading="lazy"
            decoding="async"
            referrerpolicy="no-referrer"
          >
          <span class="photo-hint" aria-hidden="true">
            View image
          </span>
        </button>

        <figcaption>${label}</figcaption>
      </figure>
    `;
  }).join('');

  return `
    <section
      class="image-history"
      aria-labelledby="image-history-title"
    >
      <h2 id="image-history-title">Previous photos</h2>

      <div class="image-history-grid" data-image-gallery>
        ${items}
      </div>
    </section>
  `;
}