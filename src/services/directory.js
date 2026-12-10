import {
  discoveryById,
  visibleFilters
} from '../config/discovery.js';

import { cachedQuery } from './query-cache.js';

import {
  readFilters,
  filterKey,
  filterParams,
  filterPlan
} from './filters.js';

import { searchPlan } from './search.js';

const PAGE_SIZE = 24;

const SORTS = {
  default: {
    label: 'Default',
    direction: 'ASC'
  },
  random: {
    label: 'Random',
    direction: 'ASC'
  },
  updated_asc: {
    label: 'Oldest first',
    column: 'updated_at',
    direction: 'ASC'
  },
  updated_desc: {
    label: 'Newest first',
    column: 'updated_at',
    direction: 'DESC'
  },
  price_asc: {
    label: 'Price &#8593;',
    direction: 'ASC'
  },
  price_desc: {
    label: 'Price &#8595;',
    direction: 'DESC'
  },
  likes_desc: {
    label: 'Most liked',
    column: 'likes',
    direction: 'DESC'
  },
  likes_asc: {
    label: 'Less liked',
    column: 'likes',
    direction: 'ASC'
  },
  photos_desc: {
    label: 'More photos',
    column: 'photos',
    direction: 'DESC'
  },
  photos_asc: {
    label: 'Less photos',
    column: 'photos',
    direction: 'ASC'
  },
  videos_desc: {
    label: 'More videos',
    column: 'videos',
    direction: 'DESC'
  },
  videos_asc: {
    label: 'Less videos',
    column: 'videos',
    direction: 'ASC'
  }
};

class DirectoryInputError extends Error {}

function encodeCursor(value) {
  const bytes = new TextEncoder().encode(JSON.stringify(value));

  return btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

function decodeCursor(raw) {
  if (
    !raw ||
    raw.length > 3000 ||
    !/^[A-Za-z0-9_-]+$/.test(raw)
  ) {
    throw new DirectoryInputError(
      'Invalid continuation. Refresh the page.'
    );
  }

  try {
    const base64 = raw
      .replace(/-/g, '+')
      .replace(/_/g, '/');

    const bytes = Uint8Array.from(
      atob(base64),
      character => character.charCodeAt(0)
    );

    const value = JSON.parse(
      new TextDecoder('utf-8', { fatal: true }).decode(bytes)
    );

    if (
      !value ||
      value.v !== 4 ||
      typeof value.f !== 'string' ||
      value.f.length > 2000 ||
      typeof value.q !== 'string' ||
      value.q.length > 80 ||
      !Object.hasOwn(SORTS, value.s) ||
      !Number.isInteger(value.seed) ||
      value.seed < 1 ||
      value.seed >= 2147483647 ||
      ![0, 1].includes(value.m) ||
      !Number.isInteger(value.r) ||
      value.r < 0 ||
      value.r > 100 ||
      typeof value.u !== 'string' ||
      !/^@[a-zA-Z0-9_.-]{1,64}$/.test(value.u)
    ) {
      throw new Error();
    }

    if (
      value.b !== undefined &&
      typeof value.b !== 'string'
    ) {
      throw new Error();
    }

    if (value.k !== null) {
      if (
        value.s === 'updated_asc' ||
        value.s === 'updated_desc'
      ) {
        if (
          typeof value.k !== 'string' ||
          value.k.length > 100
        ) {
          throw new Error();
        }
      } else if (
        !Number.isSafeInteger(value.k) ||
        value.k < 0
      ) {
        throw new Error();
      }
    }

    return value;
  } catch {
    throw new DirectoryInputError(
      'Invalid continuation. Refresh the page.'
    );
  }
}

function directoryState(url) {
  const q = (url.searchParams.get('q') || '')
    .trim()
    .slice(0, 80);

  let filters;

  try {
    filters = readFilters(url);
  } catch (error) {
    throw new DirectoryInputError(error.message);
  }

  const browse = url.searchParams.get('browse') || '';
  const shortcut = discoveryById.get(browse);

  if (browse && !shortcut) {
    throw new DirectoryInputError(
      'Unknown discovery option.'
    );
  }

  if (shortcut?.category) {
    filters.categories = [
      ...new Set([
        ...filters.categories,
        shortcut.category
      ])
    ].sort();
  }

  const isSerp = Boolean(
    browse ||
    q ||
    filters.categories.length ||
    filters.location ||
    filters.price
  );

  const requested =
    url.searchParams.get('sort') ||
    shortcut?.sort ||
    (isSerp ? 'default' : 'random');

  const sort =
    isSerp && requested === 'random'
      ? 'default'
      : requested;

  if (!Object.hasOwn(SORTS, sort)) {
    throw new DirectoryInputError(
      'Unknown sorting option.'
    );
  }

  const cursor = url.searchParams.has('cursor')
    ? decodeCursor(url.searchParams.get('cursor'))
    : null;

  if (
    cursor &&
    (
      cursor.q !== q ||
      cursor.s !== sort ||
      cursor.f !== filterKey(filters) ||
      (cursor.b || '') !== browse
    )
  ) {
    throw new DirectoryInputError(
      'Search or sorting changed. Refresh the page.'
    );
  }

  const seed = cursor
    ? cursor.seed
    : crypto.getRandomValues(new Uint32Array(1))[0] %
      2147483646 + 1;

  return {
    q,
    sort,
    cursor,
    seed,
    filters,
    isSerp,
    browse
  };
}

function instagramCreatorCondition(columns) {
  if (!columns.has('social_links')) {
    return '0';
  }

  // Check stored social links only.
  // Bio and website are not used.
  return `
    EXISTS (
      WITH
        ig_data AS (
          SELECT
            CASE
              WHEN json_valid("social_links")
                THEN "social_links"
              ELSE '[]'
            END AS data
        ),

        ig_items AS (
          SELECT item.type, item.value
          FROM ig_data
          CROSS JOIN json_each(
            CASE
              WHEN json_type(data) = 'array'
                AND json_array_length(data) <= 40
                THEN data
              ELSE '[]'
            END
          ) AS item
        ),

        ig_urls AS (
          SELECT
            CASE
              WHEN type = 'text'
                THEN value
              WHEN type = 'object'
                THEN json_extract(value, '$.url')
              ELSE NULL
            END AS url
          FROM ig_items
        ),

        ig_valid AS (
          SELECT lower(url) AS url
          FROM ig_urls
          WHERE typeof(url) = 'text'
            AND length(url) <= 2048
            AND instr(url, char(0)) = 0
            AND instr(url, char(127)) = 0
            AND url NOT GLOB
              '*[' || char(1) || '-' || char(32) || ']*'
            AND (
              lower(substr(url, 1, 8)) = 'https://'
              OR lower(substr(url, 1, 7)) = 'http://'
            )
        ),

        ig_rest AS (
          SELECT
            CASE
              WHEN substr(url, 1, 8) = 'https://'
                THEN substr(url, 9)
              ELSE substr(url, 8)
            END AS rest
          FROM ig_valid
        ),

        ig_authorities AS (
          SELECT
            substr(
              rest,
              1,
              instr(
                replace(
                  replace(rest, '?', '/'),
                  '#',
                  '/'
                ) || '/',
                '/'
              ) - 1
            ) AS authority
          FROM ig_rest
        ),

        ig_hosts AS (
          SELECT
            substr(
              authority,
              1,
              instr(authority || ':', ':') - 1
            ) AS host
          FROM ig_authorities
          WHERE instr(authority, '@') = 0
            AND instr(authority, char(92)) = 0
            AND (
              instr(authority, ':') = 0
              OR (
                substr(
                  authority,
                  instr(authority, ':') + 1
                ) NOT GLOB '*[^0-9]*'

                AND length(
                  substr(
                    authority,
                    instr(authority, ':') + 1
                  )
                ) <= 5

                AND CAST(
                  substr(
                    authority,
                    instr(authority, ':') + 1
                  ) AS INTEGER
                ) BETWEEN 0 AND 65535
              )
            )
        )

      SELECT 1
      FROM ig_hosts
      WHERE host = 'instagram.com'
        OR host LIKE '%.instagram.com'
    )
  `;
}

async function directoryPage(db, state) {
  const { q, sort, seed, cursor } = state;

  const fields = await cachedQuery(
    db,
    'schema-v1',
    60000,
    () => db.prepare('PRAGMA table_info(creator)').all()
  );

  const columns = new Set(
    fields.results.map(field => field.name)
  );

  const column = name =>
    columns.has(name) ? '"' + name + '"' : 'NULL';

  const filters = filterPlan(state.filters, columns);

  if (state.browse === 'instagram') {
    filters.conditions.push(
      instagramCreatorCondition(columns)
    );
  }

  const plan = searchPlan(
    q,
    columns,
    filters.candidates
  );

  const searching = plan.bindings.length > 0;

  const parameters = [
    seed,
    ...plan.bindings,
    ...filters.bindings
  ];

  let expression;

  if (sort === 'default') {
    expression = '0';
  } else if (sort === 'random') {
    expression = searching
      ? '0'
      : '(((_creator_rowid % 2147483647) * ' +
        '(_creator_rowid % 2147483647)) % 2147483647 * ' +
        'input.seed) % 2147483647';
  } else if (
    sort === 'price_asc' ||
    sort === 'price_desc'
  ) {
    expression = `
      CASE
        WHEN ${column('subscription_type')} = 'free'
          THEN 0
        ELSE COALESCE(
          ${column('subscription_current_price_cents')},
          ${column('subscription_price_cents')},
          0
        )
      END
    `;
  } else {
    expression = column(SORTS[sort].column);
  }

  const inputs = [
    ...plan.inputs,
    ...filters.inputs
  ];

  const ctes = [
    'input AS (SELECT ? AS seed' +
    (inputs.length ? ', ' + inputs.join(', ') : '') +
    ')'
  ];

  if (searching) {
    ctes.push(...plan.ctes);
  } else {
    ctes.push(
      'creator_source AS (' +
      'SELECT creator.*, creator.rowid AS _creator_rowid, ' +
      '0 AS _relevance FROM creator' +
      (
        filters.candidates.length
          ? ' WHERE ' + filters.candidates.join(' AND ')
          : ''
      ) +
      ')'
    );
  }

  let source = plan.source;

  for (const cte of filters.ctes) {
    ctes.push(
      cte.replaceAll('FILTER_SOURCE', source)
    );

    source = 'filter_text';
  }

  const missingImages = `
    CASE
      WHEN NULLIF(trim(${column('avatar_url')}), '') IS NULL
        AND NULLIF(trim(${column('banner_url')}), '') IS NULL
        THEN 1
      ELSE 0
    END
  `;

  ctes.push(
    'ranked AS (SELECT ' +
    source +
    '.*, (' +
    expression +
    ') AS _sort_key, (' +
    missingImages +
    ') AS _image_priority FROM ' +
    source +
    ' CROSS JOIN input' +
    (
      filters.conditions.length
        ? ' WHERE ' + filters.conditions.join(' AND ')
        : ''
    ) +
    ')'
  );

  let continuation = '';

  if (cursor) {
    let secondary;
    const tail = [];

    if (cursor.k === null) {
      secondary =
        '(_sort_key IS NULL AND username > ?)';

      tail.push(cursor.u);
    } else {
      const comparison =
        SORTS[sort].direction === 'DESC' ? '<' : '>';

      secondary =
        '(_sort_key IS NULL OR _sort_key ' +
        comparison +
        ' ? OR (_sort_key = ? AND username > ?))';

      tail.push(
        cursor.k,
        cursor.k,
        cursor.u
      );
    }

    continuation =
      ' WHERE (' +
      '_image_priority > ? OR (' +
      '_image_priority = ? AND (' +
      '_relevance > ? OR (' +
      '_relevance = ? AND ' +
      secondary +
      '))))';

    parameters.push(
      cursor.m,
      cursor.m,
      cursor.r,
      cursor.r,
      ...tail
    );
  }

  const sql =
    'WITH ' +
    ctes.join(', ') +
    ' SELECT * FROM ranked' +
    continuation +
    ' ORDER BY _image_priority ASC, _relevance ASC, ' +
    '(_sort_key IS NULL) ASC, _sort_key ' +
    SORTS[sort].direction +
    ', username ASC LIMIT ' +
    (PAGE_SIZE + 1);

  const cacheKey = JSON.stringify([
    sql,
    sort === 'random'
      ? parameters
      : [0, ...parameters.slice(1)]
  ]);

  const result = await cachedQuery(
    db,
    cacheKey,
    60000,
    () => db.prepare(sql).bind(...parameters).all()
  );

  const rows = result.results.slice(0, PAGE_SIZE);
  const last = rows.at(-1);

  const next = result.results.length > PAGE_SIZE
    ? encodeCursor({
        v: 4,
        b: state.browse,
        f: filterKey(state.filters),
        m: last._image_priority,
        r: last._relevance,
        q,
        s: sort,
        seed,
        k: last._sort_key,
        u: last.username
      })
    : null;

  return { rows, next };
}

function continuationUrl(path, state, cursor) {
  const params = new URLSearchParams({ cursor });

  if (state.q) {
    params.set('q', state.q);
  }

  if (state.browse) {
    params.set('browse', state.browse);
  }

  const defaultSort =
    discoveryById.get(state.browse)?.sort || 'default';

  if (state.sort !== defaultSort) {
    params.set('sort', state.sort);
  }

  return path + '?' + filterParams(
    visibleFilters(state),
    params
  );
}

export {
  SORTS,
  DirectoryInputError,
  directoryState,
  directoryPage,
  continuationUrl
};