<?php

declare(strict_types=1);

use Phattarachai\Kradan\Models\Activity;
use Phattarachai\Kradan\Models\Comment;
use Phattarachai\Kradan\Support\ReviewBuilder;

use function Pest\Laravel\actingAs;

function styleUrl(): string
{
    return '/kradan/api/boards/t188-manual-so/rounds/1/comments';
}

it('keeps a restyle and a move as comments with a style, cleaned to what the board may set', function (): void {
    publishRound();
    $user = kradanUser('วิภา');
    $pin = ['option' => 'A', 'device' => 'desktop', 'src' => 'crop', 'x' => 0, 'y' => 0];

    actingAs($user)->postJson(styleUrl(), ['step' => '|Block หรือเก็บไว้', 'body' => '', 'pin' => $pin, 'style' => [
        'sel' => 'main > h2', 'text' => 'เล่างานให้เราฟัง',
        'props' => ['font-size' => ['from' => '17px', 'to' => '19px'], 'position' => ['from' => 'static', 'to' => 'fixed'], 'color' => ['from' => 'rgb(0, 0, 0)', 'to' => 'red']],
    ]])
        ->assertCreated()
        ->assertJsonPath('body', '')
        ->assertJsonPath('style', ['sel' => 'main > h2', 'text' => 'เล่างานให้เราฟัง', 'props' => ['font-size' => ['from' => '17px', 'to' => '19px']]]);

    actingAs($user)->postJson(styleUrl(), ['step' => '|Block หรือเก็บไว้', 'pin' => $pin, 'style' => ['sel' => '#board > div', 'text' => 'sticky note', 'move' => ['dx' => 24, 'dy' => -12]]])
        ->assertCreated()
        ->assertJsonPath('style.move', ['dx' => 24, 'dy' => -12]);

    actingAs($user)->postJson(styleUrl(), ['step' => '|Block หรือเก็บไว้', 'pin' => $pin, 'style' => ['sel' => 'x', 'props' => ['position' => ['from' => 'a', 'to' => 'fixed']]]])
        ->assertJsonValidationErrors('style');
    actingAs($user)->postJson(styleUrl(), ['step' => '|Block หรือเก็บไว้', 'pin' => $pin, 'style' => ['text' => 'x', 'move' => ['dx' => 4, 'dy' => 0]]])
        ->assertJsonValidationErrors('style.sel');
    actingAs($user)->postJson(styleUrl(), ['step' => '|Block หรือเก็บไว้', 'pin' => $pin, 'edit' => ['from' => 'a', 'to' => 'b'], 'style' => ['sel' => 'x', 'move' => ['dx' => 4, 'dy' => 0]]])
        ->assertJsonValidationErrors('style');

    expect(Comment::query()->whereNotNull('style')->count())->toBe(2)
        ->and(Activity::query()->pluck('action')->map->value->all())->toContain('edit');
});

it('prints ◐ and ↔ lines, leaves them out of the pin numbers, and gives Claude the selector in review.json', function (): void {
    $round = publishRound();
    $user = kradanUser('วิภา');
    $pin = ['option' => 'A', 'device' => 'desktop', 'src' => 'crop', 'x' => 0, 'y' => 0];

    actingAs($user)->postJson(styleUrl(), ['step' => '|Block หรือเก็บไว้', 'pin' => $pin, 'style' => ['sel' => 'main > h2', 'text' => 'เล่างานให้เราฟัง', 'props' => ['font-size' => ['from' => '17px', 'to' => '19px']]]]);
    actingAs($user)->postJson(styleUrl(), ['step' => '|Block หรือเก็บไว้', 'pin' => $pin, 'style' => ['sel' => '#board > div', 'text' => 'sticky note', 'move' => ['dx' => 24, 'dy' => -12]]]);
    actingAs($user)->postJson(styleUrl(), ['step' => '|Block หรือเก็บไว้', 'body' => 'ตรงนี้', 'pin' => [...$pin, 'text' => 'ยืนยัน']]);

    $review = ReviewBuilder::for($round->refresh());
    $step = $review->json()['steps'][0];

    expect($review->markdown())->toContain("   ◐ วิภา (A, desktop): “เล่างานให้เราฟัง” font-size 17 → 19px\n   ↔ วิภา (A, desktop): “sticky note” ย้าย +24, −12\n   📍1 วิภา (A, desktop) “ยืนยัน”: ตรงนี้\n")
        ->and($step['pins'])->toHaveCount(1)
        ->and($step['styles'])->toHaveCount(2)
        ->and($step['styles'][0]['style'])->toBe(['sel' => 'main > h2', 'text' => 'เล่างานให้เราฟัง', 'props' => ['font-size' => ['from' => '17px', 'to' => '19px']]])
        ->and($step['styles'][0]['pin']['option'])->toBe('A')
        ->and($step['comments'])->toBe([]);
});
