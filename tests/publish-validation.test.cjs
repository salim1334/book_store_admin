const test = require('node:test');
const assert = require('node:assert/strict');

require('ts-node').register({ compilerOptions: { module: 'CommonJS', moduleResolution: 'node' } });
const { validateBookForPublish } = require('../lib/publish-validation.ts');
const { validateAudioTimings } = require('../lib/audio-timing.ts');

test('a PDF and two untimed audio parts can be published', () => {
  assert.deepEqual(validateBookForPublish({
    title: 'Book', type: 'IMAGE', coverImage: null, pdfPath: '/uploads/book.pdf',
    chapters: [],
    audioParts: [
      { audioPath: '/uploads/part-1.mp3', timingLinks: [] },
      { audioPath: '/uploads/part-2.mp3', pageRange: null },
    ],
  }), []);
});

test('chapter audio can have no timings or a mixture of timed and untimed pages', () => {
  assert.equal(validateAudioTimings([{}, {}], true), null);
  assert.equal(validateAudioTimings([{}, { audioStartTime: 0, audioEndTime: 10 }], true), null);
});

test('supplied timings must be complete, valid, and non-overlapping', () => {
  assert.ok(validateAudioTimings([{ audioStartTime: 0 }], true));
  assert.ok(validateAudioTimings([{ audioStartTime: 2, audioEndTime: 1 }], true));
  assert.ok(validateAudioTimings([
    { audioStartTime: 0, audioEndTime: 10 },
    { audioStartTime: 9, audioEndTime: 12 },
  ], true));
  assert.ok(validateAudioTimings([{ audioStartTime: 0, audioEndTime: 1 }], false));
});
