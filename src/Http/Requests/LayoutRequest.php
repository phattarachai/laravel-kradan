<?php

declare(strict_types=1);

namespace Phattarachai\Kradan\Http\Requests;

use Illuminate\Foundation\Http\FormRequest;
use Phattarachai\Kradan\Support\Layouts;

final class LayoutRequest extends FormRequest
{
    /** @return array<string, mixed> */
    public function rules(): array
    {
        return [
            'frames' => ['present', 'array', 'max:'.Layouts::MAX_KEYS],
        ];
    }
}
