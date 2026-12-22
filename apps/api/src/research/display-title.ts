/**
 * A thesis is presented in the language it was written in, whatever the language
 * of the interface. Mixed and undetected ones count as Arabic, like most of the
 * corpus. Mirrors I18nService.writtenLanguage() in the web app.
 */
export function displayTitle(item: { language: string; titleAr: string | null; titleEn: string | null }): string {
  return (item.language === 'en' ? item.titleEn ?? item.titleAr : item.titleAr ?? item.titleEn) ?? '';
}

/** The same choice in SQL, for a column that comes in both languages (title or abstract). */
export function writtenLanguageSql(alias: string, column: 'title' | 'abstract'): string {
  const [ar, en] = [`${alias}.${column}_ar`, `${alias}.${column}_en`];
  return `CASE WHEN ${alias}.language = 'en' THEN COALESCE(${en}, ${ar}) ELSE COALESCE(${ar}, ${en}) END`;
}
