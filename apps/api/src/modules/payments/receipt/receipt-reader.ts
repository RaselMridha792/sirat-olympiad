import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../../../prisma/prisma.service';
import type { ReceiptPdfInput } from './receipt-pdf';

/**
 * Reads one payment for its receipt (S13): the caller's own only, and only a paid one. One reader for the API and
 * the worker, so both see the same thing. The name is the account's as it is now (a profile change shows on the
 * next receipt; the file's version covers it).
 */
@Injectable()
export class ReceiptReader {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * 403 for a blocked account or a staff token (re-read); 404 for an unknown id and for another user's payment
   * alike; 409 not_paid for one that is not paid (started, pending, failed, expired, refunded).
   */
  async forOwner(userId: string, paymentId: string): Promise<ReceiptPdfInput> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { role: true, isBlocked: true, name: true },
    });
    if (!user || user.isBlocked || (user.role !== 'student' && user.role !== 'ambassador'))
      throw new ForbiddenException('Forbidden resource');
    const payment = await this.prisma.payment.findFirst({
      where: { id: paymentId, userId },
      select: {
        invoiceNumber: true,
        trxId: true,
        amountMinor: true,
        listAmountMinor: true,
        discountMinor: true,
        currency: true,
        status: true,
        paidAt: true,
        gatewayEnv: true,
      },
    });
    if (!payment) throw new NotFoundException('Payment not found');
    if (payment.status !== 'paid' || !payment.paidAt) throw new ConflictException(['not_paid']);
    return {
      name: user.name,
      invoiceNumber: payment.invoiceNumber,
      trxId: payment.trxId,
      amountMinor: payment.amountMinor,
      listAmountMinor: payment.listAmountMinor,
      discountMinor: payment.discountMinor,
      currency: payment.currency,
      paidAt: payment.paidAt.toISOString(),
      test: payment.gatewayEnv !== 'live',
    };
  }
}
