<?php

declare(strict_types=1);

namespace Phattarachai\Kradan\Http\Controllers\Api;

use Illuminate\Http\JsonResponse;
use Illuminate\Validation\ValidationException;
use Phattarachai\Kradan\Http\Controllers\Concerns\ResolvesBoards;
use Phattarachai\Kradan\Http\Requests\LayoutRequest;
use Phattarachai\Kradan\Models\Layout;
use Phattarachai\Kradan\Support\Layouts;

/**
 * จัดเรียง: one person's frame positions on a step. Anyone who may see the board arranges their own view, in any
 * round and on a decided board, since it answers nothing; nobody else sees it and it is not activity.
 */
final readonly class LayoutController
{
    use ResolvesBoards;

    public function update(LayoutRequest $request, string $slug, int $number, string $step): JsonResponse
    {
        $board = $this->findBoard($slug);
        $round = $this->findRound($board, $number);

        throw_if($round->step($step) === null, ValidationException::withMessages(['step' => trans('kradan::ui.unknown_step')]));

        $frames = Layouts::clean($request->validated('frames'));
        $key = ['round_id' => $round->id, 'user_id' => $this->userId()];
        $layout = Layout::query()->firstOrNew($key, ['steps' => []]);
        $steps = array_filter([...$layout->steps, $step => $frames]);

        match (true) {
            $steps !== [] => $layout->fill(['steps' => $steps])->save(),
            $layout->exists => $layout->delete(),
            default => null,
        };

        return response()->json(['layout' => (object) $frames]);
    }
}
