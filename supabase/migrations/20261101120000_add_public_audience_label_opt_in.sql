-- Public "Popular with ages 25-34" label on an ad's page.
--
-- Off by default. The ad's owner opts in per ad. The label text itself is only
-- ever written by the analytics sync (service role) or an admin, so an owner
-- cannot type their own text onto a public page. The consent time is set by the
-- database, not by the browser, so it is a truthful record.

begin;

alter table public.ads
  add column if not exists show_audience_label boolean not null default false,
  add column if not exists audience_label_consent_at timestamptz,
  add column if not exists audience_label text;

create or replace function public.guard_ad_audience_label()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if tg_op = 'INSERT' then
    if auth.uid() is not null and not public.user_is_admin() then
      new.audience_label := null;
    end if;
    new.audience_label_consent_at :=
      case when new.show_audience_label then now() else null end;
  else
    -- Only the sync job (no signed-in user) or an admin may change the text.
    if auth.uid() is not null and not public.user_is_admin() then
      new.audience_label := old.audience_label;
    end if;
    -- Consent time follows the switch.
    if new.show_audience_label is distinct from old.show_audience_label then
      new.audience_label_consent_at :=
        case when new.show_audience_label then now() else null end;
    else
      new.audience_label_consent_at := old.audience_label_consent_at;
    end if;
  end if;

  -- Switched off means nothing is shown, whoever made the change.
  if not new.show_audience_label then
    new.audience_label := null;
  end if;
  return new;
end;
$$;

drop trigger if exists guard_ad_audience_label on public.ads;
create trigger guard_ad_audience_label
  before insert or update on public.ads
  for each row execute function public.guard_ad_audience_label();

commit;
