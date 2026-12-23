-- Données de démonstration (clients fictifs), regroupées en UNE seule commande.
-- À exécuter après le schéma.
do $ktt$
begin

-- Données de démonstration : les deux dossiers utilisés par la page Suivi du site.
-- À ne PAS exécuter en production réelle (clients fictifs).

insert into users (id, role, full_name, company, phone, client_code) values
  ('00000000-0000-0000-0000-000000000001','client','Ndèye Fall','Boutique Ndèye Fall','+221770000001','KTT-C-0001'),
  ('00000000-0000-0000-0000-000000000002','client','Moussa Diop','SARL Diop Matériaux','+221770000002','KTT-C-0002')
on conflict do nothing;

insert into shipments (id, ktt_ref, client_id, service, mode, container_type, goods_type, goods_description, cartons, volume_m3, origin, destination, current_status, delivered_at) values
  ('10000000-0000-0000-0000-000000024871','KTT-24871','00000000-0000-0000-0000-000000000001','china_cargo','sea_lcl',null,'Textile','Textile, 38 cartons',38,4.2,'Guangzhou','Touba','formalites',null),
  ('10000000-0000-0000-0000-000000024790','KTT-24790','00000000-0000-0000-0000-000000000002','china_cargo','sea_fcl','40HC','Matériaux','Carrelage',null,null,'Foshan','Diamniadio','livree','2026-11-18 16:00+00')
on conflict do nothing;

insert into shipment_refs (shipment_id, kind, value) values
  ('10000000-0000-0000-0000-000000024871','china_cargo','CN-GZ-55102'),
  ('10000000-0000-0000-0000-000000024871','container','MSCU4471223'),
  ('10000000-0000-0000-0000-000000024871','bl','MEDU-DKR-889120'),
  ('10000000-0000-0000-0000-000000024790','container','CMAU8120456')
on conflict do nothing;

insert into shipment_events (shipment_id, status, location, occurred_at, is_estimate)
select * from (values
  ('10000000-0000-0000-0000-000000024871'::uuid,'recu_chine','Guangzhou','2026-10-21 10:00+00'::timestamptz,false),
  ('10000000-0000-0000-0000-000000024871'::uuid,'colis_enregistre','Guangzhou','2026-10-21 15:00+00',false),
  ('10000000-0000-0000-0000-000000024871'::uuid,'consolidation','Guangzhou','2026-10-28 09:00+00',false),
  ('10000000-0000-0000-0000-000000024871'::uuid,'expedition_preparee','Nansha','2026-11-02 09:00+00',false),
  ('10000000-0000-0000-0000-000000024871'::uuid,'depart_confirme','Nansha','2026-11-04 09:00+00',false),
  ('10000000-0000-0000-0000-000000024871'::uuid,'arrivee_senegal','Port de Dakar, Môle 8','2026-12-15 09:00+00',false),
  ('10000000-0000-0000-0000-000000024871'::uuid,'formalites','Dakar','2026-12-16 09:00+00',false),
  ('10000000-0000-0000-0000-000000024871'::uuid,'dedouanee','Dakar','2026-12-20 09:00+00',true),
  ('10000000-0000-0000-0000-000000024871'::uuid,'transport','Dakar → Touba','2026-12-21 09:00+00',true),
  ('10000000-0000-0000-0000-000000024871'::uuid,'livree','Touba','2026-12-22 09:00+00',true),
  ('10000000-0000-0000-0000-000000024790'::uuid,'recu_chine','Foshan','2026-09-30 09:00+00',false),
  ('10000000-0000-0000-0000-000000024790'::uuid,'colis_enregistre','Foshan','2026-09-30 12:00+00',false),
  ('10000000-0000-0000-0000-000000024790'::uuid,'expedition_preparee','Shekou','2026-10-03 09:00+00',false),
  ('10000000-0000-0000-0000-000000024790'::uuid,'depart_confirme','Shekou','2026-10-05 09:00+00',false),
  ('10000000-0000-0000-0000-000000024790'::uuid,'arrivee_senegal','Port de Dakar','2026-11-12 09:00+00',false),
  ('10000000-0000-0000-0000-000000024790'::uuid,'formalites','Dakar','2026-11-13 09:00+00',false),
  ('10000000-0000-0000-0000-000000024790'::uuid,'dedouanee','Dakar','2026-11-17 09:00+00',false),
  ('10000000-0000-0000-0000-000000024790'::uuid,'transport','Dakar → Diamniadio','2026-11-18 08:00+00',false),
  ('10000000-0000-0000-0000-000000024790'::uuid,'livree','Diamniadio','2026-11-18 16:00+00',false)
) v
where not exists (select 1 from shipment_events);

end
$ktt$;
