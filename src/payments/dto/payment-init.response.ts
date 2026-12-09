import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class PaymentInitResponse {
  @ApiProperty({
    description:
      'True when the order total is zero. Such an order is already paid and ticketed, so there is no provider charge to complete.',
    example: false,
  })
  free: boolean;

  @ApiPropertyOptional({
    format: 'uuid',
    description: 'Set on free orders: the order that was paid immediately.',
  })
  orderId?: string;

  @ApiPropertyOptional({
    format: 'uuid',
    description: 'Absent on free orders, which have no payment record.',
  })
  paymentId?: string;

  @ApiPropertyOptional({
    description:
      'The reference sent to the provider. Webhooks echo it back (Paystack: reference, Flutterwave: tx_ref). Absent on free orders.',
    example: '0f8e7d6c-5b4a-4321-9876-543210fedcba',
  })
  reference?: string;

  @ApiPropertyOptional({
    description:
      'Send the buyer here to complete payment. Absent on free orders.',
    example: 'https://checkout.paystack.com/example',
  })
  checkoutUrl?: string;

  @ApiProperty({
    description: 'Amount in minor units; zero for a free order.',
    example: 30000,
  })
  amount: number;

  @ApiProperty({ example: 'NGN' })
  currency: string;

  @ApiProperty({
    format: 'date-time',
    description:
      'The reservation is released if payment has not cleared by then. A free order is paid before this is returned.',
  })
  orderExpiresAt: string;
}

export class WebhookResponse {
  @ApiProperty({
    description:
      'What the webhook did. Duplicate and ignored events are acknowledged with 200 so the provider stops retrying.',
    example: { processed: true },
  })
  result: Record<string, boolean | string>;
}
