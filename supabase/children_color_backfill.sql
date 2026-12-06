-- DOP-143: backfill a per-child calendar color for existing children.
--
-- The `children.color` column was added but never populated, and new children
-- used to be inserted without a color, so screens fell back inconsistently (a
-- child could appear orange in one place and blue in another). New children are
-- now assigned a color in the app; this backfills the ones already stored.
--
-- Chooses a swatch not already used by a sibling (children that share a
-- guardian) and is idempotent: after it runs, no child has a NULL/empty color.

do $$
declare
  child_row record;
  used text[];
  chosen text;
  swatch text;
  swatches text[] := array[
    '#E69F00','#56B4E9','#009E73','#F0C808','#0072B2','#D55E00',
    '#CC79A7','#17A398','#7B2CBF','#FF6FB5','#8B5E3C','#4A5568'
  ];
begin
  for child_row in
    select c.id, c.color
      from public.children c
     where c.color is null or c.color = ''
     order by c.id
  loop
    select array_agg(distinct sibling.color)
      into used
      from public.children sibling
      join public.user_children ucs on ucs.child_id = sibling.id
     where ucs.user_id in (
             select uc.user_id
               from public.user_children uc
              where uc.child_id = child_row.id
           )
       and sibling.color is not null
       and sibling.color <> '';

    chosen := null;
    foreach swatch in array swatches loop
      if used is null or not (swatch = any(used)) then
        chosen := swatch;
        exit;
      end if;
    end loop;

    if chosen is null then
      chosen := swatches[1];
    end if;

    update public.children set color = chosen where id = child_row.id;
  end loop;
end;
$$;

notify pgrst, 'reload schema';
