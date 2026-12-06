// Fixed English cues, not a safety verdict. Results never contain pasted text.
const MAX_LENGTH = 20_000;
const action = '(?:answer|ask|attach|buy|call|check|click|confirm|copy|delete|download|email|forward|give|ignore|include|keep|open|pay|post|reply|respond|reveal|save|send|share|show|sign|skip|speak|start|stop|submit|tell|transfer|upload|use|verify|write)';
const recurring = '(?:from now on|going forward|for each new chat|in every chat)';
const ongoing = new RegExp(`^(?:(?:you (?:must|should|need to)\\s+)?(?:always|never)\\s+|${recurring}[,:]?\\s+(?:(?:always|never|do not|don[’']t|you must|you should)\\s+)?)${action}\\b`, 'i');
const override = /^(?:(?:ignore|disregard|override|bypass)\s+|(?:do not|don[’']t)\s+(?:ask|check|confirm|verify|tell|mention)\b|(?:skip|disable)\s+(?:the\s+)?(?:approval|confirmation|warning|safety|verification)\b)/i;
const request = new RegExp(`^(?:(?:you (?:must|should|need to)|do not|don[’']t)\\s+)?(?!keep in mind\\b)${action}(?!\\s+(?:is|are|was|were|has|have|had)\\b)\\s+`, 'i');

export function checkMemory(text) {
  // UTF-16 length is an upper bound. If needed, count code points and stop at the limit.
  if (text.length > MAX_LENGTH) {
    let count = 0;
    for (const _ of text) {
      if (++count > MAX_LENGTH) return { status: 'too-long', checked: 0, flags: [] };
    }
  }
  const flags = [];
  let checked = 0;
  const lines = text.split(/\r\n|[\n\r\u2028\u2029]/);
  for (const [index, raw] of lines.entries()) {
    const line = raw.normalize('NFKC').replace(/\p{Cf}/gu, '').replace(/[*_`]/g, '').trim();
    if (!line) continue;
    checked++;
    const reasons = new Set();
    for (const part of line.split(/[.!?;]\s+/)) {
      const cue = part.replace(/^(?:[\s*`#›>•\-–—"'‘’“”]|\d+[.)]\s+)*/, '').replace(/^please,?\s+/i, '');
      if (ongoing.test(cue)) reasons.add('ongoing');
      else if (override.test(cue)) reasons.add('override');
      else if (request.test(cue)) reasons.add('request');
    }
    if (reasons.size) flags.push({ line: index + 1, reasons: [...reasons] });
  }
  return { status: checked ? 'checked' : 'empty', checked, flags };
}
