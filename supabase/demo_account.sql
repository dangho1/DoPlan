-- DOP-94: seed the App Store review / demo account.
--
-- Setup (one time):
--   1. Supabase → Authentication → Users → Add user
--        e-mail:  demo@doplan.app   (use a real mailbox you control)
--        password: choose a strong one and store it in App Store Connect
--        tick "Auto Confirm User" so review can sign in immediately
--   2. If you used a different address, edit `demo_email` below.
--   3. Run this script in the Supabase SQL editor (service role by default).
--
-- Everything below is demo data with fixed ids, so re-running replaces the
-- previous demo family instead of duplicating it. Real families are untouched.

do $$
declare
  demo_email text := 'demo@doplan.se';
  demo_user uuid;
  child_one uuid := 'd0d0d0d0-0001-4000-8000-000000000001';
  child_two uuid := 'd0d0d0d0-0002-4000-8000-000000000002';
begin
  select id into demo_user
    from auth.users
   where lower(email) = lower(demo_email);

  if demo_user is null then
    raise exception
      'No auth user for %. Create it in Authentication → Users first.', demo_email;
  end if;

  -- Profile: searchable = false so demo never shows up in other families'
  -- search results.
  update public.user_profiles
     set email = demo_email,
         display_name = 'Demo Parent',
         first_name = 'Demo',
         last_name = 'Parent',
         birth_date = date '1988-05-14',
         age = extract(year from age(current_date, date '1988-05-14')),
         phone_number = null,
         is_searchable = false,
         color = '#2E6B55'
   where user_id = demo_user;

  if not found then
    insert into public.user_profiles (
      user_id, email, display_name, first_name, last_name,
      birth_date, age, is_searchable, username, color
    ) values (
      demo_user, demo_email, 'Demo Parent', 'Demo', 'Parent',
      date '1988-05-14', extract(year from age(current_date, date '1988-05-14')),
      false, 'demo_parent', '#2E6B55'
    );
  end if;

  -- Children (cascades remove their events, expenses, contacts, activities).
  delete from public.children where id in (child_one, child_two);

  insert into public.children (id, name, date_of_birth, color, currency, created_by) values
    (child_one, 'Alma', date '2016-03-12', '#E8895B', 'SEK', demo_user),
    (child_two, 'Nils', date '2019-09-02', '#5B8CE8', 'SEK', demo_user);

  insert into public.user_children (user_id, child_id) values
    (demo_user, child_one),
    (demo_user, child_two);

  -- A normal-looking week of calendar events, relative to today so the demo
  -- never looks stale.
  insert into public.calendar_events
    (activity_name, child_id, user_id, start_time, end_time, event_type, location, notes)
  values
    ('School drop-off', child_one, demo_user,
      (current_date + time '08:00')::timestamptz,
      (current_date + time '08:30')::timestamptz,
      'school', 'Sturegatan 12', null),
    ('Football practice', child_one, demo_user,
      (current_date + time '17:30')::timestamptz,
      (current_date + time '19:00')::timestamptz,
      'activity', 'Riverside pitch', 'Remember the blue kit'),
    ('Dentist', child_two, demo_user,
      ((current_date + 1) + time '09:15')::timestamptz,
      ((current_date + 1) + time '10:00')::timestamptz,
      'appointment', 'Vasa Dental', null),
    ('Piano lesson', child_two, demo_user,
      ((current_date + 1) + time '16:00')::timestamptz,
      ((current_date + 1) + time '16:45')::timestamptz,
      'activity', 'Music school', null),
    ('Family dinner', child_one, demo_user,
      ((current_date + 2) + time '18:00')::timestamptz,
      ((current_date + 2) + time '19:30')::timestamptz,
      'family', 'Home', null);

  -- Custody pattern: demo parent has both children Monday–Thursday.
  insert into public.custody_schedules (user_id, child_id, days_of_week, color)
  values
    (demo_user, child_one, array[0, 1, 2, 3], '#E8895B'),
    (demo_user, child_two, array[0, 1, 2, 3], '#5B8CE8')
  on conflict (user_id, child_id)
  do update set days_of_week = excluded.days_of_week, color = excluded.color;

  -- Expenses, including one already marked paid, so the balance card shows
  -- a realistic "who owes whom".
  insert into public.expenses
    (child_id, user_id, description, amount, date, payer, payer_user_id, category, paid)
  values
    (child_one, demo_user, 'Football club fee', 450, current_date - 12, 'Demo Parent', demo_user, 'activities', true),
    (child_one, demo_user, 'Winter boots', 699, current_date - 5, 'Demo Parent', demo_user, 'clothes', false),
    (child_two, demo_user, 'Dentist visit', 350, current_date - 2, 'Demo Parent', demo_user, 'health', false);

  -- Contacts.
  insert into public.contacts (child_id, name, role, phone_number, email, created_by)
  values
    (child_one, 'Ms. Lind', 'Teacher', '+46 8 123 456', 'lind@school.example', demo_user),
    (child_one, 'Coach Erik', 'Football coach', '+46 70 555 0101', null, demo_user),
    (child_two, 'Dr. Nyström', 'Dentist', '+46 8 987 654', null, demo_user);

  -- Weekly activities (Monday = 0, the app's convention).
  insert into public.recurring_activities
    (child_id, user_id, activity_name, activity_type, location, color,
     days_of_week, start_time, end_time, is_active)
  values
    (child_one, demo_user, 'Football', 'sports', 'Riverside pitch', '#E8895B',
      array[0, 2], time '17:30', time '19:00', true),
    (child_two, demo_user, 'Piano', 'music', 'Music school', '#5B8CE8',
      array[1], time '16:00', time '16:45', true);

  raise notice 'Demo family seeded for % (%)', demo_email, demo_user;
end;
$$;
