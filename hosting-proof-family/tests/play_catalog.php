<?php
declare(strict_types=1);
// Load only the pure production predicate, avoiding front-controller side effects.
$source = file_get_contents(__DIR__ . '/../deploy/cpanel-staging/api/index.php');
$start = strpos($source, 'function fhc_play_offer_allowed(');
if ($start === false) throw new RuntimeException('Production catalog predicate missing');
$end = strpos($source, "\nfunction fhc_play_apply_locked(", $start);
if ($end === false) throw new RuntimeException('Predicate boundary missing');
eval(substr($source, $start, $end - $start));
$play = ['products' => ['family_hub_premium' => ['premium-monthly' => [null, 'premium-monthly-trial'], 'premium-yearly' => [null]]]];
$cases = [
    ['premium-monthly', null, true],
    ['premium-monthly', 'premium-monthly-trial', true],
    ['premium-yearly', null, true],
    ['premium-yearly', 'premium-monthly-trial', false],
    ['premium-monthly', 'other-offer', false],
    ['premium-monthly', '', false],
    ['premium-monthly', false, false],
    ['premium-monthly', 0, false],
    ['premium-monthly', [], false],
    ['premium-monthly', "premium-monthly-trial\n", false],
    ['missing', null, false],
];
$n = 0;
foreach ($cases as [$base, $offer, $expected]) {
    if (fhc_play_offer_allowed($play, 'family_hub_premium', $base, $offer) !== $expected) throw new RuntimeException('Catalog case failed: '.json_encode([$base, $offer]));
    $n++;
}
foreach ([[], ['products' => ['family_hub_premium' => ['premium-monthly']]], ['products' => ['family_hub_premium' => ['premium-monthly' => ['offer' => null]]]]] as $malformed) {
    if (fhc_play_offer_allowed($malformed, 'family_hub_premium', 'premium-monthly', null)) throw new RuntimeException('Malformed/flat map accepted');
    $n++;
}
if (fhc_play_offer_allowed($play, 'missing-product', 'premium-monthly', null)) throw new RuntimeException('Unknown product accepted');
echo 'PASS catalog cases='.($n + 1).PHP_EOL;
