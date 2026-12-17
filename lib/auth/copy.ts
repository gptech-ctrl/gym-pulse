import { format } from 'date-fns';

type Ctx = { ends_on?: string | null; limit?: number };

/** Friendly copy for error codes returned by the Edge Functions / demo backend (spec §9). */
export function authErrorCopy(code: string, ctx: Ctx = {}): string {
  switch (code) {
    case 'wrong_code':
      return "That code doesn't match. Check with the front desk.";
    case 'expired':
      return ctx.ends_on
        ? `Your plan ended on ${format(new Date(`${ctx.ends_on}T00:00:00`), 'd MMM')}. Renew at the desk to use the app again.`
        : 'Your plan has ended. Renew at the desk to use the app again.';
    case 'device_limit':
      return `This code is already used on ${ctx.limit ?? 2} phones. We've told the gym.`;
    case 'rate_limited':
      return 'Too many tries. Wait 15 minutes and try again.';
    case 'wrong_password':
      return "That number or email and password don't match.";
    case 'disabled':
      return 'This account is switched off. Ask the gym admin.';
    case 'no_gym':
      return "We couldn't find this gym.";
    case 'paused':
      return "This gym's app is paused for now. Please contact the gym.";
    case 'not_open':
      return "This gym isn't open on GymPulse yet. Ask at the desk.";
    case 'invalid':
      return 'Check the details and try again.';
    case 'weak_password':
      return 'Use at least 8 characters, not only numbers.';
    case 'same_password':
      return 'Choose a password different from the temporary one.';
    case 'offline':
      return "You're offline. Connect to Wi-Fi or mobile data to sign in — what you typed is kept.";
    case 'server':
      return "The gym's server didn't answer properly. Wait a minute and try again, or ask at the front desk.";
    default:
      return `The server turned this down (${code}). Try again, or ask at the front desk.`;
  }
}
