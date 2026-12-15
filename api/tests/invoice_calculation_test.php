<?php
declare(strict_types=1);

require_once __DIR__ . '/../lib/invoices.php';

function assertSameValue(mixed $expected, mixed $actual, string $message): void
{
    if ($expected !== $actual) {
        throw new RuntimeException($message . ': expected ' . var_export($expected, true)
            . ', got ' . var_export($actual, true));
    }
}

$unpaid = calculateInvoiceAmounts(10001, 'Unpaid');
assertSameValue(0, $unpaid['paid_cents'], 'Unpaid paid amount');
assertSameValue(10001, $unpaid['remaining_cents'], 'Unpaid remaining amount');

$advance = calculateInvoiceAmounts(10001, 'Advance');
assertSameValue(5001, $advance['paid_cents'], 'Advance paid amount rounds half cents up');
assertSameValue(5000, $advance['remaining_cents'], 'Advance remaining amount');

$paid = calculateInvoiceAmounts(10001, 'Paid');
assertSameValue(10001, $paid['paid_cents'], 'Paid paid amount');
assertSameValue(0, $paid['remaining_cents'], 'Paid remaining amount');

$canceled = calculateInvoiceAmounts(10001, 'Canceled');
assertSameValue(0, $canceled['paid_cents'], 'Canceled paid amount');
assertSameValue(0, $canceled['remaining_cents'], 'Canceled remaining amount');

assertSameValue(1, decimalToScaledInt('0.0001', 4, 'quantity'), 'Fractional quantity minimum');
assertSameValue(55000, decimalToScaledInt('5.5', 4, 'quantity'), 'Fractional quantity');
assertSameValue(1001, decimalToScaledInt(10.01, 2, 'price'), 'Price cents');

$items = normalizeInvoiceItems([
    ['title' => 'Half unit', 'quantity' => '0.5', 'unit_price' => '12.35'],
    ['title' => 'Whole unit', 'quantity' => 1, 'unit_price' => 2],
]);
assertSameValue(818, $items['subtotal_cents'], 'Subtotal sums rounded line-item totals');
assertSameValue('6.18', $items['items'][0]['total'], 'Half-unit line item');

try {
    calculateInvoiceAmounts(100, 'Unknown');
    throw new RuntimeException('Invalid status should fail');
} catch (ApiException $error) {
    assertSameValue(400, $error->status, 'Invalid status HTTP status');
}

foreach ([0 => 'A', 25 => 'Z', 26 => 'AA', 701 => 'ZZ', 702 => 'AAA'] as $sequence => $letters) {
    assertSameValue($letters, sequenceLetters($sequence), "Letters for sequence $sequence");
}

echo "Invoice calculations passed.\n";
