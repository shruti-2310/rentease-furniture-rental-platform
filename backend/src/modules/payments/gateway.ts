import crypto from 'crypto';
import { env } from '../../config/env';

/**
 * Payment gateway adapter. A real provider (Razorpay, Stripe, …) implements the
 * same interface; only `gateway()` changes. Secrets stay on the server.
 */
export interface IntentResult {
  gatewayRef: string;
  /** What the client must do next to complete payment. */
  nextAction: { type: 'mock_confirm'; confirmUrl: string; note: string } | { type: 'redirect'; url: string };
}

export interface PaymentGateway {
  name: string;
  /** True for simulations. Simulated payments must never be presented as real money. */
  isSimulated: boolean;
  createIntent(p: { paymentId: string; amountPaise: number; currency: string; description: string }): Promise<IntentResult>;
  refund(p: { gatewayRef: string; amountPaise: number }): Promise<{ refundRef: string }>;
}

const mockGateway: PaymentGateway = {
  name: 'mock',
  isSimulated: true,
  async createIntent({ paymentId }) {
    return {
      gatewayRef: `mock_${crypto.randomBytes(8).toString('hex')}`,
      nextAction: {
        type: 'mock_confirm',
        confirmUrl: `/api/v1/payments/${paymentId}/mock/confirm`,
        note: 'SIMULATED PAYMENT. No real money moves. Choose success or failure to test the flow.',
      },
    };
  },
  async refund() {
    return { refundRef: `mock_rf_${crypto.randomBytes(6).toString('hex')}` };
  },
};

export function gateway(): PaymentGateway {
  switch (env.PAYMENT_DRIVER) {
    case 'mock':
    default:
      return mockGateway;
  }
}
