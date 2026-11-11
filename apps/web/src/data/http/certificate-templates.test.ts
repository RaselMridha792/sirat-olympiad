import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CERT_TEMPLATE_REFUSALS, type AdminCertificateTemplate } from '@sirat/shared';
import { certificateTemplatesMessages } from '../../i18n/messages/certificate-templates.ts';
import { createHttpSource } from './index.ts';
import { DataRequestError, type ApiGet, type ApiResult } from './request.ts';

function fakeApi(answers: Record<string, ApiResult>): ApiGet {
  return (async (path: string) => answers[path] ?? { status: 404, body: null }) as ApiGet;
}

const ID = '0190f000-0000-7000-8000-000000000001';
const version: AdminCertificateTemplate = {
  id: ID,
  lineageId: '0190f000-0000-7000-8000-0000000000aa',
  version: 2,
  type: 'participation',
  titleEn: 'Certificate of Participation',
  titleBn: 'অংশগ্রহণের সনদ',
  bodyEn: 'This certifies that {name} took part in {round} on {date}.',
  bodyBn: '{name} {date} তারিখে {round}-এ অংশ নিয়েছেন।',
  active: true,
  signatories: [
    { position: 1, nameEn: 'A', nameBn: 'ক', titleEn: 'T', titleBn: 'ট', imageId: null },
  ],
  createdAt: '2026-11-11T06:00:00.000Z',
  createdByName: 'Admin',
  issuedCount: 3,
};
const row = {
  lineageId: version.lineageId,
  type: 'participation',
  latest: { id: ID, version: 2, titleEn: 'T', titleBn: 'ট', createdAt: version.createdAt },
  active: { id: ID, version: 2 },
  versions: 2,
};

test('the list passes the query and only the row fields', async () => {
  const source = createHttpSource(
    fakeApi({
      '/admin/certificate-templates?type=winner&page=2&pageSize=20': {
        status: 200,
        body: {
          items: [{ ...row, extra: 'x', latest: { ...row.latest, bodyEn: 'secret' } }],
          page: 2,
          pageSize: 20,
          total: 21,
        },
      },
    }),
  );
  const page = await source.admin.listCertificateTemplates({
    type: 'winner',
    page: 2,
    pageSize: 20,
  });
  assert.deepEqual(page, { items: [row], page: 2, pageSize: 20, total: 21 });
});

test('a version: picked by name; a malformed id never reaches the API; 404 is null', async () => {
  let asked = 0;
  const get = (async (path: string) => {
    asked += 1;
    return path === `/admin/certificate-templates/${ID}`
      ? { status: 200, body: { ...version, createdById: 'u-1' } }
      : { status: 404, body: null };
  }) as ApiGet;
  const source = createHttpSource(get);
  assert.deepEqual(await source.admin.getCertificateTemplate(ID), version);
  assert.equal(await source.admin.getCertificateTemplate('tpl-2'), null);
  assert.equal(asked, 1);
  assert.equal(
    await source.admin.getCertificateTemplate('0190f000-0000-7000-8000-000000000002'),
    null,
  );
});

test('a wrong shape is an error, never a half page', async () => {
  const source = createHttpSource(
    fakeApi({
      [`/admin/certificate-templates/${ID}`]: {
        status: 200,
        body: {
          ...version,
          signatories: [1, 2, 3, 4].map((position) => ({ ...version.signatories[0], position })),
        },
      },
      '/admin/certificate-templates?page=1&pageSize=20': {
        status: 200,
        body: { items: [{ ...row, type: 'honour' }], page: 1, pageSize: 20, total: 1 },
      },
    }),
  );
  await assert.rejects(source.admin.getCertificateTemplate(ID), DataRequestError);
  await assert.rejects(
    source.admin.listCertificateTemplates({ page: 1, pageSize: 20 }),
    DataRequestError,
  );
});

test('every refusal code has a message in both languages', () => {
  for (const locale of ['en', 'bn'] as const)
    for (const code of CERT_TEMPLATE_REFUSALS)
      assert.ok(certificateTemplatesMessages[locale].errors[code], `${locale}: ${code}`);
});
