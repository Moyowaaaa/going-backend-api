import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { AppController } from './app.controller.js';
import { AppService } from './app.service.js';
import { PrismaModule } from './prisma/prisma.module.js';
import { ConfigModule } from '@nestjs/config';
import { UsersModule } from './users/users.module.js';
import { AuthModule } from './auth/auth.module.js';
import { EventsModule } from './events/events.module.js';
import { EventCategoryModule } from './event-category/event-category.module.js';
import { TicketsModule } from './tickets/tickets.module.js';
import { OrdersModule } from './orders/orders.module.js';
import { VenuesModule } from './venues/venues.module.js';
import { ScheduleModule } from '@nestjs/schedule';
import { StorageModule } from './common/storage/storage.module.js';
import { PaymentsModule } from './payments/payments.module.js';
import { IssuedTicketsModule } from './issued-tickets/issued-tickets.module.js';
import { NotificationsModule } from './notifications/notifications.module.js';
import { HealthModule } from './health/health.module.js';
import { MailModule } from '@nestjs/mail';
import { mailTransport } from './mail/mail.transport.js';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    ThrottlerModule.forRoot({
      throttlers: [{ ttl: 60_000, limit: 100 }],
    }),
    MailModule.forRoot({
      transport: mailTransport(),
      from: process.env.MAIL_FROM ?? 'Going <noreply@going.example>',
    }),
    PrismaModule,
    AuthModule,
    UsersModule,
    EventsModule,
    EventCategoryModule,
    TicketsModule,
    OrdersModule,
    PaymentsModule,
    IssuedTicketsModule,
    NotificationsModule,
    VenuesModule,
    StorageModule,
    ScheduleModule.forRoot(),
    HealthModule,
  ],
  controllers: [AppController],
  providers: [
    AppService,
    { provide: APP_GUARD, useClass: ThrottlerGuard },
  ],
})
export class AppModule {}
