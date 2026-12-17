import { ChooseContext } from '@/components/auth/ChooseContext';

/**
 * Pick which gym / role to open when one sign-in has several. States live in components/auth/ChooseContext.
 * States that can't happen here: no results (the list is short, no search) and validation (no typing).
 */
export default function Page() {
  return <ChooseContext />;
}
