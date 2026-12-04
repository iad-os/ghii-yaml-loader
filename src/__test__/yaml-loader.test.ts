import { copyFileSync, existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import yamlLoader from '../yaml-loader.js';

describe('Ghii Yaml Loader', () => {
  it('export a function', () => {
    expect(typeof yamlLoader).toBe('function');
  });

  describe('to create a loader', () => {
    it('create a file loader from yaml file - check if is a function', async () => {
      const yamlFileLoader = yamlLoader(
        {
          throwOnError: false,
        },
        import.meta.dirname,
        'test.yaml',
      );
      expect(typeof yamlFileLoader).toBe('function');
    });

    it('attempt to read not existent file throw Error', async () => {
      await expect(
        yamlLoader(
          {
            throwOnError: true,
          },
          import.meta.dirname,
          'test_not_exist.yaml',
        )(),
      ).rejects.toBeInstanceOf(Error);
    });
    it('attempt to read not existent file with no throw Error options', async () => {
      await expect(
        yamlLoader(
          {
            throwOnError: false,
          },
          import.meta.dirname,
          'test_not_exist.yaml',
        )(),
      ).resolves.toStrictEqual({});
    });

    it('attempt to read a folder throw Error', async () => {
      await expect(
        yamlLoader(
          {
            throwOnError: true,
          },
          import.meta.dirname,
        )(),
      ).rejects.toBeInstanceOf(Error);
    });
    it('attempt to read a folder with no throw Error', async () => {
      expect(
        await yamlLoader(
          {
            throwOnError: false,
          },
          import.meta.dirname,
        )(),
      ).toStrictEqual({});
    });

    it('create a file loader from yaml file', async () => {
      const content = await yamlLoader(
        {
          throwOnError: true,
        },
        import.meta.dirname,
        'test.yaml',
      )();
      expect(content).toStrictEqual({
        foo: {
          ciao: 'mondo',
        },
      });
    });

    it('create a file loader from yaml file removed after init', async () => {
      const src = path.join(import.meta.dirname, '../__test__/test.yaml');
      const copy = path.join(import.meta.dirname, '../__test__/test-temp-copy.yaml');
      if (existsSync(copy)) rmSync(copy);
      copyFileSync(src, copy);
      const fileLoader = yamlLoader(
        {
          throwOnError: true,
        },
        import.meta.dirname,
        'test-temp-copy.yaml',
      );
      rmSync(copy);
      await expect(fileLoader()).rejects.toBeInstanceOf(Error);
    });
    it('create a file loader from yaml file removed after init with no throw', async () => {
      const src = path.join(import.meta.dirname, '../__test__/test.yaml');
      const copy = path.join(import.meta.dirname, '../__test__/test-temp-copy.yaml');
      if (existsSync(copy)) rmSync(copy);
      copyFileSync(src, copy);
      const fileLoader = yamlLoader(
        {
          throwOnError: false,
        },
        import.meta.dirname,
        'test-temp-copy.yaml',
      );
      rmSync(copy);
      await expect(fileLoader()).resolves.toStrictEqual({});
    });
  });
  describe('YAML parsing (YAML 1.2 Core schema)', () => {
    const tmp = mkdtempSync(path.join(tmpdir(), 'ghii-yaml-loader-'));
    afterAll(() =>
      rmSync(tmp, {
        recursive: true,
        force: true,
      }),
    );

    const load = (content: string, throwOnError = true) => {
      const file = path.join(tmp, `${Math.random().toString(36).slice(2)}.yaml`);
      writeFileSync(file, content);
      return yamlLoader(
        {
          throwOnError,
          logger: () => {},
        },
        file,
      )();
    };

    it('does not apply merge keys (<< is a plain key)', async () => {
      await expect(load('base: &base\n  host: localhost\nprod:\n  <<: *base\n  port: 443\n')).resolves.toStrictEqual({
        base: {
          host: 'localhost',
        },
        prod: {
          '<<': {
            host: 'localhost',
          },
          port: 443,
        },
      });
    });

    it('keeps anchors and aliases', async () => {
      await expect(load('base: &base\n  host: localhost\nprod: *base\n')).resolves.toStrictEqual({
        base: {
          host: 'localhost',
        },
        prod: {
          host: 'localhost',
        },
      });
    });

    it('reads timestamps as strings', async () => {
      await expect(load('releaseDate: 2020-01-01\nupdatedAt: 2020-01-01T10:00:00Z\n')).resolves.toStrictEqual({
        releaseDate: '2020-01-01',
        updatedAt: '2020-01-01T10:00:00Z',
      });
    });

    it('parses YAML 1.2 Core scalars', async () => {
      await expect(
        load('a: yes\nb: On\nc: true\nd: 0755\ne: 0o755\nf: 0x1F\ng: 0b101\nh: 1_000\ni: ~\nj: .inf\n'),
      ).resolves.toStrictEqual({
        a: 'yes',
        b: 'On',
        c: true,
        d: 755,
        e: 493,
        f: 31,
        g: '0b101',
        h: '1_000',
        i: null,
        j: Number.POSITIVE_INFINITY,
      });
    });

    it.each([
      '!!timestamp 2020-01-01',
      '!!binary aGVsbG8=',
      '!!set {a, b}',
      '!!omap [{a: 1}]',
      '!!pairs [{a: 1}]',
    ])('rejects YAML 1.1 only tag: %s', async (value) => {
      await expect(load(`v: ${value}\n`)).rejects.toBeInstanceOf(Error);
      await expect(load(`v: ${value}\n`, false)).resolves.toStrictEqual({});
    });

    it('returns an empty object for an empty file', async () => {
      await expect(load('')).resolves.toStrictEqual({});
    });

    it('returns an empty object for a comments-only file', async () => {
      await expect(load('# nothing here\n')).resolves.toStrictEqual({});
    });

    it('rejects multi-document files', async () => {
      await expect(load('a: 1\n---\nb: 2\n')).rejects.toBeInstanceOf(Error);
      await expect(load('a: 1\n---\nb: 2\n', false)).resolves.toStrictEqual({});
    });

    it('rejects invalid YAML', async () => {
      await expect(load('a: [1, 2\n')).rejects.toBeInstanceOf(Error);
      await expect(load('a: [1, 2\n', false)).resolves.toStrictEqual({});
    });
  });
});
