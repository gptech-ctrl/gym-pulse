import { statusCopy } from '@/lib/portal/errors';

/** Friendly text for rpcError codes. */
export function errorCopy(code: string): string {
  const s = statusCopy(code);
  if (s) return s;
  switch (code) {
    case 'forbidden': return "Your account isn't allowed to do that. Ask the gym admin if you need it.";
    case 'offline': return "You're offline. Connect to Wi-Fi or mobile data and try again.";
    case 'server': return "The gym's server didn't answer properly. Wait a minute and try again.";
    case 'timeout': return 'The connection is too slow. Try again in a moment.';
    case 'signed_out': return 'Your session expired. Sign in again to carry on — what you typed is kept.';
    case 'wrong_pin': return 'That PIN is not right.';
    case 'pin_not_set': return 'Set a gym admin PIN in Settings → Security first.';
    case 'pin_locked': return 'Too many wrong PINs. Try again in 15 minutes.';
    case 'already_frozen': return 'This membership is already frozen for those dates.';
    case 'balance_due': return 'Collect the balance due before selling a new plan.';
    case 'branch_has_members': return 'This branch still has members. Move them to another branch first.';
    case 'last_branch': return 'Keep at least one branch open.';
    case 'invalid': return 'Some details are not valid. Check and try again.';
    case 'duplicate': return 'That already exists.';
    case 'bad_value': return 'That number looks wrong. Check it and try again.';
    case 'bad_day': return "You can't log a day in the future.";
    case 'already_applied': return "You've already applied for this.";
    case 'phone_exists': return 'A member with this phone number already exists.';
    case 'wrong_qr': return "That sticker isn't on this gym's checklist.";
    case 'scan_qr': return 'Scan the sticker on the spot to tick this one.';
    case 'photo_required': return 'Add a photo to tick this one.';
    case 'photo_too_big': return 'That photo is too big. Try again.';
    case 'text_required': return 'Write a few words about it.';
    case 'plan_name': return 'Give the plan a name.';
    case 'no_days': return 'Add at least one day.';
    case 'day_name': return 'Every day needs a name.';
    case 'exercise_name': return 'Every exercise needs a name.';
    case 'bad_kcal': return 'Calories should be between 800 and 6000.';
    case 'name_required': return 'Enter a name.';
    case 'phone_required': return 'Enter a 10-digit mobile number.';
    case 'bad_date': return 'Check the date.';
    case 'unknown_staff': return 'Pick someone from the list.';
    case 'unknown_trainer': return 'Pick a trainer from the list.';
    case 'already_member': return 'This enquiry is already a member.';
    case 'lead_converted': return 'This enquiry has joined as a member and stays in Joined.';
    case 'branch_required': return 'Pick a branch.';
    case 'title_required': return 'Give it a title.';
    case 'bad_audience': return 'Pick who should get it.';
    case 'bad_send_at': return 'Pick a time in the next 90 days.';
    case 'already_fixed': return 'This one is already fixed.';
    case 'task_name': return 'Give the task a name.';
    case 'bad_task': return 'Check the slot, who does it and the proof.';
    case 'bad_category': return 'Pick a category.';
    case 'bad_amount': return 'Enter the amount.';
    case 'bad_range': return 'Pick a range of up to 13 months.';
    case 'bad_email': return 'One of the emails is not right. Check it and try again.';
    case 'too_many_emails': return 'Add up to 5 emails.';
    case 'email_required': return 'Add an email — your staff profile has none.';
    case 'event_name': return 'Give the event a name.';
    case 'bad_fee': return 'Check the fee.';
    case 'bad_file': return 'Pick a photo or a PDF.';
    case 'upload_failed': return 'The file did not upload. Try again.';
    case 'nothing_to_save': return 'Nothing changed.';
    default: return `The server turned this down (${code}). Try again, or tell the gym the code in brackets.`;
  }
}

/** A page could not load: what happened and how to fix it. */
export function explainLoad(code: string): { what: string; fix: string } {
  const st = statusCopy(code);
  if (st) return { what: st, fix: code.startsWith('feature_off:') ? 'The gym admin can move to a bigger plan from Subscription.' : 'Open Subscription, or contact GymPulse support.' };
  switch (code) {
    case 'offline':
      return { what: "You're offline, and this page hasn't been opened on this device before.", fix: 'Connect to Wi-Fi or mobile data, then tap Retry. Pages you opened before still work offline.' };
    case 'timeout':
      return { what: 'The connection is too slow to load this page.', fix: 'Move closer to the Wi-Fi or switch to mobile data, then tap Retry.' };
    case 'forbidden':
      return { what: "Your account can't open this page.", fix: "It needs a permission your role doesn't have. Ask the gym admin to give it to you, or go back to the home page." };
    case 'signed_out':
      return { what: 'Your session expired.', fix: "Sign in again. You'll come back to this page, and anything you typed is kept." };
    case 'server':
      return { what: "The gym's server didn't answer properly.", fix: 'Wait a minute and tap Retry. If it keeps happening, reload the page or contact GymPulse support.' };
    default:
      return { what: `The server turned this page down (${code}).`, fix: 'Tap Retry. If it happens again, tell the gym admin or GymPulse support the code in brackets.' };
  }
}

/** Server error codes that belong to one form field, so the message can sit under that field. */
const FIELD_OF: Record<string, string> = {
  name_required: 'name', phone_required: 'phone', phone_exists: 'phone', bad_date: 'date', unknown_staff: 'staff',
  unknown_trainer: 'trainer', branch_required: 'branch', title_required: 'title', bad_audience: 'audience',
  bad_send_at: 'send_at', task_name: 'name', bad_category: 'category', bad_amount: 'amount', bad_range: 'range',
  event_name: 'name', bad_fee: 'fee', bad_file: 'file', plan_name: 'name', day_name: 'day', exercise_name: 'exercise',
  bad_kcal: 'kcal', text_required: 'text', bad_value: 'value', wrong_pin: 'pin', pin_locked: 'pin', duplicate: 'name',
};
export const fieldOf = (code: string): string | undefined => FIELD_OF[code];
