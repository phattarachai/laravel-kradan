<?php

declare(strict_types=1);

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * A person's tweaks on a step sit next to their pick: {"*": {key: value}, "<option>": {key: value}}.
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
        Schema::connection($this->getConnection())->table('kradan_picks', function (Blueprint $table): void {
            $table->json('tweaks')->nullable()->after('seen');
        });
    }

    public function down(): void
    {
        Schema::connection($this->getConnection())->table('kradan_picks', function (Blueprint $table): void {
            $table->dropColumn('tweaks');
        });
    }
};
