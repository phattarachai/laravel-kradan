<?php

declare(strict_types=1);

use Phattarachai\Kradan\Support\StepParser;
use Phattarachai\Kradan\Support\Tweaks;

const ACCENT = ['key' => 'accent', 'label' => 'สีหลัก', 'type' => 'color', 'options' => ['#36407A', '#1E9C72'], 'default' => '#36407A', 'apply' => 'var:--accent'];
const DENSITY = ['key' => 'density', 'label' => 'ความแน่น', 'type' => 'enum', 'options' => ['compact', 'cozy'], 'default' => 'cozy', 'apply' => 'attr'];
const RADIUS = ['key' => 'radius', 'label' => 'มุมโค้ง', 'type' => 'range', 'min' => 0, 'max' => 24, 'step' => 2, 'unit' => 'px', 'default' => 8, 'apply' => 'var:--radius'];
const DARK = ['key' => 'dark', 'label' => 'โหมดมืด', 'type' => 'boolean', 'apply' => 'attr'];

it('keeps the entries a declaration can use, fills defaults and labels, and the last of a key wins', function (): void {
    $list = Tweaks::parse((string) json_encode([
        ACCENT, DENSITY, RADIUS, DARK,
        ['key' => 'variant', 'type' => 'enum', 'options' => ['A', 'B'], 'apply' => 'query'],
        ['key' => 'free', 'type' => 'color', 'apply' => 'var:--free'],
        ['key' => 'bad key', 'type' => 'enum', 'options' => ['a']],
        ['key' => 'nope', 'type' => 'slider', 'min' => 0, 'max' => 1],
        ['key' => 'noopts', 'type' => 'enum', 'options' => []],
        ['key' => 'flat', 'type' => 'range', 'min' => 4, 'max' => 4],
        ['key' => 'inject', 'type' => 'color', 'apply' => 'var:--x;color:red'],
        ['key' => 'shady', 'type' => 'color', 'options' => ['url(https://x.test/a.png)', 'red;background:blue', 'rgb(1, 2, 3)']],
        [...DENSITY, 'default' => 'roomy'],
    ]));

    expect(array_column($list, 'key'))->toBe(['accent', 'density', 'radius', 'dark', 'variant', 'free', 'shady'])
        ->and($list[1]['default'])->toBe('compact')
        ->and($list[3]['default'])->toBeFalse()
        ->and($list[4]['label'])->toBe('variant')
        ->and($list[4]['default'])->toBe('A')
        ->and($list[5]['default'])->toBe('#000000')
        ->and($list[6]['options'])->toBe(['rgb(1, 2, 3)'])
        ->and(Tweaks::parse('not json'))->toBe([])
        ->and(Tweaks::parse([['key' => 'a', 'type' => 'boolean']])[0]['apply'])->toBe('attr');
});

it('lets a step block override the page block by key and add its own', function (): void {
    $merged = Tweaks::merge(Tweaks::parse([ACCENT, DENSITY]), Tweaks::parse([[...ACCENT, 'options' => ['#000000', '#ffffff'], 'default' => '#ffffff'], DARK]));

    expect(array_map(fn (array $d): array => [$d['key'], $d['default']], $merged))->toBe([['accent', '#ffffff'], ['density', 'cozy'], ['dark', false]]);
});

it('keeps only valid, changed values: "*" at its default goes, unknown keys and options go, ranges snap', function (): void {
    $decls = Tweaks::parse([ACCENT, DENSITY, RADIUS, DARK]);

    expect(Tweaks::clean($decls, ['*' => ['accent' => '#36407A', 'density' => 'compact', 'radius' => 13, 'dark' => 'true', 'other' => 1], 'B' => ['accent' => '#36407A'], 'Z' => ['accent' => '#1E9C72']], ['A', 'B']))
        ->toBe(['*' => ['density' => 'compact', 'radius' => 14], 'B' => ['accent' => '#36407A']])
        ->and(Tweaks::clean($decls, ['*' => ['accent' => '#123456', 'radius' => 99]], []))->toBe(['*' => ['radius' => 24]])
        ->and(Tweaks::clean($decls, null, ['A']))->toBe([])
        ->and(Tweaks::clean($decls, [['accent' => '#1E9C72']], ['A']))->toBe([]);
});

it('prints step-wide lines first, then overrides that differ from what the option shows without them', function (): void {
    $lines = Tweaks::lines([ACCENT, DENSITY, RADIUS, DARK], ['*' => ['accent' => '#1E9C72', 'radius' => 13, 'dark' => true], 'B' => ['accent' => '#1E9C72', 'density' => 'compact'], 'A' => ['accent' => '#36407A']], ['A', 'B']);

    expect(array_map(fn (array $l): array => [$l['option'], $l['label'], $l['text']], $lines))->toBe([
        [null, 'สีหลัก', '#1E9C72'], [null, 'มุมโค้ง', '14px'], [null, 'โหมดมืด', 'เปิด'],
        ['A', 'สีหลัก', '#36407A'], ['B', 'ความแน่น', 'compact'],
    ])
        ->and(Tweaks::lines([ACCENT], ['*' => ['accent' => '#36407A']], []))->toBe([]);
});

it('reads the page\'s and each step\'s tweaks, and lists them only on a step that has some', function (): void {
    $page = json_encode([ACCENT, DENSITY]);
    $step = json_encode([[...DENSITY, 'default' => 'compact'], DARK]);
    $html = <<<HTML
    <body data-dp="T">
      <script type="application/json" data-dp-tweaks>{$page}</script>
      <section data-dp-step data-title="Q"><script type="application/json" data-dp-tweaks>{$step}</script>
        <div data-dp-option data-key="A">a</div><div data-dp-option data-key="B">b</div></section>
      <section data-dp-step data-title="S"><p>x</p></section>
    </body>
    HTML;

    $steps = new StepParser()->parse($html, fn (): ?string => null)['steps'];
    $plain = new StepParser()->parse('<body data-dp="T"><section data-dp-step data-title="Q"></section></body>', fn (): ?string => null)['steps'];
    $whole = new StepParser()->parse("<body data-dp=\"T\"><script type=\"application/json\" data-dp-tweaks>{$page}</script><p>x</p></body>", fn (): ?string => null)['steps'];

    expect(array_map(fn (array $d): array => [$d['key'], $d['default']], $steps[0]['tweaks']))->toBe([['accent', '#36407A'], ['density', 'compact'], ['dark', false]])
        ->and(array_column($steps[1]['tweaks'], 'key'))->toBe(['accent', 'density'])
        ->and($plain[0])->not->toHaveKey('tweaks')
        ->and(array_column($whole[0]['tweaks'], 'key'))->toBe(['accent', 'density']);
});
