alter table blogs
  alter column author_name set default 'ShipBees',
  alter column author_role set default 'ShipBees Editorial Team';

update blogs
set author_name = 'ShipBees'
where author_name = 'Shipray';

update blogs
set author_role = 'ShipBees Editorial Team'
where author_role = 'Shipray Editorial Team';
