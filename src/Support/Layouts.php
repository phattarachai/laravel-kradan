<?php

declare(strict_types=1);

namespace Phattarachai\Kradan\Support;

/**
 * จัดเรียง: how far a person dragged each frame of a step, `{"<frame key>": {x, y}}` in board pixels.
 * The same rules as the board's layout.js.
 */
final class Layouts
{
    public const int MAX_SHIFT = 20000;

    public const int MAX_KEYS = 200;

    private const int MAX_KEY = 300;

    /**
     * Whole pixels within bounds, none at 0,0, at most MAX_KEYS; [] when none.
     *
     * @return array<string, array{x: int, y: int}>
     */
    public static function clean(mixed $raw): array
    {
        if (! is_array($raw) || ($raw !== [] && array_is_list($raw))) {
            return [];
        }

        $out = [];

        foreach ($raw as $key => $shift) {
            if (count($out) >= self::MAX_KEYS) {
                break;
            }

            $key = (string) $key;
            $x = is_array($shift) ? self::int($shift['x'] ?? null) : null;
            $y = is_array($shift) ? self::int($shift['y'] ?? null) : null;

            if ($key === '' || mb_strlen($key) > self::MAX_KEY || $x === null || $y === null || ($x === 0 && $y === 0)) {
                continue;
            }

            $out[$key] = ['x' => self::clamp($x), 'y' => self::clamp($y)];
        }

        return $out;
    }

    private static function int(mixed $value): ?int
    {
        if (is_int($value)) {
            return $value;
        }

        if (is_float($value) && is_finite($value)) {
            return (int) round($value);
        }

        return is_string($value) && preg_match('/^-?\d+(\.\d+)?$/', trim($value)) === 1 ? (int) round((float) trim($value)) : null;
    }

    private static function clamp(int $n): int
    {
        return max(-self::MAX_SHIFT, min(self::MAX_SHIFT, $n));
    }
}
