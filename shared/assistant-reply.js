// Also applied when displaying old history, without changing saved messages.
export function cleanAssistantReply(text) {
  const seen = new Set();
  return text
    .split('\n')
    .filter((line) => {
      const key = line.trim();
      if (!key) return true;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .join('\n')
    .trim();
}
