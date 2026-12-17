# GymPulse — Member ID and Trainer ID numbering (add-on to BUILD-SPEC.md)

> **For the AI coding tool:** this file adds to `docs/BUILD-SPEC.md`. If the two disagree on member or trainer ID numbers, follow this file. Build it as part of **Phase 1** (database), **Phase 3** (owner portal settings) and **Phase 5** (trainer profile).

## 1. What the feature does

1. For **each branch**, the owner sets the **Member ID format**.
2. For **each branch**, the owner sets the **Trainer ID format**.
3. When a new member or trainer is added, an ID is generated in that format and saved on their profile automatically. Nobody types it.

Rules:
- **Members** get their ID from the branch they join.
- **Trainers** get theirs from their **home branch**. Add a `home_branch_id` to `staff`. It's required for trainers, and if they work at several branches, the owner picks one.
- Other staff roles (front desk, housekeeping, manager) get **no ID** in this version.

## 2. The format (template)

A format is a template made of plain text plus these tokens:

| Token | Meaning | Example |
|---|---|---|
| `{SEQ:n}` | Running number, padded to `n` digits (n = 1–8). **Required, exactly once.** | `{SEQ:4}` → `0001` |
| `{YYYY}` | Year the person was added (gym time zone) | `2026` |
| `{YY}` | Two-digit year | `26` |
| `{BR}` | Branch code (new field `branches.code`, 2–5 capital letters, unique per gym) | `KDV` |

- Allowed plain text: capital letters A–Z, numbers 0–9, `-` and `/`.
- Maximum length once filled in: 20 characters.

Settings for each format:
- **Template.** Examples: `IT-{SEQ:4}`, `ITK/{YY}/{SEQ:3}`, `{BR}-T-{SEQ:3}`.
- **Next number.** Where the counter continues from. The default is 1. Gyms moving from an old system set it above their last old number, for example 1201.
- **Restart numbering every year** (on/off). When it's on, the counter goes back to 1 on 1 January. The template must then include `{YYYY}` or `{YY}`, otherwise IDs would repeat. Refuse to save without it.

Examples:
- Member, Kadavanthra branch: `IT-{SEQ:4}` → IT-0001, IT-0002 …
- Member, Edappally branch: `ITL-{YY}-{SEQ:4}`, restarting every year → ITL-26-0001 … then ITL-27-0001
- Trainer, Kadavanthra branch: `{BR}-T-{SEQ:3}` → KDV-T-001

**Defaults.** Seed every new branch with these, so adding a person is never blocked:
- Member: `{BR}-{SEQ:4}`
- Trainer: `{BR}-T-{SEQ:3}`

On the branch, show "Using the default format — set your own" until the owner saves one.

## 3. Database (Phase 1)

```sql
alter table branches add column code text not null;                 -- e.g. KDV; unique per gym
alter table branches add constraint branches_code_uq unique (gym_id, code);
alter table staff add column home_branch_id uuid references branches;
alter table staff add column staff_no text;                         -- trainer ID; null for other roles
alter table staff add constraint staff_no_uq unique (gym_id, staff_no);
-- members.member_no already exists, with unique (gym_id, member_no)

create table id_formats (
  id uuid primary key default gen_random_uuid(),
  gym_id uuid not null references gyms on delete cascade,
  branch_id uuid not null references branches on delete cascade,
  kind text not null check (kind in ('member','trainer')),
  template text not null,
  next_seq bigint not null default 1 check (next_seq >= 1),
  yearly_reset boolean not null default false,
  seq_year int,                       -- year the counter belongs to, when yearly_reset is on
  is_default boolean not null default true,
  updated_by uuid references staff, updated_at timestamptz default now(),
  unique (branch_id, kind)
);
```

**`generate_id(branch_id, kind) returns text`** (security definer; only called by the triggers below):
1. `select … from id_formats where branch_id = $1 and kind = $2 for update`. The row lock stops two people added at the same moment from getting the same number.
2. If `yearly_reset` is on and the current year (gym time zone) is not `seq_year`: set `next_seq = 1` and `seq_year` = the current year.
3. Fill in the template. If the result is already in use in this gym (possible after the format changed), add 1 and try again.
4. Save `next_seq + 1`, and return the ID.

**Triggers:**
- `before insert on members`: if `member_no` is null, set `member_no = generate_id(new.branch_id, 'member')`.
- `before insert or update of role on staff`: when the role is `trainer` and `staff_no` is null, set `staff_no = generate_id(new.home_branch_id, 'trainer')`. If the trainer has no home branch, stop with the error "Pick a home branch for this trainer".

**IDs never change once given.** Moving a member to another branch, changing a format, or a trainer changing role or leaving keeps the existing ID. IDs are never reused, even after a member or trainer is deleted.

**Who can do what (RLS / RPC):**
- Only the **owner** can change `id_formats`, through the RPC `set_id_format(branch_id, kind, template, next_seq, yearly_reset)`. It checks the template rules in section 2 and writes to `activity_log`.
- Only the **owner** can hand-edit one person's ID, through the RPC `set_person_id(kind, person_id, new_id)`. Use it to keep an existing gym's old numbers. It must be unique in the gym, needs the owner PIN when that rule is on, and is logged.
- Everyone with read access to members or staff can see the IDs.

## 4. Owner portal (Phase 3)

**Branches → Edit branch → "ID numbers" section**, and also **Settings → "ID numbers"** with a table of every branch × (Member, Trainer).

For each branch and type:
- Template field, with buttons that insert the tokens `{SEQ}`, `{YYYY}`, `{YY}` and `{BR}`. Digits for `{SEQ}` are picked from 1–8.
- Next number.
- Restart every year switch.
- **Live preview**: "Next member ID: ITL-26-0143", and the 3 IDs after that.
- Errors shown under the field: `{SEQ}` missing or used twice, a character that isn't allowed, longer than 20 characters, yearly restart without a year token.
- A warning when changing a format that has already been used: "Existing IDs stay as they are. New people get the new format from now on." The owner confirms, then it saves.
- Branch **code** field (`KDV`) on the branch form.

The staff form gets a **Home branch** field, required when the role is Trainer.

## 5. Where the IDs appear

- **Member ID:**
  - Member list and detail panel (owner portal)
  - Trainer app member list and member detail
  - Member's digital membership card, profile and receipts
  - Fee collection: the member picker, where you can also search by ID
  - Attendance list, desk check-in search, CSV reports
- **Trainer ID:**
  - Staff & roles list and detail panel
  - Trainer app profile
  - Trainer card members see ("Neethu S. · KDV-T-002")
  - Activity log, Trainers report
- **Search:** member and staff search boxes match the ID as well as name and phone.

## 6. Prototype

In `docs/prototype`, IDs are made with `'IT-' + (1200 + members.length)`. That's demo-only and can repeat a number. Don't copy it. Use the database trigger above.

## 7. Tests (must pass)

- Adding a member at a branch whose template is `IT-{SEQ:4}` and next number 1 gives `IT-0001`; the next gives `IT-0002`.
- Two members added at the same moment (parallel inserts) at the same branch get different IDs.
- With yearly restart on, the first member on 1 Jan gets `…-0001` with the new year.
- After the format changes, old IDs stay the same, new members get the new format, and nobody gets a duplicate.
- Setting next number to 1201 makes the next member `…1201`.
- A trainer gets an ID from the home branch's trainer format, and a front-desk staff member gets none. Changing a front-desk person's role to trainer gives them an ID then.
- Moving a member to another branch keeps their ID.
- A deleted member's ID is never given to anyone again.
- A manager, front desk or trainer can't change a format or hand-edit an ID (RLS/RPC refuse).
- The owner's hand-edited ID is refused if it already exists in the gym.
- The template rules in section 2 are enforced both in the UI and in `set_id_format`.
