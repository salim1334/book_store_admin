const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { File } = require('node:buffer');

require('ts-node').register({
  transpileOnly: true,
  compilerOptions: { module: 'CommonJS', moduleResolution: 'node' },
});
const { uploadPdf } = require('../lib/file-upload.ts');
const { GET } = require('../app/uploads/books/[bookId]/book.pdf/route.ts');

test('PDF upload, replacement, and public range serving', async () => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'book-pdf-'));
  const previous = process.cwd();
  process.chdir(directory);
  try {
    assert.equal((await uploadPdf(new File(['not a PDF'], 'x.pdf'), 'book1')).success, false);
    assert.equal((await uploadPdf(new File(['%PDF-1.7 test'], 'x.pdf'), '../escape')).success, false);
    const result = await uploadPdf(new File(['%PDF-1.7 test'], 'x.pdf'), 'book1');
    assert.equal(result.filePath, '/uploads/books/book1/book.pdf');
    const context = { params: Promise.resolve({ bookId: 'book1' }) };
    let response = await GET(new Request('http://localhost/book.pdf'), context);
    assert.equal(await response.text(), '%PDF-1.7 test');
    await uploadPdf(new File(['%PDF-1.7 replacement'], 'x.pdf'), 'book1');
    response = await GET(new Request('http://localhost/book.pdf', {
      headers: { range: 'bytes=0-4' },
    }), { params: Promise.resolve({ bookId: 'book1' }) });
    assert.equal(response.status, 206);
    assert.equal(await response.text(), '%PDF-');
  } finally {
    process.chdir(previous);
    await fs.rm(directory, { recursive: true, force: true });
  }
});
