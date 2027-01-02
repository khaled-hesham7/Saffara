<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class Expense extends Model
{
    public const CATEGORIES = ['electricity', 'water', 'salaries', 'maintenance', 'rent', 'other'];
    public const METHODS = ['cash', 'card', 'bank_transfer', 'instapay', 'vodafone_cash'];

    protected $fillable = [
        'tenant_id', 'pitch_id', 'shift_id', 'created_by_user_id', 'category', 'amount', 'currency',
        'payment_method', 'spent_at', 'notes', 'status', 'voided_at', 'voided_by_user_id', 'void_reason',
    ];

    protected $casts = [
        'amount' => 'decimal:3',
        'spent_at' => 'datetime',
        'voided_at' => 'datetime',
    ];
}
