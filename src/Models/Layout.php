<?php

declare(strict_types=1);

namespace Phattarachai\Kradan\Models;

use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Carbon;
use Override;

/**
 * @property int $id
 * @property int $round_id
 * @property string $user_id
 * @property array<string, array<string, array{x: int, y: int}>> $steps
 * @property Carbon|null $created_at
 * @property Carbon|null $updated_at
 */
final class Layout extends KradanModel
{
    protected $table = 'kradan_layouts';

    /** @var list<string> */
    protected $fillable = ['round_id', 'user_id', 'steps'];

    /** @return BelongsTo<Round, $this> */
    public function round(): BelongsTo
    {
        return $this->belongsTo(Round::class);
    }

    /** @return array<string, string> */
    #[Override]
    protected function casts(): array
    {
        return [
            'steps' => 'array',
        ];
    }
}
