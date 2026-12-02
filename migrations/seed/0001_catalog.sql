-- Довідники зі spec §3 (мій список). Повторний запуск оновлює назви й очки.
INSERT INTO levels (id, name, points) VALUES
  (0, 'level 0', 10),
  (1, 'level 1', 10),
  (2, 'level 2', 30),
  (3, 'level 3', 50),
  (4, 'level 4', 20)
ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name, points = EXCLUDED.points;

INSERT INTO monsters (id, name, points) VALUES
  (0, 'entity0', 3),
  (1, 'entity1', 5),
  (2, 'entity2', 5),
  (3, 'entity3', 7),
  (4, 'entity4', 10)
ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name, points = EXCLUDED.points;
