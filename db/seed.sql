-- Sample content for local development and demos. Everything marked "(sample)"
-- is placeholder text: replace it with the client's real details in /admin.
-- Plot rows are not seeded here: run `npm run plots:sync` (reads src/data/layout.json).

insert into public.project (
  id, name, tagline, builder_name, location_label, address, description,
  rera_number, rera_url, approval_number, disclaimer,
  whatsapp, phone, email, lead_notify_email,
  show_price, rate_unit, default_rate, control_points
) values (
  1,
  'Sample Township',
  'Gated plotted community · demo data',
  'Your Developer Pvt Ltd (sample)',
  'Jaipur (sample site)',
  'Sample address, Jaipur, Rajasthan',
  'A plotted gated community with wide internal roads, a central park, club house and temple. This text is placeholder content for the demo build.',
  'RAJ/P/2026/0000 (sample)',
  'https://rera.rajasthan.gov.in',
  'Layout approval no. 0000 (sample)',
  'All plans, areas, images and prices shown are indicative and subject to change without notice. Please verify all details, approvals and documents before purchase. This is not an offer or a contract.',
  '', '', '', '',
  true, 'sqyd', 25000,
  '[{"local":[-128.02,-85.34],"lat":26.7829298,"lng":75.6737126,"label":"SW corner"},
    {"local":[128.02,-85.34],"lat":26.7829298,"lng":75.6762874,"label":"SE corner"},
    {"local":[128.02,65.53],"lat":26.7842914,"lng":75.6762874,"label":"E corner"},
    {"local":[-128.02,85.34],"lat":26.7844702,"lng":75.6737126,"label":"NW corner"}]'
);

insert into public.amenities (name, description, icon, sort_order) values
  ('Club House', 'Community hall and indoor games', 'building-2', 1),
  ('Central Park', 'Landscaped park with walking track', 'trees', 2),
  ('Temple', 'Temple within the campus', 'landmark', 3),
  ('Kids Play Area', 'Safe play zone for children', 'toy-brick', 4),
  ('Gated Community', 'Single entry with boom barrier', 'door-closed', 5),
  ('24x7 Security', 'Guarded gate and CCTV', 'shield-check', 6),
  ('Water Supply', 'Overhead tank and underground lines', 'droplets', 7),
  ('Street Lights', 'Automated street lighting', 'lamp', 8);

insert into public.places (name, description, icon, position, camera, sort_order) values
  ('Main Entrance', 'Grand gate on the 40 ft main road', 'gate', '[0,-85.34]', '{"azimuthDeg":0,"polarDeg":58,"distance":70}', 1),
  ('Commercial Strip', 'Shop-cum-office plots facing the main road', 'shop', '[89.92,-64.01]', '{"azimuthDeg":-20,"polarDeg":55,"distance":75}', 2),
  ('Central Park', 'Green heart of the township', 'park', '[-12.19,-9.14]', '{"azimuthDeg":15,"polarDeg":50,"distance":80}', 3),
  ('Club House', 'Community hall and indoor games', 'club', '[28.96,-18.29]', '{"azimuthDeg":30,"polarDeg":55,"distance":55}', 4),
  ('Water Tank', 'Overhead water tank', 'water', '[28.96,0]', '{"azimuthDeg":45,"polarDeg":55,"distance":55}', 5),
  ('Temple', 'Temple near the north-west corner', 'temple', '[-116.59,73.15]', '{"azimuthDeg":-30,"polarDeg":55,"distance":60}', 6),
  ('Green Belt', 'Landscaped buffer along the north boundary', 'trees', '[-12.19,83.82]', '{"azimuthDeg":180,"polarDeg":60,"distance":90}', 7);

insert into public.pois (category, name, lat, lng, drive_minutes, featured, sort_order) values
  ('school', 'Public School (sample)', 26.8017, 75.6810, 6, true, 1),
  ('hospital', 'Multispeciality Hospital (sample)', 26.7537, 75.7000, 10, true, 2),
  ('transport', 'Bus Stand (sample)', 26.7927, 75.6630, 4, false, 3),
  ('transport', 'Railway Station (sample)', 26.8637, 75.7350, 22, true, 4),
  ('shopping', 'Shopping Mall (sample)', 26.8337, 75.7650, 20, false, 5),
  ('airport', 'Airport (sample)', 26.8237, 75.8450, 35, true, 6),
  ('temple', 'Old Temple (sample)', 26.7737, 75.6550, 5, false, 7),
  ('recreation', 'City Park (sample)', 26.8137, 75.6350, 9, false, 8);
