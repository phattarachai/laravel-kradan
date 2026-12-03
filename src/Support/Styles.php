<?php

declare(strict_types=1);

namespace Phattarachai\Kradan\Support;

use Phattarachai\Kradan\Kradan;

/**
 * จัดวาง: one element of a frame restyled or nudged, kept on a comment as
 * `{sel, text, props: {prop: {from, to}}}` (◐) or `{sel, text, move: {dx, dy}}` (↔).
 * The same rules as the board's styles.js, so the review lines match.
 *
 * @phpstan-type Style array{sel: string, text: string, props?: array<string, array{from: string, to: string}>, move?: array{dx: int, dy: int}}
 */
final class Styles
{
    private const string PX = '/^-?\d{1,4}(\.\d{1,2})?px$/';

    private const string PX_POS = '/^\d{1,4}(\.\d{1,2})?px$/';

    private const string VAR = '/^var\(--[A-Za-z0-9_-]{1,64}\)$/';

    /** the properties in the order the review prints them, with what a new value may be */
    public const array PROPS = [
        'font-size' => self::PX_POS,
        'font-weight' => '/^[1-9]00$/',
        'color' => self::VAR,
        'background-color' => self::VAR,
        'margin-top' => self::PX,
        'margin-bottom' => self::PX,
        'padding-block' => self::PX_POS,
        'padding-inline' => self::PX_POS,
        'gap' => self::PX_POS,
        'width' => '/^(\d{1,4}(\.\d{1,2})?px|auto)$/',
        'text-align' => '/^(left|center|right|justify)$/',
    ];

    public const int MAX_MOVE = 4000;

    private const int MAX_SEL = 500;

    private const int MAX_TEXT = 200;

    private const int MAX_VALUE = 100;

    /**
     * A style as it may be kept: props win when a record carries both; null when nothing is left.
     *
     * @return Style|null
     */
    public static function clean(mixed $raw): ?array
    {
        if (! is_array($raw) || ($raw !== [] && array_is_list($raw))) {
            return null;
        }

        $sel = is_string($raw['sel'] ?? null) ? trim($raw['sel']) : '';

        if ($sel === '' || mb_strlen($sel) > self::MAX_SEL) {
            return null;
        }

        $text = mb_substr(self::oneLine(is_string($raw['text'] ?? null) ? $raw['text'] : ''), 0, self::MAX_TEXT);
        $props = self::props($raw['props'] ?? null);

        if ($props !== []) {
            return ['sel' => $sel, 'text' => $text, 'props' => $props];
        }

        $move = is_array($raw['move'] ?? null) ? $raw['move'] : [];
        $dx = self::int($move['dx'] ?? null);
        $dy = self::int($move['dy'] ?? null);

        if ($dx === null || $dy === null || ($dx === 0 && $dy === 0)) {
            return null;
        }

        return ['sel' => $sel, 'text' => $text, 'move' => ['dx' => self::clampMove($dx), 'dy' => self::clampMove($dy)]];
    }

    /**
     * What the review says after the element: "font-size 17 → 19px, …" or "ย้าย +24, −12".
     */
    public static function words(mixed $style): string
    {
        $style = self::clean($style);

        if ($style === null) {
            return '';
        }

        if (isset($style['move'])) {
            return Kradan::trans('style_moved').' '.self::signed($style['move']['dx']).', '.self::signed($style['move']['dy']);
        }

        $parts = [];

        foreach ($style['props'] ?? [] as $prop => $change) {
            $parts[] = "{$prop} ".($change['from'] === '' ? '' : self::fromText($change['from'], $change['to']).' → ').$change['to'];
        }

        return implode(', ', $parts);
    }

    /**
     * ◐ for a restyle, ↔ for a move.
     */
    public static function mark(mixed $style): string
    {
        return isset(self::clean($style)['move']) ? '↔' : '◐';
    }

    /**
     * @return array<string, array{from: string, to: string}>
     */
    private static function props(mixed $raw): array
    {
        if (! is_array($raw) || ($raw !== [] && array_is_list($raw))) {
            return [];
        }

        $out = [];

        foreach (self::PROPS as $prop => $pattern) {
            $change = $raw[$prop] ?? null;

            if (! is_array($change) || ! is_string($change['to'] ?? null) || preg_match($pattern, $change['to']) !== 1) {
                continue;
            }

            $from = mb_substr(self::oneLine(is_string($change['from'] ?? null) ? $change['from'] : ''), 0, self::MAX_VALUE);

            if ($change['to'] !== $from) {
                $out[$prop] = ['from' => $from, 'to' => $change['to']];
            }
        }

        return $out;
    }

    private static function signed(int $n): string
    {
        return match (true) {
            $n > 0 => "+{$n}",
            $n < 0 => '−'.(-$n),
            default => '0',
        };
    }

    private static function fromText(string $from, string $to): string
    {
        $px = '/^-?[\d.]+px$/';

        return preg_match($px, $from) === 1 && preg_match($px, $to) === 1 ? substr($from, 0, -2) : $from;
    }

    private static function int(mixed $value): ?int
    {
        if (is_int($value)) {
            return $value;
        }

        if (is_float($value) && is_finite($value)) {
            return (int) floor($value + 0.5);
        }

        return is_string($value) && preg_match('/^-?\d+(\.\d+)?$/', trim($value)) === 1 ? (int) floor((float) trim($value) + 0.5) : null;
    }

    private static function clampMove(int $n): int
    {
        return max(-self::MAX_MOVE, min(self::MAX_MOVE, $n));
    }

    private static function oneLine(string $text): string
    {
        return trim((string) preg_replace('/\s+/u', ' ', $text));
    }
}
