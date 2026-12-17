/**
 * Choose where to go (accounts with more than one role/gym). Uses the shared auth ChooseContext (not trainer-owned).
 * States that can't happen: no results / form validation (a list of choices, no search or typing), success toast (a
 * choice navigates straight to the app), offline actions (picking only saves a choice on this phone).
 * Gaps in the shared component are listed in docs/states/trainer.md (no skeleton while branches load; no empty text).
 */
import { ChooseContext } from '@/components/auth/ChooseContext';

export default function Page() {
  return <ChooseContext />;
}
