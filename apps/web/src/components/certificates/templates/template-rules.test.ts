import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  bodyOf,
  draftOf,
  draftProblems,
  emptySignatory,
  hasProblems,
  printedLength,
  signatureFileProblem,
} from './template-rules.ts';

const good = () => ({
  ...draftOf('participation'),
  titleEn: ' Certificate of Participation ',
  titleBn: 'অংশগ্রহণের সনদ',
  bodyEn: 'This certifies that {name} took part in {round} on {date}.',
  bodyBn: '{name} {date} তারিখে {round}-এ অংশ নিয়েছেন।',
});

test('a good draft has no problem; the body is trimmed and carries the type only for a new template', () => {
  const draft = {
    ...good(),
    signatories: [{ ...emptySignatory(), nameEn: ' A ', nameBn: 'ক', titleEn: 'T', titleBn: 'ট' }],
  };
  assert.equal(hasProblems(draftProblems(draft)), false);
  const body = bodyOf(draft, true);
  assert.equal(body.titleEn, 'Certificate of Participation');
  assert.equal((body as { type?: string }).type, 'participation');
  assert.equal(body.signatories[0]?.nameEn, 'A');
  assert.equal('type' in bodyOf(draft, false), false);
});

test('each field reports its own problem, as the API would', () => {
  const draft = {
    ...good(),
    titleEn: '',
    bodyEn: 'Dear <b>{name}</b>',
    bodyBn: '{school}',
    titleBn: `${'x'.repeat(30)}{name}`, // 30 + 100 > 120
    signatories: [
      { ...emptySignatory(), nameEn: '{name}', nameBn: 'ক', titleEn: 'T', titleBn: 'ট' },
    ],
  };
  const p = draftProblems(draft);
  assert.deepEqual(p.text, {
    titleEn: 'empty',
    titleBn: 'too_long',
    bodyEn: 'html',
    bodyBn: 'braces',
  });
  assert.deepEqual(p.signatories, [{ nameEn: 'braces' }]);
  assert.equal(hasProblems(p), true);
});

test('the printed length counts a placeholder at its budget', () => {
  assert.equal(printedLength(' {name} '), 100);
  assert.equal(printedLength('On {date}'), 33);
});

test('a version draft copies the texts and signatories it edits', () => {
  const d = draftOf('winner', {
    titleEn: 'W',
    titleBn: 'ব',
    bodyEn: 'B {name}',
    bodyBn: 'ব {name}',
    signatories: [
      { position: 1, nameEn: 'A', nameBn: 'ক', titleEn: 'T', titleBn: 'ট', imageId: 'img-1' },
    ],
  });
  assert.deepEqual(d.signatories, [
    { nameEn: 'A', nameBn: 'ক', titleEn: 'T', titleBn: 'ট', imageId: 'img-1' },
  ]);
  assert.equal(d.type, 'winner');
});

test('a signature file over 200 KB or not PNG/JPEG is stopped before the upload', () => {
  assert.equal(signatureFileProblem({ size: 204_801, type: 'image/png' }), 'tooLarge');
  assert.equal(signatureFileProblem({ size: 1000, type: 'image/webp' }), 'image_rejected');
  assert.equal(signatureFileProblem({ size: 1000, type: 'image/svg+xml' }), 'image_rejected');
  assert.equal(signatureFileProblem({ size: 204_800, type: 'image/jpeg' }), null);
});
