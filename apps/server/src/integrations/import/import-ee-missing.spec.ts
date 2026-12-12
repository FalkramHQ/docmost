import { BadRequestException } from '@nestjs/common';
import { ImportService } from './services/import.service';

// ESM only, which Jest does not transform here
jest.mock('@sindresorhus/slugify', () => ({ default: (text: string) => text }));

// The ee submodule is not checked out in this repo, so .docx/.pdf hit the missing-module path.
describe('ImportService without the enterprise module', () => {
  const service = new ImportService(
    { insertPage: jest.fn() } as any,
    {} as any,
    {} as any,
    { add: jest.fn() } as any,
    { get: jest.fn() } as any,
  );
  const file = (filename: string) =>
    Promise.resolve({
      filename,
      toBuffer: async () => Buffer.from('bytes'),
      file: { truncated: false },
    } as any);

  it.each(['plan.docx', 'plan.pdf'])(
    'answers %s with the enterprise license message',
    async (name) => {
      const result = service.importPage(file(name), 'user', 'space', 'ws');
      await expect(result).rejects.toBeInstanceOf(BadRequestException);
      await expect(result).rejects.toThrow(
        'This feature requires a valid enterprise license.',
      );
    },
  );
});
