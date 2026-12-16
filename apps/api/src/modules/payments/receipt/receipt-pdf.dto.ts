import { ADMIT_CARD_PDF_LOCALES, type AdmitCardPdfLocale } from '@sirat/shared';
import { IsIn } from 'class-validator';

/** POST /payments/:id/receipt (body) and GET /payments/:id/receipt (query): the PDF's language, the page's own. */
export class ReceiptPdfDto {
  @IsIn(ADMIT_CARD_PDF_LOCALES)
  locale!: AdmitCardPdfLocale;
}
