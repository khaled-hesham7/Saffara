<?php

namespace App\Http\Controllers\Api\Tenant;

use App\Http\Controllers\Controller;
use App\Http\Resources\ExpenseResource;
use App\Models\Expense;
use App\Models\Shift;
use App\Support\VenueMarkets;
use App\Support\VenueTime;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\AnonymousResourceCollection;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

class PartnerExpenseController extends Controller
{
    public function index(Request $request): AnonymousResourceCollection
    {
        $tenant = $request->user()->tenant;
        $filters = $request->validate([
            'category' => ['sometimes', Rule::in(Expense::CATEGORIES)],
            'payment_method' => ['sometimes', Rule::in(Expense::METHODS)],
            'status' => ['sometimes', 'in:recorded,voided'],
            'pitch_id' => ['sometimes', 'integer', 'min:1'],
            'shift_id' => ['sometimes', 'integer', 'min:1'],
            'paid_from_drawer' => ['sometimes', 'boolean'],
            'date_from' => ['sometimes', 'date_format:Y-m-d'],
            'date_to' => ['sometimes', 'date_format:Y-m-d', ...($request->filled('date_from') ? ['after_or_equal:date_from'] : [])],
            'per_page' => ['sometimes', 'integer', 'between:1,100'],
        ]);

        $query = Expense::where('tenant_id', $tenant->id);
        foreach (['category', 'payment_method', 'status', 'pitch_id', 'shift_id'] as $key) {
            if (isset($filters[$key])) {
                $query->where($key, $filters[$key]);
            }
        }
        if (isset($filters['paid_from_drawer'])) {
            $filters['paid_from_drawer'] ? $query->whereNotNull('shift_id') : $query->whereNull('shift_id');
        }
        if (isset($filters['date_from'])) {
            $query->where('spent_at', '>=', VenueTime::date($filters['date_from'], $tenant)->utc());
        }
        if (isset($filters['date_to'])) {
            $query->where('spent_at', '<', VenueTime::date($filters['date_to'], $tenant)->addDay()->startOfDay()->utc());
        }

        $expenses = $query->latest('spent_at')->latest('id')->paginate($filters['per_page'] ?? 15)->withQueryString();

        return ExpenseResource::collection($expenses)->additional(['success' => true]);
    }

    public function store(Request $request): JsonResponse
    {
        $user = $request->user();
        $tenant = $user->tenant;
        $data = $request->validate($this->metadataRules($request, true) + [
            'amount' => ['required', 'numeric', 'gt:0', 'max:99999999999.999', VenueMarkets::amountRule($tenant->currency)],
            'payment_method' => ['sometimes', Rule::in(Expense::METHODS)],
            'paid_from_drawer' => ['sometimes', 'boolean'],
            'shift_id' => ['sometimes', 'integer', 'min:1'],
            'spent_at' => ['sometimes', 'date_format:Y-m-d,Y-m-d H:i:s,Y-m-d\TH:i:sP'],
        ]);

        $spentAt = isset($data['spent_at']) ? Carbon::parse($data['spent_at'], VenueTime::timezone($tenant))->utc() : now();
        if ($spentAt->isFuture()) {
            throw ValidationException::withMessages(['spent_at' => 'An expense cannot be in the future.']);
        }

        $data['spent_at'] = $spentAt;
        $data['shift_id'] = $this->drawerId($request, $data);
        unset($data['paid_from_drawer']);
        $expense = Expense::create($data + [
            'tenant_id' => $tenant->id,
            'created_by_user_id' => $user->id,
            'currency' => $tenant->currency,
            'payment_method' => 'cash',
            'status' => 'recorded',
        ]);

        return response()->json(['success' => true, 'data' => new ExpenseResource($expense)], 201);
    }

    public function show(Request $request, Expense $expense): JsonResponse
    {
        $this->authorizeExpense($request, $expense);

        return response()->json(['success' => true, 'data' => new ExpenseResource($expense)]);
    }

    public function update(Request $request, Expense $expense): JsonResponse
    {
        $this->authorizeExpense($request, $expense);
        $data = $request->validate($this->metadataRules($request, false) + [
            'amount' => ['missing'],
            'currency' => ['missing'],
            'payment_method' => ['missing'],
            'spent_at' => ['missing'],
            'paid_from_drawer' => ['missing'],
            'shift_id' => ['missing'],
            'status' => ['missing'],
        ]);

        return $this->change($expense, $data);
    }

    public function destroy(Request $request, Expense $expense): JsonResponse
    {
        $this->authorizeExpense($request, $expense);
        $data = $request->validate(['reason' => ['required', 'string', 'max:500']]);

        return $this->change($expense, [
            'status' => 'voided',
            'voided_by_user_id' => $request->user()->id,
            'voided_at' => now(),
            'void_reason' => $data['reason'],
        ]);
    }

    private function metadataRules(Request $request, bool $creating): array
    {
        return [
            'category' => [$creating ? 'required' : 'sometimes', Rule::in(Expense::CATEGORIES)],
            'pitch_id' => ['nullable', 'integer', Rule::exists('pitches', 'id')
                ->where('tenant_id', $request->user()->tenant_id)->whereNull('deleted_at')],
            'notes' => ['nullable', 'string', 'max:500'],
        ];
    }

    private function authorizeExpense(Request $request, Expense $expense): void
    {
        abort_unless((int) $request->user()->tenant_id === (int) $expense->tenant_id, 404);
    }

    /** PartnerAction holds the actor and transaction until the expense is posted. */
    private function drawerId(Request $request, array $data): ?int
    {
        if (!($data['paid_from_drawer'] ?? false)) {
            if (isset($data['shift_id'])) {
                throw ValidationException::withMessages(['shift_id' => 'Choose a shift only for a drawer expense.']);
            }

            return null;
        }
        if (($data['payment_method'] ?? 'cash') !== 'cash') {
            throw ValidationException::withMessages(['payment_method' => 'Drawer expenses must be paid in cash.']);
        }

        $actor = $request->user();
        $query = Shift::where('tenant_id', $actor->tenant_id)->lockForUpdate();
        if (isset($data['shift_id'])) {
            abort_unless($actor->hasRole('tenant_owner'), 403);
            $shift = $query->findOrFail($data['shift_id']);
        } else {
            $shift = $query->where('staff_id', $actor->id)->where('status', 'open')->first();
        }
        abort_unless($shift && $shift->status === 'open' && $shift->currency === $actor->tenant->currency,
            409, 'Choose an open drawer in the club currency.');
        if ($data['spent_at']->lt($shift->opened_at)) {
            throw ValidationException::withMessages(['spent_at' => 'A drawer payment cannot predate its shift.']);
        }

        return $shift->id;
    }

    private function change(Expense $expense, array $data): JsonResponse
    {
        return DB::transaction(function () use ($expense, $data) {
            // A void reverses money in this drawer. Serialize it with close, even if
            // the person voiding the expense is not the employee on that shift.
            if ($expense->shift_id !== null && ($data['status'] ?? null) === 'voided') {
                $shift = Shift::where('tenant_id', $expense->tenant_id)->lockForUpdate()->findOrFail($expense->shift_id);
                abort_unless($shift->status === 'open', 409, 'A closed drawer cannot be adjusted.');
            }
            $expense = Expense::where('tenant_id', $expense->tenant_id)->lockForUpdate()->findOrFail($expense->id);
            abort_if($expense->voided_at !== null, 409, 'A voided expense cannot be modified.');
            $expense->update($data);

            return response()->json(['success' => true, 'data' => new ExpenseResource($expense)]);
        }, 3);
    }
}
