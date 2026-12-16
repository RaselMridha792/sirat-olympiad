import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { CertificateType } from '@sirat/shared';
import type { EnvVars } from '../../config/env';
import { PrismaService } from '../../prisma/prisma.service';
import type { CertificatePdfInput } from './certificate-pdf';
import type { CertificatePdfLocale } from './certificate-pdf.texts';

/** What a certificate prints, plus what its version is made of (the template version and its image hashes). */
export interface CertificatePdfData {
  input: CertificatePdfInput;
  templateId: string | null;
  imageHashes: Array<string | null>;
}

/**
 * Reads one certificate for its PDF (core C2): the caller's own only, never a revoked one. The text comes from the
 * template VERSION pinned at issue (certificates.template_id, exam's C1), never from the type's active one; NULL means
 * the built-in default. One reader for the API and the worker, so both see the same thing.
 */
@Injectable()
export class CertificatePdfReader {
  private readonly appUrl: string;

  constructor(
    private readonly prisma: PrismaService,
    config: ConfigService<EnvVars, true>,
  ) {
    this.appUrl = config.get('APP_URL', { infer: true }) ?? 'http://localhost:3000';
  }

  /**
   * 403 for a blocked account or a staff token (re-read); 404 for an unknown id and for another user's certificate
   * alike; 409 revoked.
   */
  async forOwner(
    userId: string,
    certificateId: string,
    locale: CertificatePdfLocale,
  ): Promise<CertificatePdfData> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { role: true, isBlocked: true },
    });
    if (!user || user.isBlocked || (user.role !== 'student' && user.role !== 'ambassador'))
      throw new ForbiddenException('Forbidden resource');
    const found = await this.prisma.certificate.findFirst({
      where: { id: certificateId, userId },
      select: {
        type: true,
        serial: true,
        verificationCode: true,
        nameOnCertificate: true,
        issuedAt: true,
        revokedAt: true,
        templateId: true,
        round: { select: { name: true } },
        user: { select: { demoBatchId: true } },
        template: {
          select: {
            titleEn: true,
            titleBn: true,
            bodyEn: true,
            bodyBn: true,
            signatories: {
              orderBy: { position: 'asc' },
              select: {
                nameEn: true,
                nameBn: true,
                titleEn: true,
                titleBn: true,
                image: { select: { contentType: true, data: true, sha256: true } },
              },
            },
          },
        },
      },
    });
    if (!found) throw new NotFoundException('Certificate not found');
    if (found.revokedAt) throw new ConflictException(['revoked']);
    const bn = locale === 'bn';
    const template = found.template;
    return {
      templateId: found.templateId,
      imageHashes: template?.signatories.map((s) => s.image?.sha256 ?? null) ?? [],
      input: {
        type: found.type as CertificateType,
        roundName: found.round.name,
        name: found.nameOnCertificate,
        issuedAt: found.issuedAt.toISOString(),
        serial: found.serial,
        verificationCode: found.verificationCode,
        verifyUrl: `${this.appUrl}/verify/${found.verificationCode}`,
        demo: found.user.demoBatchId !== null,
        template: template && {
          title: bn ? template.titleBn : template.titleEn,
          body: bn ? template.bodyBn : template.bodyEn,
          signatories: template.signatories.map((s) => ({
            name: bn ? s.nameBn : s.nameEn,
            title: bn ? s.titleBn : s.titleEn,
            image: s.image
              ? {
                  contentType: s.image.contentType as 'image/png' | 'image/jpeg',
                  data: s.image.data,
                }
              : null,
          })),
        },
      },
    };
  }
}
