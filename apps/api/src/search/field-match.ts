import { normalizeName } from '../ingest/ingest.service';
import { corruptLamAlef } from './arabic-query';

/** The parts of a record a search can be limited to. */
export const SEARCH_FIELDS = ['title', 'keywords', 'author', 'supervisor', 'abstract'] as const;
export type SearchField = (typeof SEARCH_FIELDS)[number];

export function isSearchField(value: unknown): value is SearchField {
  return SEARCH_FIELDS.includes(value as SearchField);
}

/** normalizeName() in SQL, so stored text and query agree on hamza, ة, ى and diacritics. */
function normalizeSql(expression: string): string {
  // translate() deletes the characters of its second argument that have no counterpart in the third.
  return `translate(lower(${expression}), 'أإآةى\u064B\u064C\u064D\u064E\u064F\u0650\u0651\u0652\u0640', 'اااهي')`;
}

/**
 * One SQL condition per field: true when every word of the query appears in it.
 *
 * Words match anywhere inside the stored ones, so "قيادة" finds "القيادة" and a
 * first name finds the whole name. A person must match within a single name:
 * two authors contributing one word each are not a match.
 *
 * @param alias  alias of the research table in the surrounding query
 * @param push   registers a query parameter and returns its placeholder
 * @param anyWord  accept any word instead of all of them
 */
export function fieldConditions(
  alias: string,
  query: string,
  push: (value: unknown) => string,
  anyWord = false,
): Record<SearchField, string> {
  // Only letters and digits survive, so no LIKE wildcard can come from the user.
  const words = [...new Set(normalizeName(query).split(/[^\p{L}\p{N}]+/u).filter(Boolean))];
  const significant = words.filter((word) => word.length >= 2);
  // Each word is tried as typed and as the corpus's broken PDF fonts spell it.
  const patterns = (significant.length > 0 ? significant : words).map((word) =>
    [...new Set([word, corruptLamAlef(word)])].map((spelling) => push(`%${spelling}%`)));

  const matches = (text: string): string =>
    patterns.length === 0
      ? 'false'
      : `(${patterns
          .map((spellings) => `(${spellings.map((p) => `${text} LIKE ${p}`).join(' OR ')})`)
          .join(anyWord ? ' OR ' : ' AND ')})`;

  const person = (roles: string): string =>
    `EXISTS (SELECT 1 FROM research_authors fra JOIN authors fa ON fa.id = fra.author_id
             WHERE fra.research_id = ${alias}.id AND fra.role IN (${roles})
               AND ${matches(normalizeSql(`concat_ws(' ', fa.full_name_ar, fa.full_name_en)`))})`;

  return {
    title: matches(normalizeSql(`concat_ws(' ', ${alias}.title_ar, ${alias}.title_en)`)),
    abstract: matches(normalizeSql(`concat_ws(' ', ${alias}.abstract_ar, ${alias}.abstract_en)`)),
    keywords: `EXISTS (SELECT 1 FROM (
                 SELECT string_agg(fk.normalized, ' ') AS terms
                 FROM research_keywords frk JOIN keywords fk ON fk.id = frk.keyword_id
                 WHERE frk.research_id = ${alias}.id) fkw
               WHERE ${matches('fkw.terms')})`,
    author: person(`'author'`),
    supervisor: person(`'supervisor', 'co_supervisor'`),
  };
}
