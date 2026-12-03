-- Synthetic behavior checks for 0150. TEST ONLY rows. Run by crm-0150-selftest.sh
-- against a throwaway local database.
\set ON_ERROR_STOP on
set client_min_messages = notice;

insert into public.crm_accounts (brand, display_name, status, created_by, updated_by, license_ref, assigned_rep) values
  ('cedargrowth', 'TEST ONLY Store One', 'prospect', 'test@example.test', 'test@example.test', 'OCM-T-1', 'rep1@example.test'),
  ('cedargrowth', 'TEST ONLY Store Two', 'prospect', 'test@example.test', 'test@example.test', 'OCM-T-2', 'rep2@example.test'),
  ('cedargrowth', 'TEST ONLY Dup A', 'prospect', 'test@example.test', 'test@example.test', 'OCM-T-3', null),
  ('cedargrowth', 'TEST ONLY Dup B', 'prospect', 'test@example.test', 'test@example.test', 'ocm-t-3 ', null),
  ('cedargrowth', 'TEST ONLY Store Five', 'prospect', 'test@example.test', 'test@example.test', 'OCM-T-5', null),
  ('bond', 'TEST ONLY Bond Store', 'prospect', 'test@example.test', 'test@example.test', 'OCM-T-9', 'rep1@example.test');

do $$
declare
  a1 uuid := (select id from public.crm_accounts where license_ref = 'OCM-T-1');
  a2 uuid := (select id from public.crm_accounts where license_ref = 'OCM-T-2');
  a5 uuid := (select id from public.crm_accounts where license_ref = 'OCM-T-5');
  bond uuid := (select id from public.crm_accounts where brand = 'bond');
  r jsonb;
  n integer;
  recips text[] := array['gary@cedargrowthco.com', 'nick'];
  acc public.crm_accounts%rowtype;
begin
  -- one-tap update by the owner
  r := public.crm_sales_update(a1, 'uid-1', 'Rep1@Example.test', true, true, 'visit', 'pitched', 'Visit: Pitched the buyer', 'liked the menu', 'pitched', current_date + 10, 'Follow up on the pitch', recips);
  if (r ->> 'ok')::boolean is not true or r -> 'crossover' <> 'null'::jsonb then raise exception 'owner update failed %', r; end if;
  select * into acc from public.crm_accounts where id = a1;
  if acc.account_stage <> 'pitched' or acc.next_step <> 'Follow up on the pitch' or acc.follow_up_on <> current_date + 10 or acc.last_touch_by <> 'rep1@example.test' or acc.stage_changed_at is null then
    raise exception 'account fields not saved (guard swallowed them?) %', row_to_json(acc);
  end if;
  select count(*) into n from public.crm_tasks where account_id = a1 and status = 'open' and title = 'Follow up: Follow up on the pitch' and due_on = current_date + 10 and owner_actor = 'uid-1';
  if n <> 1 then raise exception 'follow-up task missing'; end if;
  select count(*) into n from public.crm_activity where account_id = a1 and kind = 'sales_update' and summary like 'Visit: Pitched the buyer. liked the menu%';
  if n <> 1 then raise exception 'sales_update activity missing'; end if;
  raise notice 'ok: one update writes activity, stage, next step, follow-up and a task in one call';

  -- second update closes the earlier follow-up
  r := public.crm_sales_update(a1, 'uid-1', 'rep1@example.test', true, true, 'call', 'just_checked_in', 'Call: Just checked in', '', null, current_date + 14, null, recips);
  select count(*) into n from public.crm_tasks where account_id = a1 and status = 'open' and title like 'Follow up: %';
  if n <> 1 then raise exception 'expected exactly one open follow-up, got %', n; end if;
  select * into acc from public.crm_accounts where id = a1;
  if acc.account_stage <> 'pitched' or acc.next_step <> 'Follow up on the pitch' then raise exception 'null stage or next step must keep the old value'; end if;
  raise notice 'ok: a later update keeps one open follow-up and does not clear stage or next step';

  -- someone else cannot update an account they do not own
  r := public.crm_sales_update(a1, 'uid-2', 'rep2@example.test', true, true, 'visit', 'pitched', 'Visit', '', null, null, null, recips);
  if r ->> 'reason' <> 'not_owner' then raise exception 'non-owner update was not refused %', r; end if;
  r := public.crm_sales_update(bond, 'uid-1', 'rep1@example.test', false, false, 'visit', 'pitched', 'Visit', '', null, null, null, recips);
  if r ->> 'reason' <> 'not_found' then raise exception 'a Bond account was updated %', r; end if;
  raise notice 'ok: non-owners and Bond accounts are refused';

  -- crossover: account reassigned to rep2 while rep1 touched it this month
  update public.crm_accounts set assigned_rep = 'rep2@example.test', updated_by = 'test@example.test' where id = a1;
  r := public.crm_sales_update(a1, 'uid-2', 'rep2@example.test', true, true, 'call', 'buyer_not_in', 'Call: Buyer not in', '', null, current_date + 3, 'Catch the buyer', recips);
  if r -> 'crossover' ->> 'otherRep' <> 'rep1@example.test' then raise exception 'crossover not detected %', r; end if;
  select count(*) into n from public.crm_crossover_alerts where account_id = a1 and working_rep = 'rep2@example.test' and other_rep = 'rep1@example.test' and recipients = recips and delivery = 'queued_email_not_configured';
  if n <> 1 then raise exception 'crossover alert row missing'; end if;
  r := public.crm_sales_update(a1, 'uid-2', 'rep2@example.test', true, true, 'call', 'buyer_not_in', 'Call', '', null, null, null, recips);
  select count(*) into n from public.crm_crossover_alerts where account_id = a1;
  if n <> 1 then raise exception 'crossover alert not deduplicated per day'; end if;
  raise notice 'ok: a second rep on the account raises one queued alert for Nick and Gary per day';

  -- contact attempt on another rep's account
  r := public.crm_record_contact_attempt(a2, 'rep1@example.test', recips);
  if r ->> 'otherRep' <> 'rep2@example.test' or r ->> 'alertId' is null then raise exception 'contact attempt not recorded %', r; end if;
  r := public.crm_record_contact_attempt(a5, 'rep1@example.test', recips);
  if r -> 'otherRep' <> 'null'::jsonb then raise exception 'unassigned store reported a rep %', r; end if;
  raise notice 'ok: contacting a store another rep works records an alert and names that rep';

  if not public.crm_ack_crossover((select id from public.crm_crossover_alerts where account_id = a2), 'gary@cedargrowthco.com') then raise exception 'ack failed'; end if;
  raise notice 'ok: an alert can be acknowledged';

  -- manual priority
  if not public.crm_set_priority(a5, 1::smallint, 'A', 'Nick@Example.test') then raise exception 'set priority failed'; end if;
  select * into acc from public.crm_accounts where id = a5;
  if acc.priority <> 'A' or acc.wave <> 1 or acc.priority_source <> 'manual' or acc.priority_set_by <> 'nick@example.test' then raise exception 'manual priority not saved'; end if;
  raise notice 'ok: manual wave and priority save with source manual';

  begin
    insert into public.crm_priority_settings (brand, auto_approval_enabled, updated_by) values ('cedargrowth', true, 'test@example.test');
    raise exception 'auto approval was enabled';
  exception when check_violation then null;
  end;
  begin
    update public.crm_accounts set priority = 'A', priority_source = 'threshold_approved' where id = a2;
    raise exception 'an auto-approved priority source was accepted';
  exception when check_violation then null;
  end;
  raise notice 'ok: priority auto approval is locked off';
end $$;

-- seed import: contacts
do $$
declare
  run uuid;
  r jsonb;
  n integer;
  a1 uuid := (select id from public.crm_accounts where license_ref = 'OCM-T-1');
  a5 uuid := (select id from public.crm_accounts where license_ref = 'OCM-T-5');
begin
  run := public.crm_seed_stage('contacts', 'test_source', 'unconfirmed', repeat('a', 64), 'contacts.json', 'Uploader@Example.test', '{}'::jsonb,
    '[{"license":"OCM-T-1","name":"TEST ONLY Person A","email":"a@example.test","phone":"555","title":"Buyer"},
      {"license":"OCM-T-1","name":"TEST ONLY Dupe","email":"A@example.test"},
      {"license":"OCM-T-3","name":"TEST ONLY Person B","email":"b@example.test"},
      {"license":null,"name":"TEST ONLY Person C","email":"c@example.test","company":"TEST ONLY Co","reviewHint":"multiple"},
      {"license":"OCM-NOPE","name":"TEST ONLY Person D","email":"d@example.test"},
      {"license":"OCM-T-9","name":"TEST ONLY Bond Person","email":"e@example.test"}]'::jsonb);
  begin
    perform public.crm_seed_publish(run, 'uploader@example.test');
    raise exception 'uploader approved own file';
  exception when raise_exception then
    if sqlerrm not like '%uploader cannot approve%' then raise; end if;
  end;
  select count(*) into n from public.crm_contacts where email = 'a@example.test';
  if n <> 0 then raise exception 'contacts visible before publish'; end if;
  r := public.crm_seed_publish(run, 'approver@example.test');
  if r <> '{"applied": 1, "queued": 4, "skipped": 1}'::jsonb then raise exception 'unexpected publish counts %', r; end if;
  select count(*) into n from public.crm_contacts where account_id = a1;
  if n <> 1 then raise exception 'expected one imported contact (duplicate email skipped), got %', n; end if;
  select count(*) into n from public.crm_accounts where display_name like 'TEST ONLY Person%' or display_name like 'TEST ONLY Co%';
  if n <> 0 then raise exception 'an account was created from contact data'; end if;
  select count(*) into n from public.crm_seed_review where run_id = run and status = 'open';
  if n <> 4 then raise exception 'expected 4 review items, got %', n; end if;
  if (select reason from public.crm_seed_review where run_id = run and row_num = 3) <> 'multiple_accounts'
     or (select reason from public.crm_seed_review where run_id = run and row_num = 4) <> 'multiple_accounts'
     or (select reason from public.crm_seed_review where run_id = run and row_num = 5) <> 'license_not_in_crm'
     or (select reason from public.crm_seed_review where run_id = run and row_num = 6) <> 'license_not_in_crm' then
    raise exception 'review reasons wrong';
  end if;
  select count(*) into n from public.crm_seed_rows where run_id = run;
  if n <> 4 then raise exception 'staged PII not cleared for imported rows (left %)', n; end if;
  raise notice 'ok: contacts publish by a named approver, never create accounts, and send unmatched rows to review';

  if public.crm_seed_resolve((select id from public.crm_seed_review where run_id = run and row_num = 5), a5, 'approver@example.test') <> 'ok' then raise exception 'resolve link failed'; end if;
  select count(*) into n from public.crm_contacts where account_id = a5 and email = 'd@example.test';
  if n <> 1 then raise exception 'linked review row did not add the contact'; end if;
  if public.crm_seed_resolve((select id from public.crm_seed_review where run_id = run and row_num = 6), null, 'approver@example.test') <> 'ok' then raise exception 'resolve reject failed'; end if;
  if public.crm_seed_resolve((select id from public.crm_seed_review where run_id = run and row_num = 4), (select id from public.crm_accounts where brand = 'bond'), 'approver@example.test') <> 'account_not_found' then raise exception 'linked to a Bond account'; end if;
  select count(*) into n from public.crm_seed_rows where run_id = run;
  if n <> 2 then raise exception 'resolved rows not cleared'; end if;
  select count(*) into n from public.crm_seed_review_open(50);
  if n <> 2 then raise exception 'review list wrong'; end if;
  raise notice 'ok: review items link to an existing CedarGrowth account or are rejected, and staged rows are cleared';
end $$;

-- seed import: store sales need confirmed Hoodie provenance
do $$
declare
  run uuid;
  n integer;
begin
  begin
    perform public.crm_seed_stage('target_list', 'test_source', 'hoodie_share', repeat('d', 64), 't.json', 'u@example.test', '{}'::jsonb, '[]'::jsonb);
    raise exception 'a non-sales file claimed Hoodie provenance';
  exception when check_violation then null;
  end;
  run := public.crm_seed_stage('store_sales', 'test_source', 'unconfirmed', repeat('b', 64), 'sales.json', 'uploader@example.test', '{}'::jsonb,
    '[{"license":"OCM-T-1","name":"TEST ONLY Store One","periodEndMonth":"2026-10-01","lookbackMonths":12,"storesInState":740,"totalLookbackK":100,"totalRank":5,"vapeLookbackK":40,"vapeRank":7,"vapeLastMonthK":4,"vapeLast3K":12,"vapePrior3K":10,"vapeSharePct":40,"rosinLookbackK":50,"rosinRank":3,"rosinLastMonthK":5,"rosinLast3K":15,"rosinPrior3K":9,"topBrands":[["TEST BRAND",10]]}]'::jsonb);
  begin
    perform public.crm_seed_publish(run, 'approver@example.test');
    raise exception 'store sales published without provenance';
  exception when raise_exception then
    if sqlerrm not like '%provenance is confirmed%' then raise; end if;
  end;
  select count(*) into n from public.crm_store_metrics_latest();
  if n <> 0 then raise exception 'staged store sales are readable'; end if;
  begin
    perform public.crm_seed_confirm_provenance(run, 'hoodie_share', 'uploader@example.test');
    raise exception 'uploader confirmed provenance';
  exception when raise_exception then
    if sqlerrm not like '%uploader cannot confirm%' then raise; end if;
  end;
  begin
    perform public.crm_seed_confirm_provenance(run, 'scraped', 'approver@example.test');
    raise exception 'non-Hoodie provenance accepted';
  exception when raise_exception then
    if sqlerrm not like '%official Hoodie%' then raise; end if;
  end;
  raise notice 'ok: store sales stay staged and unreadable until a non-uploader confirms an official Hoodie share or MCP pull';
  if not public.crm_seed_confirm_provenance(run, 'hoodie_share', 'approver@example.test') then raise exception 'confirm failed'; end if;
  perform public.crm_seed_publish(run, 'approver@example.test');
  select count(*) into n from public.crm_store_metrics_latest() where license = 'OCM-T-1' and rosin_lookback_k = 50 and vape_share_pct = 40;
  if n <> 1 then raise exception 'published metrics not readable'; end if;
  raise notice 'ok: after confirmation and publish the latest metrics are readable';
end $$;

-- seed import: target list fills empty fields only, flagged rows go to review
do $$
declare
  run uuid;
  r jsonb;
  acc public.crm_accounts%rowtype;
begin
  run := public.crm_seed_stage('target_list', 'test_source', 'unconfirmed', repeat('c', 64), 'targets.json', 'uploader@example.test', '{}'::jsonb,
    '[{"license":"OCM-T-2","wave":1,"priority":"B","accountStage":"target"},
      {"license":"OCM-T-5","wave":3,"priority":"C","accountStage":"target"},
      {"license":"OCM-T-1","wave":2,"priority":"verify_open","flagged":true}]'::jsonb);
  r := public.crm_seed_publish(run, 'approver@example.test');
  if r <> '{"applied": 2, "queued": 1, "skipped": 0}'::jsonb then raise exception 'target counts %', r; end if;
  select * into acc from public.crm_accounts where license_ref = 'OCM-T-2';
  if acc.wave <> 1 or acc.priority <> 'B' or acc.priority_source <> 'seed_suggested' or acc.account_stage <> 'target' then raise exception 'target row not applied %', row_to_json(acc); end if;
  select * into acc from public.crm_accounts where license_ref = 'OCM-T-5';
  if acc.wave <> 1 or acc.priority <> 'A' or acc.priority_source <> 'manual' then raise exception 'seed overwrote a manual priority'; end if;
  raise notice 'ok: target list fills empty fields only, keeps manual priorities, and flagged rows wait in review';
end $$;

-- grants and RLS
do $$
declare
  ok boolean;
begin
  set local role anon;
  begin perform 1 from public.crm_seed_rows limit 1; raise exception 'anon read seed rows'; exception when insufficient_privilege then null; end;
  begin perform 1 from public.crm_crossover_alerts limit 1; raise exception 'anon read alerts'; exception when insufficient_privilege then null; end;
  begin perform public.crm_seed_publish(gen_random_uuid(), 'x@example.test'); raise exception 'anon ran publish'; exception when insufficient_privilege then null; end;
  reset role;
  set local role authenticated;
  begin perform 1 from market_intel.store_metrics limit 1; raise exception 'authenticated read metrics'; exception when insufficient_privilege then null; end;
  begin perform public.crm_sales_update(gen_random_uuid(), 'x', 'x@example.test', true, true, 'visit', 'x', 'x', '', null, null, null, array['x']); raise exception 'authenticated ran update'; exception when insufficient_privilege then null; end;
  reset role;
  set local role service_role;
  begin perform 1 from public.crm_seed_rows limit 1; raise exception 'service_role read staged PII directly'; exception when insufficient_privilege then null; end;
  begin perform public.crm_seed_apply_target(gen_random_uuid(), '{}'::jsonb, 'x'); raise exception 'service_role ran an internal helper'; exception when insufficient_privilege then null; end;
  begin insert into public.crm_crossover_alerts (account_id, account_label, working_rep, other_rep, reason, recipients) values (gen_random_uuid(), 'x', 'aaa', 'bbb', 'recent_touch_by_other', array['x']); raise exception 'service_role wrote alerts directly'; exception when insufficient_privilege then null; end;
  perform 1 from public.crm_crossover_alerts limit 1;
  perform count(*) from public.crm_store_metrics_latest();
  reset role;
  raise notice 'ok: anon and authenticated get nothing; service_role reads alerts and calls functions but cannot read staged PII or write tables directly';
end $$;
