<?php

declare(strict_types=1);

namespace Phattarachai\Kradan\Support;

use Phattarachai\Kradan\Kradan;

/**
 * A review page's tweaks: the live levers a page or a step declares in
 * `<script type="application/json" data-dp-tweaks>`, and the values a person
 * set for a step, kept as `{"*": {key: value}, "<option>": {key: value}}`.
 * The same rules as the board's tweaks.js, so the review lines match.
 *
 * @phpstan-type Tweak array{key: string, label: string, type: string, apply: string, options?: list<string>, min?: int|float, max?: int|float, step?: int|float, unit?: string, default: string|bool|int|float}
 * @phpstan-type Line array{option: ?string, key: string, label: string, value: mixed, text: string}
 */
final class Tweaks
{
    public const string ALL = '*';

    private const array TYPES = ['color', 'enum', 'boolean', 'range'];

    private const int MAX = 16;

    private const string KEY = '/^[A-Za-z][A-Za-z0-9_-]{0,31}$/';

    private const string VAR = '/^--[A-Za-z0-9_-]{1,64}$/';

    private const string HEX = '/^#[0-9a-fA-F]{6}$/';

    /** a colour the panel paints as a swatch: a hex, a name, rgb()/hsl()/oklch(), never a url() */
    private const string COLOUR = '#^[\#A-Za-z0-9 (),.%/-]{1,64}$#';

    /**
     * A declaration, from the script's JSON text or an array: the entries that can be used, by key.
     *
     * @return list<Tweak>
     */
    public static function parse(mixed $source): array
    {
        if (is_string($source)) {
            $source = json_decode($source, true);
        }

        if (! is_array($source) || ! array_is_list($source)) {
            return [];
        }

        $out = [];

        foreach ($source as $raw) {
            $entry = self::entry($raw);

            if ($entry !== null) {
                $out = self::put($out, $entry);
            }
        }

        return array_slice($out, 0, self::MAX);
    }

    /**
     * A step's tweaks: the page's, then the step's, a step entry replacing the page's of the same key.
     *
     * @param  list<Tweak>  $page
     * @param  list<Tweak>  $step
     * @return list<Tweak>
     */
    public static function merge(array $page, array $step): array
    {
        $out = $page;

        foreach ($step as $entry) {
            $out = self::put($out, $entry);
        }

        return array_slice($out, 0, self::MAX);
    }

    /**
     * The values to keep for a step: declared keys with a valid value, `*` only where it differs from the default,
     * an option only when the step has it.
     *
     * @param  list<Tweak>  $decls
     * @param  list<string>  $optionKeys
     * @return array<string, array<string, mixed>>
     */
    public static function clean(array $decls, mixed $values, array $optionKeys): array
    {
        if (! is_array($values) || ($values !== [] && array_is_list($values))) {
            return [];
        }

        $out = [];

        foreach ($values as $scope => $map) {
            $scope = (string) $scope;

            if (($scope !== self::ALL && ! in_array($scope, $optionKeys, strict: true)) || ! is_array($map) || ($map !== [] && array_is_list($map))) {
                continue;
            }

            $kept = [];

            foreach ($decls as $decl) {
                if (! array_key_exists($decl['key'], $map)) {
                    continue;
                }

                $value = self::value($decl, $map[$decl['key']]);

                if ($value !== null && ! ($scope === self::ALL && $value[0] === $decl['default'])) {
                    $kept[$decl['key']] = $value[0];
                }
            }

            if ($kept !== []) {
                $out[$scope] = $kept;
            }
        }

        return $out;
    }

    /**
     * The changed values as the review prints them: the step-wide ones in declaration order, then each option's
     * overrides in the step's option order, where they differ from what the option shows without them.
     *
     * @param  list<string>  $optionKeys
     * @return list<Line>
     */
    public static function lines(mixed $decls, mixed $values, array $optionKeys): array
    {
        $list = self::parse($decls);
        $kept = self::clean($list, $values, $optionKeys);
        $all = $kept[self::ALL] ?? [];
        $lines = [];

        foreach ($list as $decl) {
            if (array_key_exists($decl['key'], $all)) {
                $lines[] = self::line(null, $decl, $all[$decl['key']]);
            }
        }

        foreach ($optionKeys as $option) {
            foreach ($list as $decl) {
                $own = $kept[$option] ?? [];
                $base = array_key_exists($decl['key'], $all) ? $all[$decl['key']] : $decl['default'];

                if (array_key_exists($decl['key'], $own) && $own[$decl['key']] !== $base) {
                    $lines[] = self::line($option, $decl, $own[$decl['key']]);
                }
            }
        }

        return $lines;
    }

    /**
     * How a value reads in the review: เปิด/ปิด, a number with its unit.
     *
     * @param  Tweak  $decl
     */
    public static function text(array $decl, mixed $value): string
    {
        return match ($decl['type']) {
            'boolean' => Kradan::trans($value === true ? 'tweak_on' : 'tweak_off'),
            'range' => self::number($value).($decl['unit'] ?? ''),
            default => is_scalar($value) ? (string) $value : '',
        };
    }

    /**
     * @param  Tweak  $decl
     * @return Line
     */
    private static function line(?string $option, array $decl, mixed $value): array
    {
        return ['option' => $option, 'key' => $decl['key'], 'label' => $decl['label'], 'value' => $value, 'text' => self::text($decl, $value)];
    }

    /**
     * A value the reviewer set, made valid for its entry: [value], or null when it isn't one.
     *
     * @param  Tweak  $decl
     * @return array{0: string|bool|int|float}|null
     */
    public static function value(array $decl, mixed $value): ?array
    {
        if ($decl['type'] === 'boolean') {
            return is_bool($value) ? [$value] : null;
        }

        if ($decl['type'] === 'range') {
            $number = self::num($value);

            return $number === null ? null : [self::snap($decl, $number)];
        }

        $text = self::str($value);

        if (isset($decl['options'])) {
            return in_array($text, $decl['options'], strict: true) ? [$text] : null;
        }

        return preg_match(self::HEX, $text) === 1 || $text === $decl['default'] ? [$text] : null;
    }

    /**
     * @return Tweak|null
     */
    private static function entry(mixed $raw): ?array
    {
        if (! is_array($raw) || ($raw !== [] && array_is_list($raw))) {
            return null;
        }

        $key = self::str($raw['key'] ?? null, 32);
        $type = $raw['type'] ?? null;

        if (preg_match(self::KEY, $key) !== 1 || ! in_array($type, self::TYPES, strict: true)) {
            return null;
        }

        $apply = self::str($raw['apply'] ?? 'attr', 80);
        $validApply = in_array($apply, ['attr', 'query'], strict: true) || (str_starts_with($apply, 'var:') && preg_match(self::VAR, substr($apply, 4)) === 1);

        if (! $validApply) {
            return null;
        }

        $out = ['key' => $key, 'label' => self::str($raw['label'] ?? null, 60) ?: $key, 'type' => $type, 'apply' => $apply];
        $options = is_array($raw['options'] ?? null) ? array_values(array_unique(array_filter(
            array_map(fn (mixed $option): string => $type === 'color' ? self::colour(self::str($option)) : self::str($option), $raw['options']),
            fn (string $option): bool => $option !== '',
        ))) : [];

        return match ($type) {
            'color' => self::color($out, $options, self::colour(self::str($raw['default'] ?? null))),
            'enum' => $options === [] ? null : [...$out, 'options' => $options, 'default' => in_array(self::str($raw['default'] ?? null), $options, strict: true) ? self::str($raw['default']) : $options[0]],
            'boolean' => [...$out, 'default' => ($raw['default'] ?? null) === true],
            default => self::range($out, $raw),
        };
    }

    /**
     * @param  array{key: string, label: string, type: string, apply: string}  $out
     * @param  list<string>  $options
     * @return Tweak
     */
    private static function color(array $out, array $options, string $default): array
    {
        if ($options === []) {
            return [...$out, 'default' => $default ?: '#000000'];
        }

        return [...$out, 'options' => $options, 'default' => in_array($default, $options, strict: true) ? $default : $options[0]];
    }

    /**
     * @param  array{key: string, label: string, type: string, apply: string}  $out
     * @param  array<mixed>  $raw
     * @return Tweak|null
     */
    private static function range(array $out, array $raw): ?array
    {
        $min = self::num($raw['min'] ?? null);
        $max = self::num($raw['max'] ?? null);
        $step = self::num($raw['step'] ?? null) ?? 1;

        if ($min === null || $max === null || $min >= $max || $step <= 0) {
            return null;
        }

        $range = [...$out, 'min' => $min, 'max' => $max, 'step' => $step];
        $unit = self::str($raw['unit'] ?? null, 12);

        if ($unit !== '') {
            $range['unit'] = $unit;
        }

        $range['default'] = self::snap($range, self::num($raw['default'] ?? null) ?? $min);

        return $range;
    }

    /**
     * A range value on the slider's grid, without float dust.
     *
     * @param  array{min?: int|float, max?: int|float, step?: int|float}  $decl
     */
    private static function snap(array $decl, int|float $value): int|float
    {
        $min = $decl['min'] ?? 0;
        $max = $decl['max'] ?? 0;
        $step = $decl['step'] ?? 1;
        $clamped = min($max, max($min, $value));
        $places = max(self::decimals($step), self::decimals($min));
        $stepped = round(min($max, $min + round(($clamped - $min) / $step) * $step), $places);

        return floor($stepped) === $stepped && abs($stepped) < PHP_INT_MAX ? (int) $stepped : $stepped;
    }

    private static function decimals(int|float $number): int
    {
        $parts = explode('.', self::number($number));

        return strlen($parts[1] ?? '');
    }

    private static function number(mixed $value): string
    {
        return is_int($value) || is_float($value) ? (string) $value : '';
    }

    private static function num(mixed $value): int|float|null
    {
        if ((is_int($value) || is_float($value)) && is_finite((float) $value)) {
            return $value;
        }

        return is_string($value) && trim($value) !== '' && is_numeric(trim($value)) ? 0 + trim($value) : null;
    }

    private static function str(mixed $value, int $max = 64): string
    {
        return is_string($value) || is_int($value) || is_float($value) ? mb_substr(trim((string) $value), 0, $max) : '';
    }

    private static function colour(string $value): string
    {
        return preg_match(self::COLOUR, $value) === 1 && preg_match('/url\s*\(/i', $value) !== 1 ? $value : '';
    }

    /**
     * @param  list<Tweak>  $list
     * @param  Tweak  $entry
     * @return list<Tweak>
     */
    private static function put(array $list, array $entry): array
    {
        foreach ($list as $i => $existing) {
            if ($existing['key'] === $entry['key']) {
                $list[$i] = $entry;

                return $list;
            }
        }

        $list[] = $entry;

        return $list;
    }
}
