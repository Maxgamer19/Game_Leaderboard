-- Аудит завдання 4: руйнівна зміна — стара версія під час blue-green читає цю колонку.
ALTER TABLE players DROP COLUMN nickname;
