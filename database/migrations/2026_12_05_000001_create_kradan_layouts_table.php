<?php

declare(strict_types=1);

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * จัดเรียง: how far one person dragged each frame of a round, per step: {"<step key>": {"<frame key>": {x, y}}}.
 * A way of looking, not an answer, so it sits apart from picks and never reaches the review.
 */
return new class extends Migration
{
    #[Override]
    public function getConnection(): ?string
    {
        return config('kradan.connection');
    }

    public function up(): void
    {
        Schema::connection($this->getConnection())->create('kradan_layouts', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('round_id')->constrained('kradan_rounds')->cascadeOnDelete();
            $table->string('user_id', 64);
            $table->json('steps');
            $table->timestamps();

            $table->unique(['round_id', 'user_id']);
        });
    }

    public function down(): void
    {
        Schema::connection($this->getConnection())->dropIfExists('kradan_layouts');
    }
};
