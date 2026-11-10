<?php
declare(strict_types=1);

require_once __DIR__ . '/invoices.php';

function loadInvoiceRenderData(int $userId, int $invoiceId): array
{
    $invoice = getOwnedInvoice($userId, $invoiceId);
    $statement = database()->prepare('SELECT * FROM company WHERE user_id = ?');
    $statement->execute([$userId]);
    $company = $statement->fetch() ?: [];
    $totalCents = decimalToScaledInt((string)$invoice['subtotal'], 2, 'Invoice subtotal');
    return [
        'invoice' => $invoice,
        'company' => $company,
        'amounts' => calculateInvoiceAmounts($totalCents, (string)$invoice['status']),
    ];
}

function formatDisplayQuantity(string $quantity): string
{
    return rtrim(rtrim($quantity, '0'), '.') ?: '0';
}

// Table-based layout so the same markup works in browsers and in Dompdf (no flexbox).
function buildInvoiceHtml(array $data, bool $forPdf): string
{
    $invoice = $data['invoice'];
    $company = $data['company'];
    $amounts = $data['amounts'];
    $advanceRequired = (bool)$invoice['advance_required'];
    $status = strtoupper((string)$invoice['status']);
    $money = static fn(int $cents): string => '$' . number_format($cents / 100, 2, '.', ',');

    $css = 'body{margin:0;font-family:DejaVu Sans,Arial,sans-serif;font-size:12px;color:#263247}'
        . 'h1{color:#1a2a52;font-size:26px;margin:0 0 16px}table{width:100%;border-collapse:collapse}'
        . '.items{margin-top:24px}.items th{background:#1a2a52;color:#fff;text-align:left;padding:8px}'
        . '.items td{padding:8px;border-bottom:1px solid #ddd;vertical-align:top}.items tr{page-break-inside:avoid}'
        . '.right{text-align:right}.totals{width:45%;margin:14px 0 0 55%}.totals td{padding:4px 8px}'
        . '.totals .final td{background:#1a2a52;color:#fff;font-weight:bold}.block{margin-top:14px}'
        . '.thanks{text-align:center;margin-top:20px}.muted{color:#5a667a}'
        . '.watermark{position:fixed;top:40%;left:0;width:100%;text-align:center;font-size:90px;'
        . 'font-weight:bold;color:#000;opacity:.06}@page{margin:10mm 12mm}';
    if (!$forPdf) {
        $css .= 'body{padding:32px;background:#f0f2f5}main{max-width:820px;margin:auto;padding:40px;background:#fff;'
            . 'border-radius:12px;font-size:14px}.watermark{z-index:0}'
            . 'button{padding:10px 18px;margin-bottom:20px}@media print{body{padding:0;background:#fff}'
            . 'main{padding:0}button{display:none}}';
    }

    $html = '<!doctype html><html lang="en"><head><meta charset="utf-8">'
        . '<meta name="viewport" content="width=device-width, initial-scale=1"><title>'
        . htmlEscape($invoice['invoice_number']) . ' - ' . htmlEscape($invoice['status'])
        . '</title><style>' . $css . '</style></head><body>';
    $html .= '<div class="watermark">' . htmlEscape($status) . '</div><main>';
    if (!$forPdf) {
        $html .= '<button onclick="window.print()">Print</button>';
    }
    $html .= '<h1>Invoice</h1><table><tr><td><strong>' . htmlEscape($company['name'] ?? '') . '</strong><br>'
        . nl2br(htmlEscape($company['address'] ?? '')) . '<br>' . htmlEscape($company['email'] ?? '')
        . '<br>' . htmlEscape($company['phone'] ?? '') . '</td><td class="right">Invoice Due<br><strong>'
        . $money($amounts['total_cents']) . '</strong></td></tr></table>';
    $html .= '<table class="block"><tr><td><strong>Bill To:</strong><br>'
        . htmlEscape($invoice['company_name'] ?? '') . '<br>' . htmlEscape($invoice['contact_person'] ?? '')
        . '</td><td class="right"><strong>Invoice #:</strong> ' . htmlEscape($invoice['invoice_number'])
        . '<br><strong>Date:</strong> ' . htmlEscape($invoice['invoice_date'])
        . '<br><strong>Status:</strong> ' . htmlEscape($invoice['status']);
    if (($invoice['project'] ?? '') !== '') {
        $html .= '<br><strong>Project:</strong> ' . htmlEscape($invoice['project']);
    }
    $html .= '</td></tr></table><table class="items"><thead><tr><th>Description</th><th class="right">Qty</th>'
        . '<th class="right">Price</th><th class="right">Total</th></tr></thead><tbody>';
    foreach ($invoice['items'] as $item) {
        $html .= '<tr><td><strong>' . htmlEscape($item['title']) . '</strong>';
        if (($item['description'] ?? '') !== '') {
            $html .= '<br>' . nl2br(htmlEscape($item['description']));
        }
        $html .= '</td><td class="right">' . htmlEscape(formatDisplayQuantity((string)$item['quantity']))
            . '</td><td class="right">$' . htmlEscape(number_format((float)$item['unit_price'], 2, '.', ','))
            . '</td><td class="right">$' . htmlEscape(number_format((float)$item['total'], 2, '.', ','))
            . '</td></tr>';
    }
    $html .= '</tbody></table><table class="totals"><tr><td>Total</td><td class="right">'
        . $money($amounts['total_cents']) . '</td></tr>';
    if ($advanceRequired) {
        $html .= '<tr><td>Deposit (50%)</td><td class="right">' . $money($amounts['deposit_cents']) . '</td></tr>';
    }
    $html .= '<tr><td>Paid</td><td class="right">' . $money($amounts['paid_cents'])
        . '</td></tr><tr class="final"><td>Remaining Balance</td><td class="right">'
        . $money($amounts['remaining_cents']) . '</td></tr></table>';
    if (($invoice['notes'] ?? '') !== '') {
        $html .= '<div class="block"><strong>Notes</strong><br>' . nl2br(htmlEscape($invoice['notes'])) . '</div>';
    }
    foreach (['bank_info_1', 'bank_info_2'] as $field) {
        if (!empty($company[$field])) {
            $html .= '<div class="block">' . nl2br(htmlEscape($company[$field])) . '</div>';
        }
    }
    $html .= '<p class="thanks">Thank you for your business!</p>';
    if ($advanceRequired) {
        $html .= '<p class="muted">A 50% upfront deposit is required before project commencement.</p>';
    }
    return $html . '</main></body></html>';
}

function renderInvoicePreview(int $userId, int $invoiceId): never
{
    $data = loadInvoiceRenderData($userId, $invoiceId);
    header('Content-Type: text/html; charset=utf-8');
    header('Cache-Control: no-store');
    echo buildInvoiceHtml($data, false);
    exit;
}

function pdfFilename(array $invoice): string
{
    $base = preg_replace('/[^A-Za-z0-9._-]+/', '-', (string)$invoice['invoice_number']);
    $status = preg_replace('/[^A-Za-z0-9]+/', '', (string)$invoice['status']);
    return trim((string)$base, '-') . '-' . $status . '.pdf';
}

function renderInvoicePdf(int $userId, int $invoiceId): never
{
    $autoload = __DIR__ . '/../vendor/autoload.php';
    if (!is_file($autoload)) {
        fail(500, 'PDF library is not installed. Run "composer install" in the api folder.');
    }
    require_once $autoload;

    $data = loadInvoiceRenderData($userId, $invoiceId);
    $options = new Dompdf\Options();
    $options->set('isRemoteEnabled', false);
    $options->set('isPhpEnabled', false);
    $options->set('defaultFont', 'DejaVu Sans');
    $dompdf = new Dompdf\Dompdf($options);
    $dompdf->loadHtml(buildInvoiceHtml($data, true), 'UTF-8');
    $dompdf->setPaper('A4', 'portrait');
    $dompdf->render();
    $pdf = $dompdf->output();

    header('Content-Type: application/pdf');
    header('Content-Disposition: attachment; filename="' . pdfFilename($data['invoice']) . '"');
    header('Content-Length: ' . strlen($pdf));
    header('Cache-Control: no-store');
    echo $pdf;
    exit;
}
