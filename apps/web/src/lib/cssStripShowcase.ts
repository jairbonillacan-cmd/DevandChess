/**
 * Strips unused `@layer showcase { ... }` rule blocks from CSS while preserving:
 * - Deterministic `@layer theme, base, reset, tokens, themes, atomic, presets, motion, nav, components, showcase, utilities;` order declarations
 * - Statement forms (`@layer showcase;`)
 * - 100% of every other CSS layer (`theme`, `base`, `reset`, `tokens`, `themes`, `atomic`, `presets`, `motion`, `nav`, `components`, `utilities`).
 */
export function stripShowcaseLayerBlocks(css: string): string {
  if (!css.includes('@layer')) return css;

  let out = '';
  let i = 0;
  const len = css.length;

  while (i < len) {
    // Preserve comments intact
    if (css[i] === '/' && css[i + 1] === '*') {
      const end = css.indexOf('*/', i + 2);
      if (end === -1) {
        out += css.slice(i);
        break;
      }
      out += css.slice(i, end + 2);
      i = end + 2;
      continue;
    }

    // Preserve string literals intact
    if (css[i] === '"' || css[i] === "'") {
      const quote = css[i];
      let j = i + 1;
      while (j < len) {
        if (css[j] === '\\') {
          j += 2;
          continue;
        }
        if (css[j] === quote) {
          j++;
          break;
        }
        j++;
      }
      out += css.slice(i, j);
      i = j;
      continue;
    }

    // Detect `@layer showcase { ... }` block (NOT `@layer ..., showcase, ...;` and NOT `@layer showcase;`)
    if (css[i] === '@' && css.slice(i, i + 6).toLowerCase() === '@layer') {
      const afterAtLayer = css[i + 6];
      if (afterAtLayer && /\s/.test(afterAtLayer)) {
        let cursor = i + 6;
        while (cursor < len && /\s/.test(css[cursor])) cursor++;
        if (css.slice(cursor, cursor + 8).toLowerCase() === 'showcase') {
          let afterName = cursor + 8;
          const nextBoundary = css[afterName];
          if (!nextBoundary || /[\s{]/.test(nextBoundary)) {
            while (afterName < len && /\s/.test(css[afterName])) afterName++;
            if (css[afterName] === '{') {
              // Skip the entire brace-balanced `@layer showcase { ... }` block
              let depth = 0;
              let scan = afterName;
              while (scan < len) {
                const ch = css[scan];
                if (ch === '/' && css[scan + 1] === '*') {
                  const commentEnd = css.indexOf('*/', scan + 2);
                  scan = commentEnd === -1 ? len : commentEnd + 2;
                  continue;
                }
                if (ch === '"' || ch === "'") {
                  const q = ch;
                  scan++;
                  while (scan < len) {
                    if (css[scan] === '\\') {
                      scan += 2;
                      continue;
                    }
                    if (css[scan] === q) {
                      scan++;
                      break;
                    }
                    scan++;
                  }
                  continue;
                }
                if (ch === '{') {
                  depth++;
                } else if (ch === '}') {
                  depth--;
                  if (depth === 0) {
                    scan++;
                    break;
                  }
                }
                scan++;
              }
              i = scan;
              continue;
            }
          }
        }
      }
    }

    out += css[i];
    i++;
  }

  return out;
}
