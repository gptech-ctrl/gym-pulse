// Live total for the Collect fee form. Mirrors collect_payment in 20261209001400_rpc_core.sql (the server decides).
export type OfferRule = { kind: 'percent' | 'flat' | 'free_days'; value: number };

export function offerApplies(o: { applies_to: string[] | null }, planId: string): boolean {
  return !o.applies_to || o.applies_to.includes(planId);
}

export function collectTotal({ planPaise, addonPaise, offer }: { planPaise: number; addonPaise: number[]; offer: OfferRule | null }) {
  let discount = 0;
  let freeDays = 0;
  if (offer?.kind === 'percent') discount = Math.round((planPaise * offer.value) / 100);
  else if (offer?.kind === 'flat') discount = Math.min(planPaise, Math.trunc(offer.value));
  else if (offer?.kind === 'free_days') freeDays = Math.trunc(offer.value);
  const addons = addonPaise.reduce((a, b) => a + b, 0);
  return { discount, total: planPaise + addons - discount, needsPin: discount * 10 > planPaise, freeDays };
}
