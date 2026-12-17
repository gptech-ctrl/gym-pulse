import type { Metadata } from 'next';
import { LegalPage } from '@/components/site/LegalPage';

export const metadata: Metadata = { title: 'Terms' };

export default function TermsPage() {
  return (
    <LegalPage title="Terms">
      <p>These terms apply to gyms that use GymPulse and to their staff and members who use its apps.</p>

      <h2>For gyms</h2>
      <ul>
        <li>GymPulse is a paid service agreed with each gym. A new gym account opens to members and staff once we activate it. If the account is paused, the gym&rsquo;s apps show a paused page, and nothing is deleted.</li>
        <li>You are responsible for the data you add about members and staff, for having their consent, and for answering their requests (see our privacy policy). The portal lets the gym admin download or delete a member&rsquo;s data.</li>
        <li>Keep gym admin and staff passwords and the gym admin PIN private. Staff accounts act on the gym&rsquo;s behalf.</li>
        <li>Receipts are made from the payments you record. You remain responsible for your taxes and invoices.</li>
        <li>You may stop at any time. Ask us for an export of your gym&rsquo;s data before you leave.</li>
      </ul>

      <h2>For members and staff</h2>
      <ul>
        <li>Your gym gives you access. Your membership itself (fees, refunds, rules of the gym) is between you and the gym.</li>
        <li>Do not share your app code. It works on a limited number of phones, and the gym is told about extra phones.</li>
        <li>Workout and diet plans come from your trainer or from you. They are not medical advice; check with a doctor if you have a health condition.</li>
      </ul>

      <h2>Fair use</h2>
      <p>Don&rsquo;t try to get into another gym&rsquo;s or person&rsquo;s data, overload the service, or use it for anything unlawful. We may suspend accounts that do.</p>

      <h2>Service</h2>
      <p>
        We work to keep GymPulse available and your data backed up, but the service is provided as it is. We are not liable for indirect
        losses, and our total liability to a gym is limited to the fees it paid us in the last 12 months.
      </p>

      <h2>Changes and law</h2>
      <p>
        We will tell gym owners in the portal before changes that matter take effect. These terms are governed by the laws of India, with
        courts in Kochi, Kerala having jurisdiction.
      </p>
    </LegalPage>
  );
}
