<?php

declare(strict_types=1);

use Phattarachai\Kradan\Models\Pick;
use Phattarachai\Kradan\Support\ReviewBuilder;

use function Pest\Laravel\actingAs;

function tweakedHtml(): string
{
    $page = json_encode([['key' => 'accent', 'label' => 'สีหลัก', 'type' => 'color', 'options' => ['#36407A', '#1E9C72'], 'default' => '#36407A', 'apply' => 'var:--accent']]);
    $step = json_encode([['key' => 'density', 'label' => 'ความแน่น', 'type' => 'enum', 'options' => ['compact', 'cozy'], 'default' => 'cozy', 'apply' => 'attr']]);

    return str_replace(
        ['<section data-dp-step data-title="Block หรือเก็บไว้" data-sub="ก่อนยืนยัน SO">', '<body data-dp="Manual SO ก่อนยืนยัน รอบ 1">'],
        ["<section data-dp-step data-title=\"Block หรือเก็บไว้\" data-sub=\"ก่อนยืนยัน SO\"><script type=\"application/json\" data-dp-tweaks>{$step}</script>", "<body data-dp=\"Manual SO ก่อนยืนยัน รอบ 1\"><script type=\"application/json\" data-dp-tweaks>{$page}</script>"],
        designHtml(),
    );
}

it('saves tweaks next to the pick, kept to what the page declares', function (): void {
    publishRound(files: ['index.html' => tweakedHtml()]);

    actingAs(kradanUser('วิภา'))->putJson(pickUrl(), [
        'options' => ['A'],
        'tweaks' => ['*' => ['accent' => '#1E9C72', 'density' => 'cozy', 'bogus' => 1], 'B' => ['density' => 'compact'], 'Z' => ['accent' => '#1E9C72']],
    ])
        ->assertOk()
        ->assertJsonPath('picks.0.options', ['A'])
        ->assertJsonPath('picks.0.tweaks', ['*' => ['accent' => '#1E9C72'], 'B' => ['density' => 'compact']]);
});

it('keeps tweaks a pick leaves out, keeps a tweaks-only answer, and clears the row once nothing is left', function (): void {
    publishRound(files: ['index.html' => tweakedHtml()]);
    $user = kradanUser('วิภา');

    actingAs($user)->putJson(pickUrl(), ['options' => [], 'tweaks' => ['*' => ['accent' => '#1E9C72']]])->assertOk()->assertJsonCount(1, 'picks');
    actingAs($user)->putJson(pickUrl(), ['options' => ['B']])->assertOk()->assertJsonPath('picks.0.tweaks', ['*' => ['accent' => '#1E9C72']]);
    actingAs($user)->putJson(pickUrl(), ['options' => []])->assertOk()->assertJsonCount(1, 'picks');

    expect(Pick::query()->value('tweaks'))->toBe(['*' => ['accent' => '#1E9C72']]);

    actingAs($user)->putJson(pickUrl(), ['options' => [], 'tweaks' => ['*' => ['accent' => '#36407A']]])->assertOk()->assertJsonCount(0, 'picks');

    expect(Pick::query()->count())->toBe(0);
});

it('a page without tweaks keeps the pick shape it always had', function (): void {
    publishRound();

    actingAs(kradanUser())->putJson(pickUrl(), ['options' => ['A'], 'tweaks' => ['*' => ['accent' => '#1E9C72']]])
        ->assertOk()
        ->assertJsonMissingPath('picks.0.tweaks');
});

it('prints the changed tweaks in review.md and lists them in review.json', function (): void {
    $round = publishRound(files: ['index.html' => tweakedHtml()]);

    actingAs(kradanUser('วิภา'))->putJson(pickUrl(), ['options' => ['A'], 'tweaks' => ['*' => ['accent' => '#1E9C72'], 'B' => ['density' => 'compact']]]);

    $review = ReviewBuilder::for($round->refresh());

    expect($review->markdown())->toContain("1. Block หรือเก็บไว้ → A: วิภา\n   ⚙ วิภา: สีหลัก → #1E9C72\n   ⚙ วิภา (B): ความแน่น → compact\n")
        ->and($review->json()['steps'][0]['tweaks'])->toBe([
            ['user' => 'วิภา', 'option' => null, 'key' => 'accent', 'label' => 'สีหลัก', 'value' => '#1E9C72', 'text' => '#1E9C72'],
            ['user' => 'วิภา', 'option' => 'B', 'key' => 'density', 'label' => 'ความแน่น', 'value' => 'compact', 'text' => 'compact'],
        ])
        ->and($review->json()['steps'][1]['tweaks'])->toBe([]);
});
