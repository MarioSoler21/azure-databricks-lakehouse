-- Base mínima con la misma forma que la de la app. Todos los datos son inventados.
create table public."Clientes" ("ID_Cliente" serial primary key, "Codigo" text, "RTN" text, direccion text,
  departamento text, propietario text, token text);
create table public."Producto" ("ID_Producto" serial primary key, "Nombre_Producto" text, "Categoria" text,
  "Familia" text, "Unidad_Medida" text default 'LIBRA');
create table public."Pedido" ("ID_Pedido" serial primary key, "ID_Cliente" int references public."Clientes",
  "Fecha_Creacion" timestamptz, "Fecha_Entrega" date, "Tipo_Pedido" text, notas text, estado text);
create table public."Detalle_Pedido" ("ID_Pedido" int references public."Pedido", "ID_Producto" int references public."Producto",
  "Cantidad" int, primary key ("ID_Pedido", "ID_Producto"));
create table public.producto_precio ("ID_Producto" int, precio_hnl numeric, vigente_desde date);

insert into public."Clientes" ("Codigo", "RTN", direccion, departamento, propietario, token)
  select 'SECRETO-codigo-' || i, 'SECRETO-rtn', 'SECRETO-direccion', case when i % 2 = 0 then ' Cortés' else 'YORO' end,
         'SECRETO-propietario', 'SECRETO-token' from generate_series(1, 20) i;
insert into public."Producto" ("Nombre_Producto", "Categoria") select 'Producto ' || i, 'Pollo' from generate_series(1, 30) i;
insert into public."Pedido" ("ID_Cliente", "Fecha_Creacion", "Fecha_Entrega", "Tipo_Pedido", notas, estado)
  select 1 + (i * 7) % 20, d + interval '10 hours', d::date + 2, 'App', 'SECRETO-nota', case when i % 9 = 0 then null else 'entregado' end
  from generate_series(1, 300) i, lateral (select timestamptz '2026-07-06 00:00-06' + (i / 5) * interval '1 day' as d) x
  where extract(dow from d) <> 0;
insert into public."Detalle_Pedido" select p."ID_Pedido", pr, 1 + (p."ID_Pedido" * pr) % 30
  from public."Pedido" p, lateral (select distinct 1 + (p."ID_Pedido" * k * 3) % 30 as pr from generate_series(1, 4) k) x;
insert into public.producto_precio values (1, 50, '2026-01-01'), (1, 60, '2026-08-01'), (4, 40, '2026-01-01');
