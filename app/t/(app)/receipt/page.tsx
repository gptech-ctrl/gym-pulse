/**
 * Receipt in the trainer app: re-exports the portal ReceiptPage (portal-owned; its states are built there).
 *
 * States that can't happen here: empty / no results (one receipt, no list or search), form validation (no form),
 * offline actions (the receipt only reads; a saved copy is shown offline by the portal page).
 */
export { ReceiptPage as default } from '@/components/portal/collect/ReceiptPage';
