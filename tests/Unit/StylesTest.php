<?php

declare(strict_types=1);

use Phattarachai\Kradan\Support\Styles;

it('keeps only listed properties with valid new values, and props win over a move', function (): void {
    $style = Styles::clean([
        'sel' => 'main > h2',
        'text' => " เล่างาน\n ให้เราฟัง ",
        'props' => [
            'font-size' => ['from' => '17px', 'to' => '19px'],
            'font-weight' => ['from' => '400', 'to' => '650'],
            'color' => ['from' => 'rgb(0, 0, 0)', 'to' => 'red'],
            'background-color' => ['from' => 'transparent', 'to' => 'var(--paper)'],
            'padding-block' => ['from' => '8px', 'to' => '-4px'],
            'text-align' => ['from' => 'left', 'to' => 'left'],
            'position' => ['from' => 'static', 'to' => 'fixed'],
        ],
        'move' => ['dx' => 8, 'dy' => 0],
    ]);

    expect($style)->toBe([
        'sel' => 'main > h2',
        'text' => 'เล่างาน ให้เราฟัง',
        'props' => ['font-size' => ['from' => '17px', 'to' => '19px'], 'background-color' => ['from' => 'transparent', 'to' => 'var(--paper)']],
    ]);
});

it('keeps a move as whole pixels within bounds, and nothing for a zero move or no selector', function (): void {
    expect(Styles::clean(['sel' => '.note', 'move' => ['dx' => 23.6, 'dy' => '-12']]))->toBe(['sel' => '.note', 'text' => '', 'move' => ['dx' => 24, 'dy' => -12]])
        ->and(Styles::clean(['sel' => '.note', 'move' => ['dx' => 99999, 'dy' => 0]])['move'] ?? null)->toBe(['dx' => 4000, 'dy' => 0])
        ->and(Styles::clean(['sel' => '.note', 'move' => ['dx' => 0, 'dy' => 0]]))->toBeNull()
        ->and(Styles::clean(['sel' => '', 'move' => ['dx' => 4, 'dy' => 0]]))->toBeNull()
        ->and(Styles::clean(['x']))->toBeNull();
});

it('words a change as the board does: 17 → 19px, a real minus on a move', function (): void {
    expect(Styles::words(['sel' => 'x', 'props' => ['font-weight' => ['from' => '400', 'to' => '600'], 'font-size' => ['from' => '17px', 'to' => '19px']]]))->toBe('font-size 17 → 19px, font-weight 400 → 600')
        ->and(Styles::words(['sel' => 'x', 'props' => ['width' => ['from' => '', 'to' => 'auto']]]))->toBe('width auto')
        ->and(Styles::words(['sel' => 'x', 'move' => ['dx' => 24, 'dy' => -12]]))->toBe('ย้าย +24, −12')
        ->and(Styles::mark(['sel' => 'x', 'move' => ['dx' => 4, 'dy' => 0]]))->toBe('↔')
        ->and(Styles::mark(['sel' => 'x', 'props' => ['gap' => ['from' => '0px', 'to' => '8px']]]))->toBe('◐');
});
