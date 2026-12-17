import type { Metadata } from 'next';
import { LegalPage } from '@/components/site/LegalPage';

export const metadata: Metadata = { title: 'Privacy policy' };

export default function PrivacyPage() {
  return (
    <LegalPage title="Privacy policy">
      <p>
        GymPulse gives gyms a member app, a trainer app and a Gym admin portal. This policy explains what we keep about you, why, and what you
        can ask for. It is written for India&rsquo;s Digital Personal Data Protection Act, 2023.
      </p>

      <h2>Who is responsible</h2>
      <p>
        <b>Your gym</b> decides what to collect about its members and staff and is responsible for it (the &ldquo;data fiduciary&rdquo;).
        <b> GymPulse</b> stores and processes that data for the gym, on its instructions (the &ldquo;data processor&rdquo;). For a gym
        owner&rsquo;s own account, GymPulse is responsible.
      </p>

      <h2>What we keep</h2>
      <ul>
        <li>Members: name, mobile number, optional email, gender, date of birth, height, weight, goal, emergency contact, photo if added.</li>
        <li>Health notes you or the gym add (for example &ldquo;knee pain&rdquo;). Only the gym admin and staff the gym admin allows can see them. They are never put in notifications.</li>
        <li>Membership, payments and receipts; check-ins; workout, diet, water and body logs you enter; feedback, ratings and event entries.</li>
        <li>Staff: name, mobile number, email, role, shifts and checklist ticks.</li>
        <li>Device details needed to sign you in on up to the gym&rsquo;s limit of phones, and push notification addresses if you turn push on.</li>
        <li>Basic error reports (without phone numbers or codes) so we can fix problems.</li>
      </ul>

      <h2>Why</h2>
      <p>
        To run your membership: sign-in, check-in, plans from your trainer, fee reminders, receipts and the gym&rsquo;s messages. We do
        not sell personal data, show ads, or share it with anyone except the services that host GymPulse (database and hosting in data
        centres used by Supabase and our web host) under contract.
      </p>

      <h2>How long</h2>
      <p>
        Data is kept while you are a member and afterwards for as long as the gym needs it, for example receipts for tax records. You can
        ask the gym to delete your personal data at any time (see below).
      </p>

      <h2>Your rights</h2>
      <ul>
        <li><b>See your data:</b> ask your gym; the gym admin can download everything kept about you.</li>
        <li><b>Correct it:</b> change your details in the app (Profile) or ask the gym.</li>
        <li><b>Delete it:</b> ask the gym. Your name, phone, health notes, photos, logs and app account are deleted. Payments and receipts stay for the gym&rsquo;s accounts without your name.</li>
        <li><b>Withdraw consent</b> for optional things (push, leaderboard) in the app at any time.</li>
        <li><b>Complain:</b> to your gym first; if it is not resolved, write to us at support@gympulse.app. You can also approach the Data Protection Board of India.</li>
      </ul>

      <h2>Children</h2>
      <p>Members under 18 need a parent or guardian&rsquo;s consent, which the gym collects when they join.</p>

      <h2>Cookies and storage</h2>
      <p>
        We only use what the apps need to work: a sign-in cookie, your theme, and data saved on your phone so the app opens offline.
        Signing out clears what was saved for you on that phone. No advertising or tracking cookies.
      </p>

      <h2>Security</h2>
      <p>
        Data is encrypted in transit, each gym&rsquo;s data is kept apart by database rules, app codes are stored scrambled (hashed), and
        important actions are recorded in an activity log the gym admin can see.
      </p>

      <h2>Changes</h2>
      <p>If we change this policy in a way that matters, we will tell gym owners in the portal before it takes effect.</p>
    </LegalPage>
  );
}
