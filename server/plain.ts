/**
 * Rewrites the shares an AI write-up quotes into the words the rest of the app uses, so a founder
 * reads "about 32 to 44 in 100" instead of "between 32.4% and 43.8%". The prompt already asks for
 * plain words; this makes it hold when the model ignores that. Only shares are touched: a
 * percentage with a decimal, a range of two percentages, or a whole one followed by "of"
 * ("34% of simulated customers"). Price changes such as "25% less" are left alone.
 * Run the unmatched-number check on the original text first: rounded numbers would not match.
 */
const NUM = String.raw`(\d+(?:\.\d+)?)`
const near = (v: string) => String(Math.round(Number(v)))

export function plainShares(text: string): string {
  return (
    text
      // Ranges: "between 32.4% and 43.8%", "32.4% to 43.8%", "32.4%–43.8%", with an optional "of" after.
      .replace(new RegExp(String.raw`(?:between\s+)?${NUM}\s?%\s*(?:and|to|–|—|-)\s*${NUM}\s?%(\s+of\b)?`, 'gi'), (_m, a: string, b: string, of?: string) =>
        near(a) === near(b) ? `about ${near(a)} in 100${of ? '' : ''}` : `about ${near(a)} to ${near(b)} in 100`,
      )
      // A whole share of something: "34% of simulated customers" -> "about 34 in 100 simulated customers".
      .replace(new RegExp(String.raw`(?<![\d.])${NUM}\s?%\s+of\s+`, 'gi'), (_m, a: string) => `about ${near(a)} in 100 `)
      // Any other share with a decimal: "at 13.0%" -> "at about 13 in 100".
      .replace(new RegExp(String.raw`(?<![\d.])(\d+\.\d+)\s?%`, 'g'), (_m, a: string) => `about ${near(a)} in 100`)
      // Points with a decimal: "+11.6 pts" -> "about 12 points".
      .replace(new RegExp(String.raw`[+−-]?(\d+\.\d+)\s?(?:pts|percentage points)\b`, 'g'), (_m, a: string) => `about ${near(a)} points`)
      // "about about" when the model already wrote "about".
      .replace(/\b(about|around|roughly)\s+about\s+/gi, 'about ')
  )
}
