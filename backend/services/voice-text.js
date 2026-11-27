export const VOICE_RETRY_MESSAGE =
  'Монгол яриаг тодорхой таньж чадсангүй. Микрофондоо ойрхон, богино өгүүлбэрээр дахин хэлээрэй.';
export function validateTranscript(value) {
  if (value.language && value.language !== 'mn')
    throw Object.assign(new Error(VOICE_RETRY_MESSAGE), { status: 422 });
  if (typeof value.text !== 'string' || !value.text.trim())
    throw Object.assign(new Error('Яриа сонсогдсонгүй. Дахин хэлээрэй.'), { status: 422 });
  const text = value.text.normalize('NFC').trim();
  const letters = [...text].filter((char) => /\p{L}/u.test(char));
  const cyrillic = letters.filter((char) => /\p{Script=Cyrillic}/u.test(char)).length;
  if (
    text.includes('\uFFFD') ||
    /[\x00-\x08\x0B\x0C\x0E-\x1F]/u.test(text) ||
    letters.some((char) => !/[\p{Script=Cyrillic}\p{Script=Latin}]/u.test(char)) ||
    !letters.length ||
    (letters.length > 8 && cyrillic / letters.length < 0.45)
  )
    throw Object.assign(new Error(VOICE_RETRY_MESSAGE), { status: 422 });
  return { text: text.slice(0, 2000), language: 'mn' };
}
