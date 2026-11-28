// Lightweight, dependency-free matching for the attendance faculty picker.
// It ranks exact and prefix matches above substring/typo-tolerant matches and returns
// the original-string positions needed to highlight a match in the UI.

export type FacultyOption = {
  facultyId: number;
  label: string;
  fullName: string;
  surname: string;
};

export type FacultyMatch = FacultyOption & {
  score: number;
  matchedIndices: number[];
};

type FoldedText = { text: string; indices: number[] };
type TextMatch = { score: number; indices: number[] };

// Fold accents/punctuation while keeping a map back to the original characters.
// "Arriza, Juan" becomes "arriza juan", but highlighted indices still point at
// the original string shown in the suggestion row.
function foldWithMap(value: string): FoldedText {
  let text = "";
  const indices: number[] = [];
  let pendingSpace = false;

  for (let i = 0; i < value.length; i++) {
    const foldedChar = value[i]
      .normalize("NFKD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase();
    const letters = Array.from(foldedChar).filter((ch) => /[a-z0-9]/.test(ch));

    if (letters.length > 0) {
      if (pendingSpace && text.length > 0) {
        text += " ";
        indices.push(i);
      }
      for (const letter of letters) {
        text += letter;
        indices.push(i);
      }
      pendingSpace = false;
    } else if (text.length > 0) {
      pendingSpace = true;
    }
  }

  const start = text.length - text.trimStart().length;
  const end = text.length - text.trimEnd().length;
  return {
    text: text.slice(start, text.length - end),
    indices: indices.slice(start, indices.length - end),
  };
}

function fold(value: string): string {
  return foldWithMap(value).text;
}

function contiguousIndices(start: number, length: number): number[] {
  return Array.from({ length }, (_unused, index) => start + index);
}

function editDistance(left: string, right: string): number {
  if (left === right) return 0;
  if (left.length === 0) return right.length;
  if (right.length === 0) return left.length;

  let previous = Array.from({ length: right.length + 1 }, (_unused, index) => index);
  for (let i = 1; i <= left.length; i++) {
    const current = [i];
    for (let j = 1; j <= right.length; j++) {
      const substitution = previous[j - 1] + (left[i - 1] === right[j - 1] ? 0 : 1);
      current[j] = Math.min(previous[j] + 1, current[j - 1] + 1, substitution);
    }
    previous = current;
  }
  return previous[right.length];
}

// Match one visible string. All returned indices refer to the original string,
// not the folded comparison string.
export function matchText(value: string, query: string): TextMatch | null {
  const normalizedQuery = fold(query);
  const folded = foldWithMap(value);
  if (!normalizedQuery || folded.text.length === 0) return null;

  const text = folded.text;
  let best: TextMatch | null = null;

  function consider(score: number, foldedIndices: number[]) {
    if (!best || score > best.score) {
      best = {
        score,
        indices: foldedIndices
          .filter((index) => index >= 0 && index < folded.indices.length)
          .map((index) => folded.indices[index]),
      };
    }
  }

  if (text === normalizedQuery) {
    consider(1000, contiguousIndices(0, text.length));
  } else if (text.startsWith(normalizedQuery)) {
    consider(900 - Math.min(30, (text.length - normalizedQuery.length) * 0.5), contiguousIndices(0, normalizedQuery.length));
  }

  const substringIndex = text.indexOf(normalizedQuery);
  if (substringIndex >= 0) {
    consider(
      650 - Math.min(40, substringIndex * 2 + (text.length - normalizedQuery.length) * 0.25),
      contiguousIndices(substringIndex, normalizedQuery.length),
    );
  }

  let position = 0;
  for (const word of text.split(" ")) {
    if (word.length > 0) {
      if (word === normalizedQuery) {
        consider(880, contiguousIndices(position, word.length));
      } else if (word.startsWith(normalizedQuery)) {
        consider(
          820 - Math.min(30, (word.length - normalizedQuery.length) * 0.5),
          contiguousIndices(position, normalizedQuery.length),
        );
      } else if (normalizedQuery.length >= 3) {
        const distance = editDistance(normalizedQuery, word);
        const allowance = normalizedQuery.length <= 3 ? 1 : normalizedQuery.length <= 6 ? 2 : 3;
        if (distance > 0 && distance <= allowance && distance < word.length) {
          consider(500 - distance * 80, contiguousIndices(position, word.length));
        }
      }
    }
    position += word.length + 1;
  }

  return best;
}

// Rank real faculty columns for the autocomplete dropdown. Exact/prefix hits
// outrank substring hits, which outrank typo-tolerant matches.
export function findFacultyMatches(
  options: FacultyOption[],
  query: string,
  limit = 6,
): FacultyMatch[] {
  const normalizedQuery = fold(query);

  if (!normalizedQuery) {
    return [...options]
      .sort((a, b) => a.fullName.localeCompare(b.fullName))
      .slice(0, limit)
      .map((option) => ({ ...option, score: 0, matchedIndices: [] }));
  }

  return options
    .map((option) => {
      const fields = [
        { value: option.fullName, weight: 1 },
        { value: option.surname, weight: 0.98 },
        { value: option.label, weight: 0.94 },
      ];
      let score = -1;
      for (const field of fields) {
        const match = matchText(field.value, query);
        if (match) score = Math.max(score, match.score * field.weight);
      }
      if (score < 250) return null;

      // Highlight characters in the name that is actually rendered.
      const highlight = matchText(option.fullName, query);
      return { ...option, score, matchedIndices: highlight?.indices ?? [] };
    })
    .filter((match): match is FacultyMatch => match !== null)
    .sort((a, b) => b.score - a.score || a.fullName.localeCompare(b.fullName))
    .slice(0, limit);
}
