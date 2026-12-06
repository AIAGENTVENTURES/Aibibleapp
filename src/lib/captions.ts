/** Strip caption timing lines from .vtt/.srt files so only the spoken words remain. */
export function captionsToText(raw: string): string {
  return raw
    .replace(/\r/g, "")
    .split("\n")
    .filter((l) => l.trim() && !/^WEBVTT/.test(l) && !/^\d+$/.test(l.trim()) && !/-->/.test(l) && !/^(NOTE|STYLE|Kind:|Language:)/.test(l))
    .map((l) => l.replace(/<[^>]+>/g, "").trim())
    .filter((l, i, arr) => l !== arr[i - 1])
    .join(" ");
}
