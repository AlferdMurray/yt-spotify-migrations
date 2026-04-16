import axios from "axios";

const STRIP_PATTERNS = [
  /\((official|lyric|lyrics|audio|video|visualizer|remaster(?:ed)?|hq|hd|4k|8k|sped up|slowed(?:\s*\+\s*reverb)?|reverb|karaoke|live|performance|clean|explicit|shorts?|music video)[^)]+\)/gi,
  /\[(official|lyric|lyrics|audio|video|visualizer|remaster(?:ed)?|hq|hd|4k|8k|sped up|slowed(?:\s*\+\s*reverb)?|reverb|karaoke|live|performance|clean|explicit|shorts?|music video)[^\]]+\]/gi,
];

const STOP_WORDS = new Set([
  "the",
  "a",
  "an",
  "and",
  "feat",
  "featuring",
  "ft",
  "official",
  "video",
  "audio",
  "lyrics",
  "lyric",
  "topic",
  "music",
]);

interface SpotifySearchTrack {
  id: string;
  name: string;
  uri: string;
  external_urls: { spotify: string };
  artists: { name: string }[];
  album: { name: string; images?: { url: string }[] };
  duration_ms: number;
}

interface SpotifySearchResponse {
  tracks: {
    items: SpotifySearchTrack[];
  };
}

export interface YtSpotifyMatchResult {
  track: SpotifySearchTrack | null;
  confidence: number;
  searchQuery: string;
  matchStrategy: string;
  matchNotes: string;
}

function normalizeWhitespace(value: string): string {
  return value.replace(/\s+/g, " ").trim();
}

function stripNoise(value: string): string {
  let cleaned = value;

  for (const pattern of STRIP_PATTERNS) {
    cleaned = cleaned.replace(pattern, " ");
  }

  return normalizeWhitespace(
    cleaned
      .replace(/\b(?:official|lyrics?|audio|video|visualizer|topic|remaster(?:ed)?|hq|hd|4k|8k)\b/gi, " ")
      .replace(/[|/]+/g, " ")
      .replace(/[~]+/g, " ")
      .replace(/\s+-\s+/g, " - ")
      .replace(/[^\w\s'-]/g, " ")
  );
}

function titleCaseFromSplit(title: string): { possibleArtist: string | null; possibleTitle: string } {
  const dashParts = title.split(/\s+-\s+/).map((part) => normalizeWhitespace(part)).filter(Boolean);

  if (dashParts.length >= 2) {
    const [left, ...rest] = dashParts;
    return {
      possibleArtist: left,
      possibleTitle: normalizeWhitespace(rest.join(" - ")),
    };
  }

  return {
    possibleArtist: null,
    possibleTitle: title,
  };
}

function tokenize(value: string): string[] {
  return normalizeWhitespace(value.toLowerCase())
    .split(/[^a-z0-9]+/i)
    .map((token) => token.trim())
    .filter((token) => token.length > 1 && !STOP_WORDS.has(token));
}

function jaccardSimilarity(source: string[], candidate: string[]): number {
  if (source.length === 0 || candidate.length === 0) {
    return 0;
  }

  const sourceSet = new Set(source);
  const candidateSet = new Set(candidate);
  let shared = 0;

  for (const token of sourceSet) {
    if (candidateSet.has(token)) {
      shared += 1;
    }
  }

  const unionSize = new Set([...sourceSet, ...candidateSet]).size;
  return unionSize === 0 ? 0 : shared / unionSize;
}

function sequenceBonus(source: string, candidate: string): number {
  const normalizedSource = source.toLowerCase();
  const normalizedCandidate = candidate.toLowerCase();

  if (normalizedSource === normalizedCandidate) {
    return 1;
  }

  if (normalizedCandidate.includes(normalizedSource) || normalizedSource.includes(normalizedCandidate)) {
    return 0.75;
  }

  return 0;
}

function getTitleScore(sourceTitle: string, candidateTitle: string): number {
  const sourceTokens = tokenize(sourceTitle);
  const candidateTokens = tokenize(candidateTitle);
  const tokenScore = jaccardSimilarity(sourceTokens, candidateTokens);
  const phraseScore = sequenceBonus(stripNoise(sourceTitle), stripNoise(candidateTitle));

  return Math.max(tokenScore, phraseScore);
}

function getArtistScore(sourceArtists: string[], candidateArtists: string[]): number {
  const sourceTokens = tokenize(sourceArtists.join(" "));
  const candidateTokens = tokenize(candidateArtists.join(" "));

  if (sourceTokens.length === 0) {
    return 0.5;
  }

  const overlap = jaccardSimilarity(sourceTokens, candidateTokens);
  const phraseScore = sourceArtists.some((artist) =>
    candidateArtists.some((candidateArtist) =>
      stripNoise(candidateArtist).toLowerCase().includes(stripNoise(artist).toLowerCase()) ||
      stripNoise(artist).toLowerCase().includes(stripNoise(candidateArtist).toLowerCase())
    )
  ) ? 1 : 0;

  return Math.max(overlap, phraseScore);
}

function buildSearchQueries(youtubeTitle: string, youtubeArtistName?: string | null): string[] {
  const cleanedTitle = stripNoise(youtubeTitle);
  const cleanedArtist = stripNoise(youtubeArtistName || "");
  const { possibleArtist, possibleTitle } = titleCaseFromSplit(cleanedTitle);
  const inferredArtist = cleanedArtist || possibleArtist || "";
  const baseTitle = possibleTitle || cleanedTitle;

  const candidates = [
    normalizeWhitespace(`${inferredArtist} ${baseTitle}`),
    normalizeWhitespace(`${baseTitle} ${inferredArtist}`),
    baseTitle,
    cleanedTitle,
  ];

  if (possibleArtist) {
    candidates.push(normalizeWhitespace(`${possibleArtist} ${possibleTitle}`));
  }

  return [...new Set(candidates.filter((value) => value.length >= 2))].slice(0, 5);
}

function scoreCandidate(
  sourceTitle: string,
  sourceArtists: string[],
  candidateTrack: SpotifySearchTrack
): { confidence: number; notes: string } {
  const titleScore = getTitleScore(sourceTitle, candidateTrack.name);
  const artistScore = getArtistScore(
    sourceArtists,
    candidateTrack.artists.map((artist) => artist.name)
  );

  const karaokePenalty = /karaoke|tribute/i.test(candidateTrack.name) ? 18 : 0;
  const livePenalty = /live/i.test(candidateTrack.name) && !/live/i.test(sourceTitle) ? 10 : 0;
  const confidence = Math.max(
    0,
    Math.min(100, Math.round((titleScore * 0.72 + artistScore * 0.28) * 100 - karaokePenalty - livePenalty))
  );

  const notes = `title ${Math.round(titleScore * 100)} / artist ${Math.round(artistScore * 100)}`;
  return { confidence, notes };
}

export async function searchSpotifyTrack(
  accessToken: string,
  youtubeTitle: string,
  youtubeArtistName?: string | null
): Promise<YtSpotifyMatchResult> {
  const queries = buildSearchQueries(youtubeTitle, youtubeArtistName);
  const sourceArtists = [youtubeArtistName || titleCaseFromSplit(stripNoise(youtubeTitle)).possibleArtist || ""].filter(Boolean);

  let bestMatch: {
    track: SpotifySearchTrack | null;
    confidence: number;
    searchQuery: string;
    matchNotes: string;
  } = {
    track: null,
    confidence: 0,
    searchQuery: queries[0] || youtubeTitle,
    matchNotes: "No candidates returned",
  };

  for (const query of queries) {
    const params = new URLSearchParams({
      q: query,
      type: "track",
      limit: "5",
      market: "US",
    });

    try {
      const response = await axios.get<SpotifySearchResponse>(
        `https://api.spotify.com/v1/search?${params.toString()}`,
        {
          headers: {
            Authorization: `Bearer ${accessToken}`,
          },
        }
      );

      for (const candidate of response.data.tracks.items) {
        const scored = scoreCandidate(youtubeTitle, sourceArtists, candidate);

        if (scored.confidence > bestMatch.confidence) {
          bestMatch = {
            track: candidate,
            confidence: scored.confidence,
            searchQuery: query,
            matchNotes: scored.notes,
          };
        }
      }
    } catch (error) {
      console.error(`Spotify search failed for query "${query}":`, error);
    }
  }

  if (!bestMatch.track || bestMatch.confidence < 45) {
    return {
      track: null,
      confidence: bestMatch.confidence,
      searchQuery: bestMatch.searchQuery,
      matchStrategy: "multi-query-score",
      matchNotes: bestMatch.matchNotes,
    };
  }

  return {
    track: bestMatch.track,
    confidence: bestMatch.confidence,
    searchQuery: bestMatch.searchQuery,
    matchStrategy: "multi-query-score",
    matchNotes: bestMatch.matchNotes,
  };
}
