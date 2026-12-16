import 'reflect-metadata';
import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { Logger, LoggerModule } from 'nestjs-pino';
import { pinoHttpOptions } from './common/logging/pino-http.options';
import { validateWorkerEnv } from './config/env';
import { AdmitCardPdfWorkerModule } from './modules/admit-card/admit-card-pdf.worker';
import { AmbassadorPointsWorkerModule } from './modules/ambassadors/ambassador-points.worker';
import { CertificatePdfWorkerModule } from './modules/certificates/certificate-pdf.worker';
import { CertificatesWorkerModule } from './modules/certificates/certificates.worker';
import { ExamWorkerModule } from './modules/attempts/attempts.module';
import { DemoWorkerModule } from './modules/demo/demo.worker';
import { HousekeepingWorkerModule } from './modules/housekeeping/housekeeping.module';
import { NotificationsWorkerModule } from './modules/notifications/notifications.module';
import { PaymentsWorkerModule } from './modules/payments/payments.module';
import { ReceiptPdfWorkerModule } from './modules/payments/receipt/receipt-pdf.worker';

/**
 * Queue workers (02-SYSTEM-DESIGN): same image as the API, separate `worker` service, so job load never slows the
 * HTTP path. No HTTP server apart from the container health endpoint. Today: email, the exam engine, payment checks,
 * the nightly session cleanup, the ambassadors' referral points, certificates and their PDF, the admit card PDF, the payment
 * receipt PDF and demo data.
 */
@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, validate: validateWorkerEnv }),
    LoggerModule.forRoot({ pinoHttp: pinoHttpOptions(process.env, 'worker') }),
    NotificationsWorkerModule,
    ExamWorkerModule,
    PaymentsWorkerModule,
    HousekeepingWorkerModule,
    AmbassadorPointsWorkerModule,
    CertificatesWorkerModule,
    AdmitCardPdfWorkerModule,
    CertificatePdfWorkerModule,
    ReceiptPdfWorkerModule,
    DemoWorkerModule,
  ],
})
export class WorkerModule {}

async function bootstrap(): Promise<void> {
  const app = await NestFactory.createApplicationContext(WorkerModule, { bufferLogs: true });
  app.useLogger(app.get(Logger));
  app.enableShutdownHooks(); // SIGTERM: let jobs in progress finish, then close the connections
}

void bootstrap();
