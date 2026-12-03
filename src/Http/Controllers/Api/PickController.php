<?php

declare(strict_types=1);

namespace Phattarachai\Kradan\Http\Controllers\Api;

use Illuminate\Http\JsonResponse;
use Illuminate\Validation\ValidationException;
use Phattarachai\Kradan\Enums\ActivityAction;
use Phattarachai\Kradan\Http\Controllers\Concerns\ResolvesBoards;
use Phattarachai\Kradan\Http\Requests\PickRequest;
use Phattarachai\Kradan\Models\Pick;
use Phattarachai\Kradan\Models\Round;
use Phattarachai\Kradan\Support\ActivityLog;
use Phattarachai\Kradan\Support\BoardPresenter;
use Phattarachai\Kradan\Support\Tweaks;

final readonly class PickController
{
    use ResolvesBoards;

    public function __construct(private BoardPresenter $presenter, private ActivityLog $activity) {}

    public function update(PickRequest $request, string $slug, int $number, string $step): JsonResponse
    {
        $board = $this->findBoard($slug);
        $round = $this->findRound($board, $number);

        abort_unless($round->isLatest(), 409, trans('kradan::ui.round_readonly'));
        abort_unless($board->isOpen(), 409, trans('kradan::ui.picks_locked'));

        $definition = $round->step($step);
        throw_if($definition === null, ValidationException::withMessages(['step' => trans('kradan::ui.unknown_step')]));

        $options = $this->options($definition, (array) $request->validated('options'));
        $seen = $options === [] && $request->boolean('seen');
        $tweaks = $this->tweaks($round, $definition, $request);

        $this->save($round, $step, $options, $seen, $tweaks);
        $this->activity->record($board, ActivityAction::Pick, $this->userId(), $round, ['step' => $step, 'options' => $options, 'seen' => $seen, ...($tweaks === [] ? [] : ['tweaks' => $tweaks])]);

        return response()->json([
            'picks' => $round->picks()->where('step_key', $step)->oldest('id')->get()->map($this->presenter->pick(...))->values()->all(),
        ]);
    }

    /**
     * No options, no ข้าม/อ่านแล้ว tick and no tweaks clears the pick.
     *
     * @param  list<string>  $options
     * @param  array<string, array<string, mixed>>  $tweaks
     */
    private function save(Round $round, string $step, array $options, bool $seen, array $tweaks): void
    {
        $key = ['round_id' => $round->id, 'step_key' => $step, 'user_id' => $this->userId()];

        if ($options === [] && ! $seen && $tweaks === []) {
            Pick::query()->where($key)->delete();

            return;
        }

        Pick::query()->updateOrCreate($key, ['options' => $options, 'seen' => $seen, 'tweaks' => $tweaks === [] ? null : $tweaks]);
    }

    /**
     * The step's tweaks as sent, kept to what the page declares; left out, they stay as they were.
     *
     * @param  array<string, mixed>  $definition
     * @return array<string, array<string, mixed>>
     */
    private function tweaks(Round $round, array $definition, PickRequest $request): array
    {
        if (! $request->has('tweaks')) {
            return Pick::query()->where(['round_id' => $round->id, 'step_key' => $definition['key'], 'user_id' => $this->userId()])->value('tweaks') ?? [];
        }

        return Tweaks::clean(Tweaks::parse($definition['tweaks'] ?? []), $request->input('tweaks'), array_column($definition['options'], 'key'));
    }

    /**
     * The picked keys in the step's own option order, so "A + B" never reads "B + A".
     *
     * @param  array<string, mixed>  $step
     * @param  array<int, mixed>  $picked
     * @return list<string>
     */
    private function options(array $step, array $picked): array
    {
        $keys = array_column($step['options'], 'key');
        $unknown = array_diff($picked, $keys);
        throw_if($unknown !== [], ValidationException::withMessages(['options' => trans('kradan::ui.unknown_option', ['option' => implode(', ', $unknown)])]));

        return array_values(array_intersect($keys, $picked));
    }
}
