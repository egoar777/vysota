-- Только для новой пустой базы. На существующей plaza24 ничего выполнять не нужно.
BEGIN;
CREATE EXTENSION IF NOT EXISTS btree_gist;

CREATE TABLE users (
  id serial PRIMARY KEY,
  login text NOT NULL UNIQUE,
  password_hash text NOT NULL
);
CREATE TABLE zones (
  id serial PRIMARY KEY,
  name text NOT NULL,
  description text NOT NULL,
  x real NOT NULL, z real NOT NULL, yaw real NOT NULL,
  target_x real NOT NULL, target_z real NOT NULL
);
CREATE TABLE seats (
  id serial PRIMARY KEY,
  zone_id integer NOT NULL REFERENCES zones,
  code text NOT NULL UNIQUE
);
CREATE TABLE bookings (
  id serial PRIMARY KEY,
  user_id integer NOT NULL REFERENCES users,
  seat_id integer NOT NULL REFERENCES seats,
  starts_at timestamptz NOT NULL,
  ends_at timestamptz NOT NULL,
  cancelled_at timestamptz,
  CHECK (isfinite(starts_at) AND isfinite(ends_at) AND starts_at < ends_at),
  EXCLUDE USING gist (seat_id WITH =, tstzrange(starts_at, ends_at, '[)') WITH &&)
    WHERE (cancelled_at IS NULL)
);
CREATE INDEX bookings_user ON bookings(user_id, starts_at);

INSERT INTO zones(name, description, x, z, yaw, target_x, target_z) VALUES
  ('Открытый зал', 'Общие столы для работы в команде.', 0, 2, 0, 0, -1.35),
  ('Тихий кабинет', 'Четыре места за стеклянной перегородкой.', -10, 2.5, -1.57, -12, 2.5),
  ('Переговорная', 'Отдельная комната для восьми человек.', 9.65, 6.2, 2.1, 12, 7.5),
  ('Панорама', 'Кабинет на одного с видом на город.', -2, 9, 3.14, -2, 11);

INSERT INTO seats(zone_id, code)
  SELECT zone, prefix || '-' || lpad(num::text, 2, '0')
  FROM (VALUES (1, 'A', 36), (2, 'B', 4), (3, 'M', 1), (4, 'P', 1)) AS config(zone, prefix, total)
  CROSS JOIN LATERAL generate_series(1, total) AS num;
COMMIT;
