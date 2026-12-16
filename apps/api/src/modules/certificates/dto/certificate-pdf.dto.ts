import { ADMIT_CARD_PDF_LOCALES, type AdmitCardPdfLocale } from '@sirat/shared';
import { IsIn } from 'class-validator';

/** POST /certificates/:id/pdf (body) and GET /certificates/:id/pdf (query): the PDF's language, the page's own. */
export class CertificatePdfDto {
  @IsIn(ADMIT_CARD_PDF_LOCALES)
  locale!: AdmitCardPdfLocale;
}
