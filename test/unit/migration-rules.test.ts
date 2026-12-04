import { describe, expect, it } from 'vitest';
import { checkFile, indexName, statements } from '../../src/shared/db/migration-rules.ts';

/** Правила міграцій для blue-green (spec §5): `check:migrations` і раннер індексів. */
describe('migration rules', () => {
  const rules = (step: Parameters<typeof checkFile>[0], text: string, name = '0002_x.sql') =>
    checkFile(step, name, text).map((violation) => violation.rule);

  describe('schema — лише розширяючі зміни', () => {
    it.each([
      'CREATE TABLE seasons (id int PRIMARY KEY);',
      'ALTER TABLE players ADD COLUMN country text;',
      'ALTER TABLE players ALTER COLUMN country DROP NOT NULL;',
      'ALTER TABLE players ALTER COLUMN country DROP DEFAULT;',
      "-- DROP TABLE у коментарі не рахується\nINSERT INTO t VALUES ('drop table x');",
    ])('дозволено: %s', (sql) => {
      expect(rules('schema', sql)).toEqual([]);
    });

    it.each([
      ['ALTER TABLE players DROP COLUMN nickname;', 'DROP'],
      ['DROP TABLE levels;', 'DROP'],
      ['ALTER TABLE players RENAME COLUMN nickname TO nick;', 'RENAME'],
      ['ALTER TABLE players ALTER COLUMN nickname TYPE varchar(30);', 'типу'],
      ['ALTER TABLE players ALTER COLUMN nickname SET DATA TYPE varchar(30);', 'типу'],
      ['ALTER TABLE players ALTER COLUMN nickname SET NOT NULL;', 'SET NOT NULL'],
      ['TRUNCATE score_events;', 'TRUNCATE'],
      ['CREATE INDEX players_created_idx ON players (created_at);', 'indexes'],
      ['CREATE UNIQUE INDEX p_idx ON players (nickname);', 'indexes'],
    ])('заборонено: %s', (sql, fragment) => {
      const found = rules('schema', sql);
      expect(found).toHaveLength(1);
      expect(found[0]).toContain(fragment);
    });
  });

  describe('data і seed — без DDL', () => {
    it('UPDATE/INSERT дозволено', () => {
      expect(rules('data', 'UPDATE players SET nickname = nickname;')).toEqual([]);
      expect(
        rules('seed', 'INSERT INTO levels VALUES (5, $$l5$$, 10) ON CONFLICT DO NOTHING;'),
      ).toEqual([]);
    });

    it.each(['data', 'seed'] as const)('%s: ALTER TABLE → порушення', (step) => {
      expect(rules(step, 'UPDATE t SET a = 1; ALTER TABLE t ADD COLUMN b int;')).toEqual([
        `DDL у кроці ${step}: лише зміни даних`,
      ]);
    });
  });

  describe('indexes — один CREATE INDEX CONCURRENTLY IF NOT EXISTS', () => {
    it('правильний формат', () => {
      expect(
        rules(
          'indexes',
          '-- коментар\nCREATE UNIQUE INDEX CONCURRENTLY IF NOT EXISTS a_idx ON t (a);',
        ),
      ).toEqual([]);
    });

    it.each([
      'CREATE INDEX a_idx ON t (a);',
      'CREATE INDEX CONCURRENTLY a_idx ON t (a);',
      'CREATE INDEX IF NOT EXISTS a_idx ON t (a);',
      'CREATE INDEX CONCURRENTLY IF NOT EXISTS a_idx ON t (a); CREATE INDEX CONCURRENTLY IF NOT EXISTS b_idx ON t (b);',
      'ALTER TABLE t ADD COLUMN b int;',
    ])('порушення: %s', (sql) => {
      expect(rules('indexes', sql)).toHaveLength(1);
    });

    it("legacy-файл 0001 — без CONCURRENTLY, але ім'я індексу має розбиратися", () => {
      const name = '0001_player_scores_rank.sql';
      expect(rules('indexes', 'CREATE INDEX player_scores_rank_idx ON s (a);', name)).toEqual([]);
      expect(rules('indexes', 'ALTER TABLE s ADD COLUMN b int;', name)).toEqual([
        'не CREATE INDEX <name> ON',
      ]);
    });
  });

  it("ім'я файлу і порожній файл", () => {
    expect(rules('schema', 'SELECT 1;', 'add-column.sql')).toEqual(["ім'я файлу: NNNN_назва.sql"]);
    expect(rules('data', '-- нічого\n')).toEqual(['порожній файл']);
  });

  it("indexName: ім'я з першої інструкції, у нижньому регістрі; не індекс → null", () => {
    expect(indexName('/* x */ CREATE INDEX CONCURRENTLY IF NOT EXISTS Rank_Idx ON t (a);')).toBe(
      'rank_idx',
    );
    expect(indexName('CREATE UNIQUE INDEX u_idx ON t (a)')).toBe('u_idx');
    expect(indexName('SELECT 1')).toBeNull();
    expect(indexName('')).toBeNull();
  });

  it('statements: коментарі й літерали з ";" не ріжуть інструкції', () => {
    expect(statements("INSERT INTO t VALUES ('a;b'); -- c;d\n/* e; */ SELECT 1;")).toEqual([
      "INSERT INTO t VALUES ('')",
      'SELECT 1',
    ]);
  });
});
