<?php

declare(strict_types=1);

use Phattarachai\Kradan\Models\Layout;
use Phattarachai\Kradan\Support\Layouts;
use Phattarachai\Kradan\Support\ReviewBuilder;

use function Pest\Laravel\actingAs;

const LAYOUT_Q = '|Block หรือเก็บไว้';
const LAYOUT_S = 'หน้าจอ|หน้ายืนยัน';

function layoutUrl(int $round = 1, string $step = LAYOUT_Q): string
{
    return '/kradan/api/boards/t188-manual-so/rounds/'.$round.'/layout/'.rawurlencode($step);
}

it('keeps each person their own frame positions per step, cleaned, and gives them back with the board', function (): void {
    publishRound();
    $wipa = kradanUser('วิภา');
    $somchai = kradanUser('สมชาย');

    actingAs($wipa)->putJson(layoutUrl(), ['frames' => [
        'options|A|g0' => ['x' => 640.4, 'y' => -120],
        'options|B|desktop|0' => ['x' => '48', 'y' => 0],
        'options|C|g2' => ['x' => 0, 'y' => 0],
        'bad' => 'x',
        'far' => ['x' => 999999, 'y' => -999999],
    ]])
        ->assertOk()
        ->assertExactJson(['layout' => [
            'options|A|g0' => ['x' => 640, 'y' => -120],
            'options|B|desktop|0' => ['x' => 48, 'y' => 0],
            'far' => ['x' => Layouts::MAX_SHIFT, 'y' => -Layouts::MAX_SHIFT],
        ]]);
    actingAs($wipa)->putJson(layoutUrl(step: LAYOUT_S), ['frames' => ['options||desktop|0' => ['x' => 8, 'y' => 8]]])->assertOk();

    actingAs($wipa)->getJson('/kradan/api/boards/t188-manual-so')
        ->assertJsonPath('layout.'.LAYOUT_Q.'.options|A|g0', ['x' => 640, 'y' => -120])
        ->assertJsonPath('layout.'.LAYOUT_S, ['options||desktop|0' => ['x' => 8, 'y' => 8]]);
    actingAs($somchai)->getJson('/kradan/api/boards/t188-manual-so')->assertJsonPath('layout', []);

    expect(Layout::query()->count())->toBe(1);
});

it('puts a step back with an empty layout and drops the row once nothing is moved', function (): void {
    publishRound();
    $user = kradanUser();

    actingAs($user)->putJson(layoutUrl(), ['frames' => ['options|A|g0' => ['x' => 8, 'y' => 0]]]);
    actingAs($user)->putJson(layoutUrl(step: LAYOUT_S), ['frames' => ['options||desktop|0' => ['x' => 8, 'y' => 0]]]);
    actingAs($user)->putJson(layoutUrl(), ['frames' => []])->assertOk()->assertExactJson(['layout' => []]);

    expect(Layout::query()->value('steps'))->toBe([LAYOUT_S => ['options||desktop|0' => ['x' => 8, 'y' => 0]]]);

    actingAs($user)->putJson(layoutUrl(step: LAYOUT_S), ['frames' => []])->assertOk();

    expect(Layout::query()->count())->toBe(0);
});

it('arranges in an older round and on a decided board, never an unknown step', function (): void {
    publishRound();
    publishRound(title: 'Manual SO ก่อนยืนยัน รอบ 2');
    $user = kradanUser();

    actingAs($user)->putJson(layoutUrl(1), ['frames' => ['options|A|g0' => ['x' => 8, 'y' => 0]]])->assertOk();
    actingAs($user)->postJson('/kradan/api/boards/t188-manual-so/decide')->assertOk();
    actingAs($user)->putJson(layoutUrl(2), ['frames' => ['options|A|g0' => ['x' => 16, 'y' => 0]]])->assertOk();
    actingAs($user)->putJson(layoutUrl(2, '|nope'), ['frames' => []])->assertUnprocessable();
    actingAs($user)->putJson(layoutUrl(2), [])->assertUnprocessable();

    expect(Layout::query()->count())->toBe(2);
});

it('never reaches the review', function (): void {
    $round = publishRound();

    actingAs(kradanUser('วิภา'))->putJson(layoutUrl(), ['frames' => ['options|A|g0' => ['x' => 640, 'y' => 0]]]);

    $review = ReviewBuilder::for($round->refresh());

    expect($review->markdown())->not->toContain('640')
        ->and(json_encode($review->json()))->not->toContain('options|A|g0');
});
