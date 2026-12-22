import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { Prisma } from '../generated/prisma/client.js';
import { NotificationType } from '../generated/prisma/enums.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { ListNotificationsDto } from './dto/list-notifications.dto.js';
import { RegisterDeviceDto } from './dto/register-device.dto.js';
import { paginate, paginationArgs } from '../common/utils/pagination.util.js';

type CreateNotificationInput = {
  userId: string;
  type: NotificationType;
  title: string;
  body: string;
  dedupeKey: string;
  data?: Prisma.InputJsonValue;
};

@Injectable()
export class NotificationsService {
  private readonly logger = new Logger(NotificationsService.name);

  constructor(private readonly prisma: PrismaService) {}

  async create(input: CreateNotificationInput) {
    let notification;
    try {
      notification = await this.prisma.notification.create({ data: input });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        return this.prisma.notification.findUnique({
          where: { dedupeKey: input.dedupeKey },
        });
      }
      throw error;
    }

    await this.sendPushNotification(notification, input);
    return notification;
  }

  async registerDevice(userId: string, dto: RegisterDeviceDto) {
    return this.prisma.pushDevice.upsert({
      where: { expoPushToken: dto.expoPushToken },
      create: {
        userId,
        expoPushToken: dto.expoPushToken,
        platform: dto.platform,
        eventReminders: dto.eventReminders ?? true,
        orderUpdates: dto.orderUpdates ?? true,
      },
      update: {
        userId,
        platform: dto.platform,
        eventReminders: dto.eventReminders ?? true,
        orderUpdates: dto.orderUpdates ?? true,
        lastSeenAt: new Date(),
      },
      select: {
        id: true,
        platform: true,
        eventReminders: true,
        orderUpdates: true,
      },
    });
  }

  async removeDevice(userId: string, expoPushToken: string) {
    await this.prisma.pushDevice.deleteMany({
      where: { userId, expoPushToken },
    });
    return { message: 'Push device removed' };
  }

  async list(userId: string, query: ListNotificationsDto) {
    const args = paginationArgs(query.page, query.limit);
    const where = {
      userId,
      ...(query.unread ? { readAt: null } : {}),
    };

    const [data, total] = await this.prisma.$transaction([
      this.prisma.notification.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip: args.skip,
        take: args.take,
      }),
      this.prisma.notification.count({ where }),
    ]);

    return paginate(data, total, args);
  }

  async unreadCount(userId: string) {
    return {
      count: await this.prisma.notification.count({
        where: { userId, readAt: null },
      }),
    };
  }

  async markRead(userId: string, notificationId: string) {
    await this.prisma.notification.updateMany({
      where: { id: notificationId, userId },
      data: { readAt: new Date() },
    });
    return { message: 'Notification marked as read' };
  }

  async markAllRead(userId: string) {
    const result = await this.prisma.notification.updateMany({
      where: { userId, readAt: null },
      data: { readAt: new Date() },
    });
    return { markedRead: result.count };
  }

  @Cron('*/5 * * * *')
  async createEventReminders() {
    const now = new Date();
    const reminderStart = new Date(
      now.getTime() + 6 * 60 * 60 * 1000 - 5 * 60 * 1000,
    );
    const reminderCutoff = new Date(
      now.getTime() + 6 * 60 * 60 * 1000 + 5 * 60 * 1000,
    );
    const tickets = await this.prisma.ticket.findMany({
      where: {
        status: 'VALID',
        orderItem: {
          order: { status: 'PAID' },
          ticketType: {
            event: {
              status: 'PUBLISHED',
              startDate: { gt: reminderStart, lte: reminderCutoff },
            },
          },
        },
      },
      select: {
        orderItem: {
          select: {
            order: { select: { userId: true } },
            ticketType: {
              select: {
                event: {
                  select: {
                    id: true,
                    slug: true,
                    title: true,
                    startDate: true,
                  },
                },
              },
            },
          },
        },
      },
    });

    const unique = new Map<string, CreateNotificationInput>();
    for (const ticket of tickets) {
      const userId = ticket.orderItem.order.userId;
      const event = ticket.orderItem.ticketType.event;
      const dedupeKey = `EVENT_REMINDER:${userId}:${event.id}:6H`;
      unique.set(dedupeKey, {
        userId,
        type: NotificationType.EVENT_REMINDER,
        title: 'Your event starts in 6 hours',
        body: `${event.title} starts in about 6 hours. Your ticket is ready in My Tickets.`,
        dedupeKey,
        data: { eventId: event.id, eventSlug: event.slug, reminderHours: 6 },
      });
    }

    for (const notification of unique.values()) await this.create(notification);
    if (unique.size > 0)
      this.logger.log(`Created ${unique.size} event reminder(s)`);
  }

  @Cron('*/5 * * * *')
  async createDoorsReminders() {
    const now = new Date();
    const doorsLeadMs = 3 * 60 * 60 * 1000 + 30 * 60 * 1000;
    const reminderStart = new Date(now.getTime() + doorsLeadMs - 5 * 60 * 1000);
    const reminderCutoff = new Date(now.getTime() + doorsLeadMs + 5 * 60 * 1000);
    const tickets = await this.prisma.ticket.findMany({
      where: {
        status: 'VALID',
        orderItem: {
          order: { status: 'PAID' },
          ticketType: {
            event: {
              status: 'PUBLISHED',
              startDate: { gt: reminderStart, lte: reminderCutoff },
            },
          },
        },
      },
      select: {
        orderItem: {
          select: {
            order: { select: { userId: true } },
            ticketType: {
              select: {
                event: {
                  select: {
                    id: true,
                    slug: true,
                    title: true,
                    venue: { select: { name: true, address: true } },
                  },
                },
              },
            },
          },
        },
      },
    });

    const unique = new Map<string, CreateNotificationInput>();
    for (const ticket of tickets) {
      const userId = ticket.orderItem.order.userId;
      const event = ticket.orderItem.ticketType.event;
      const venue = event.venue
        ? `${event.venue.name} · ${event.venue.address}`
        : event.title;
      const dedupeKey = `EVENT_REMINDER:${userId}:${event.id}:DOORS_3H`;
      unique.set(dedupeKey, {
        userId,
        type: NotificationType.EVENT_REMINDER,
        title: 'Doors open in 3 hours',
        body: venue,
        dedupeKey,
        data: {
          eventId: event.id,
          eventSlug: event.slug,
          reminderHours: 3,
          reminderKind: 'doors',
        },
      });
    }

    for (const notification of unique.values()) await this.create(notification);
    if (unique.size > 0)
      this.logger.log(`Created ${unique.size} doors reminder(s)`);
  }

  async bookingConfirmedCopy(orderId: string) {
    const ticket = await this.prisma.ticket.findFirst({
      where: { orderItem: { orderId } },
      orderBy: { createdAt: 'asc' },
      select: {
        ticketNumber: true,
        orderItem: {
          select: {
            ticketType: {
              select: { event: { select: { startDate: true } } },
            },
          },
        },
      },
    });

    if (!ticket) {
      return {
        title: 'Your booking is confirmed',
        body: 'Your tickets are ready in My Tickets.',
      };
    }

    const doors = new Date(
      ticket.orderItem.ticketType.event.startDate.getTime() - 30 * 60 * 1000,
    );
    const time = doors.toLocaleTimeString('en-US', {
      hour: 'numeric',
      minute: '2-digit',
      timeZone: 'Africa/Lagos',
    });

    return {
      title: 'Your booking is confirmed',
      body: `Ticket #${ticket.ticketNumber} • Doors open ${time}`,
    };
  }

  private async sendPushNotification(
    notification: {
      id: string;
      type: NotificationType;
      title: string;
      body: string;
    },
    input: CreateNotificationInput,
  ) {
    const devices = await this.prisma.pushDevice.findMany({
      where: {
        userId: input.userId,
        ...(input.type === NotificationType.EVENT_REMINDER
          ? { eventReminders: true }
          : { orderUpdates: true }),
      },
      select: { id: true, expoPushToken: true },
    });

    if (devices.length === 0) return;

    const pushData =
      input.data && typeof input.data === 'object' && !Array.isArray(input.data)
        ? input.data
        : {};

    try {
      const response = await fetch('https://exp.host/--/api/v2/push/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(
          devices.map((device) => ({
            to: device.expoPushToken,
            title: notification.title,
            body: notification.body,
            data: {
              ...pushData,
              notificationId: notification.id,
              type: notification.type,
            },
            sound: 'default',
          })),
        ),
      });

      if (!response.ok) {
        this.logger.warn(
          `Expo push delivery failed with HTTP ${response.status}`,
        );
        return;
      }

      const result = (await response.json().catch(() => null)) as {
        data?: Array<{ details?: { error?: string } }>;
      } | null;
      const invalidDeviceIds = devices
        .filter(
          (_, index) =>
            result?.data?.[index]?.details?.error === 'DeviceNotRegistered',
        )
        .map((device) => device.id);

      if (invalidDeviceIds.length > 0) {
        await this.prisma.pushDevice.deleteMany({
          where: { id: { in: invalidDeviceIds } },
        });
        this.logger.log(
          `Removed ${invalidDeviceIds.length} expired push device(s)`,
        );
      }
    } catch (error) {
      this.logger.warn(`Expo push delivery failed: ${String(error)}`);
    }
  }
}
