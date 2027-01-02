<?php

namespace App\Services;

use App\Models\Booking;
use App\Models\Payment;
use App\Services\Documents\Receipt;
use Illuminate\Support\Str;

final class MockBookingGateway
{
    public const METHOD = 'mock';

    public static function enabled(): bool
    {
        return app()->environment('local', 'testing', 'staging')
            && config('services.booking_payments.mock_enabled') === true;
    }

    public static function settlement(array $balance, ?int $submittedBy = null): array
    {
        return [
            'status' => 'completed',
            'paid_at' => now(),
            'transaction_id' => 'MOCK-'.Str::ulid(),
            'payload' => [
                'simulated' => true,
                'submitted_by' => $submittedBy,
                'receipt_balance' => $balance,
            ],
        ];
    }

    /** Even after disabling new mock payments, never route a simulated refund to real transfer review. */
    public static function settleRefundIfMock(Booking $booking, Payment $refund): void
    {
        if ($refund->payment_method !== self::METHOD || $refund->payment_type !== 'refund') {
            return;
        }

        $balance = Receipt::postedBalance($booking, $refund);
        if (!$refund->booking_move_id) {
            // The cancellation sets this balance to zero just after posting refunds.
            $balance['remaining_amount'] = '0';
        }
        $refund->update(self::settlement($balance, $refund->created_by_user_id));
    }
}
