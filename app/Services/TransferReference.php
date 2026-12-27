<?php

namespace App\Services;

use Illuminate\Support\Facades\DB;

final class TransferReference
{
    /** Insert within the approval transaction so a failed approval never consumes a reference. */
    public static function record(string $reference, string $direction): void
    {
        DB::table('transfer_references')->insert([
            'direction' => $direction,
            'transaction_id' => $reference,
        ]);
    }
}
