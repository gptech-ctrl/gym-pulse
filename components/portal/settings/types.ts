export type Theme = 'light' | 'dark' | 'auto';
export type Rules = { owner_pin?: boolean; signout_after_shift?: boolean; strong_passwords?: boolean };
export type SettingsData = {
  gym: {
    id: string; slug: string; name: string; short_name: string | null; tagline: string | null; phone: string | null; whatsapp: string | null; address: string | null;
    weekly_off: number[]; grace_days: number; pt_cancel_hours: number;
    gst_enabled: boolean; gstin: string | null; gst_legal_name: string | null; gst_address: string | null; gst_rate_bp: number; gst_sac: string; gst_inclusive: boolean; member_color: string; trainer_color: string; member_theme: Theme; trainer_theme: Theme;
    logo_path: string | null; rules: Rules; pin_set: boolean;
  };
  is_owner: boolean;
  branches: { id: string; name: string }[];
  holidays: { id: string; day: string; name: string; half_day: boolean; branch_id: string | null; branch: string | null }[];
  log: { at: string; who: string | null; action: string; entity: string | null }[];
};
export type StaffUser = {
  id: string; name: string; role: string; status: string; phone: string; email: string | null; sign_in: 'email' | 'phone';
  has_account: boolean; must_change_password: boolean; last_sign_in: string | null; branches: string[];
};
