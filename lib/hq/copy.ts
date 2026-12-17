import { errorCopy } from '@/lib/data/copy';

/** Console copy for HQ refusal codes; anything else falls back to the app-wide copy. */
export function hqErrorCopy(code: string): string {
  switch (code) {
    case 'hq_denied': return "Your HQ role can't do that. A super admin can.";
    case 'mfa_required': return 'Your two-step check has lapsed. Sign in again.';
    case 'reason_required': return 'Write why the gym is being disabled — the gym admin and the audit log see it.';
    case 'bad_days': return 'Extend by 1 to 60 days.';
    case 'not_on_trial': return 'This gym has paid; it is not on a trial any more.';
    case 'bad_cycle': return 'Pick monthly or yearly.';
    case 'plan_not_on_sale': return 'That plan is not on sale. Put it on sale first, or pick another.';
    case 'bad_plan': return 'Check the plan: a name, both prices and every limit (at least 1).';
    case 'plan_name_taken': return 'Another plan already has that name.';
    case 'plan_in_use': return 'Gyms are on this plan or were billed for it, so it can only be hidden, not deleted.';
    case 'duplicate_payment': return 'This payment is already recorded for this gym (same reference, or the same amount, method and day without one).';
    case 'bad_method': return 'Pick how it was paid.';
    case 'bad_date': return 'Check the date.';
    case 'bad_amount': return 'Enter the amount received.';
    case 'no_owner_email': return "The gym admin has no email, so a reset link can't be sent. Ask them to sign in with their phone.";
    case 'slug_taken': return 'That web address is taken. Try another.';
    case 'email_exists': return 'Someone already has a GymPulse account with this email.';
    case 'bad_settings': return 'Check the numbers: days must be whole numbers in range.';
    case 'bad_gstin': return 'A GSTIN is 15 characters, like 32ABCDE1234F1Z5.';
    case 'title_required': return 'Give it a title.';
    case 'bad_audience': return 'Pick who should get it.';
    case 'first_admin_protected': return 'The first super admin can’t be changed or disabled.';
    case 'cannot_disable_self': return 'You can’t disable your own account.';
    case 'not_found': return 'It is not there any more. Reload the page.';
    default: return errorCopy(code);
  }
}
