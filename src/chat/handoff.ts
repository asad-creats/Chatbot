/**
 * Human handoff: detecting when a visitor wants a person, and working out
 * what we can honestly promise based on office hours (Mon–Sat 9am–6pm ET).
 */
import { AGENCY } from './knowledge';

/**
 * Phrases that mean "get me a human". Deliberately NOT a bare /agent/ match:
 * "what are your buyer agent fees?" is an FAQ question, not a handoff request.
 */
const HANDOFF_PATTERNS: RegExp[] = [
  /\b(real|live|actual) (person|human|agent|people)\b/,
  /\b(talk|speak|chat|connect|put me through)\b.{0,25}\b(person|human|agent|realtor|someone|somebody|representative|rep)\b/,
  /\b(call me|give me a call|ring me|phone me|call me back|callback|call back)\b/,
  /^\s*(human|agent|person|representative|operator)( please| pls)?\s*[.!?]*\s*$/,
  /\b(are you|is this) (a )?(bot|robot|real)\b/,
  /\bi (want|need|would like|'d like) (a|an|to talk to a|to speak to a) (human|person|agent|realtor)\b/,
];

export function wantsHuman(text: string): boolean {
  const t = text.toLowerCase().replace(/\s+/g, ' ');
  return HANDOFF_PATTERNS.some((re) => re.test(t));
}

interface ZonedNow {
  weekday: number; // 0 = Sunday
  hour: number; // 0–23 (fractional minutes ignored)
  minute: number;
}

/** Current day/time in the agency's timezone (America/New_York). */
export function nowInAgencyTz(date = new Date()): ZonedNow {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: AGENCY.timezone,
    weekday: 'short',
    hour: 'numeric',
    minute: 'numeric',
    hourCycle: 'h23',
  }).formatToParts(date);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '';
  const weekday = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(get('weekday'));
  return { weekday, hour: parseInt(get('hour'), 10), minute: parseInt(get('minute'), 10) };
}

export function isOfficeOpen(date = new Date()): boolean {
  const { weekday, hour } = nowInAgencyTz(date);
  const { days, open, close } = AGENCY.officeHours;
  return days.includes(weekday) && hour >= open && hour < close;
}

/**
 * When will the next call happen? Returns "tomorrow" in the normal case, but
 * "Monday" on a Saturday evening / Sunday so we never promise a Sunday call.
 */
export function nextOpeningDay(date = new Date()): string {
  const { weekday, hour } = nowInAgencyTz(date);
  const { days, open } = AGENCY.officeHours;
  // Before opening on an open day → later today.
  if (days.includes(weekday) && hour < open) return 'this morning';
  for (let i = 1; i <= 7; i++) {
    const d = (weekday + i) % 7;
    if (days.includes(d)) {
      return i === 1 ? 'tomorrow' : ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][d];
    }
  }
  return 'tomorrow';
}

/** "Good morning / afternoon / evening" in agency time, for the luxury greeting. */
export function timeOfDay(date = new Date()): 'morning' | 'afternoon' | 'evening' {
  const { hour } = nowInAgencyTz(date);
  if (hour < 12) return 'morning';
  if (hour < 17) return 'afternoon';
  return 'evening';
}
