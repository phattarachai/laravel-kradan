<?php

declare(strict_types=1);

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * จัดวาง: a comment may carry one element restyled or nudged, {sel, text, props} or {sel, text, move}, kept like an edit.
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
        Schema::connection($this->getConnection())->table('kradan_comments', function (Blueprint $table): void {
            $table->json('style')->nullable()->after('edit');
        });
    }

    public function down(): void
    {
        Schema::connection($this->getConnection())->table('kradan_comments', function (Blueprint $table): void {
            $table->dropColumn('style');
        });
    }
};
