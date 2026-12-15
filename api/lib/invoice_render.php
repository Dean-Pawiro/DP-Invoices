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
function buildInvoiceHtml(array $data, bool $forPdf, string $nonce = ''): string
{
    $invoice = $data['invoice'];
    $company = $data['company'];
    $amounts = $data['amounts'];
    $canceled = $invoice['status'] === 'Canceled';
    $advanceRequired = !$canceled && (bool)$invoice['advance_required'];
    $status = strtoupper((string)$invoice['status']);
    $money = static fn(int $cents): string => '$' . number_format($cents / 100, 2, '.', ',');

    $css = 'body{margin:0;font-family:DejaVu Sans,Arial,sans-serif;font-size:12px;color:#263247}'
        . 'h1{color:#1a2a52;font-size:30px;margin:0}table{width:100%;border-collapse:collapse}'
        . '.due{text-align:right;color:#e8431a;font-weight:bold;font-size:16px;vertical-align:top}'
        . '.company{margin-top:8px}.gray{color:#8a93a3}.navy{color:#1a2a52}'
        . '.items{margin-top:18px}.items th{background:#1a2a52;color:#fff;text-align:left;padding:10px 18px}'
        . '.items td{padding:9px 18px;border-bottom:1px solid #d9dce2;vertical-align:top}.items tr{page-break-inside:avoid}'
        . '.items .sub{color:#8a93a3;font-size:11px;line-height:1.5}'
        . '.right{text-align:right}.totals{width:48%;margin:12px 0 0 52%}'
        . '.totals td{padding:6px 0;border-bottom:1px solid #d9dce2;font-size:13px}'
        . '.totals .final td{font-weight:bold;color:#1a2a52;border-bottom:0}.totals .strong td{font-weight:bold}'
        . '.rule{border-top:1px solid #d9dce2;margin-top:14px}.bank{margin-top:12px}.bank td{width:50%;vertical-align:top}'
        . '.bank .title{font-weight:bold;color:#1a2a52}'
        . '.block{margin-top:14px}.thanks{text-align:center;margin:16px 0 0;font-weight:bold;color:#9aa3b0}'
        . '.note{margin-top:10px;padding:9px 18px;background:#fff7e3;border-left:4px solid #f5a623;'
        . 'font-weight:bold;color:#4a5160}'
        . '.watermark{position:fixed;top:0;left:0;width:100%;height:100%}main{position:relative;z-index:2}@page{margin:10mm 12mm}';
    if (!$forPdf) {
        $css .= 'body{padding:32px;background:#f0f2f5}main{max-width:820px;margin:auto;padding:40px;background:#fff;'
            . 'border-radius:12px;font-size:14px}.watermark{display:none}'
            . 'button{padding:10px 18px;margin-bottom:20px}@media print{body{padding:0;background:#fff}'
            . 'main{padding:0}button{display:none}}';
    }

    $html = '<!doctype html><html lang="en"><head><meta charset="utf-8">'
        . '<meta name="viewport" content="width=device-width, initial-scale=1"><title>'
        . htmlEscape($invoice['invoice_number']) . ' - ' . htmlEscape($invoice['status'])
        . '</title><style>' . $css . '</style></head><body>';
    $html .= '<main>';
    if (!$forPdf) {
        $html .= '<button id="print" type="button">Print</button>';
    }
    $html .= '<table><tr><td><h1>Invoice</h1></td><td class="due">'
        . ($canceled ? 'Canceled' : 'Invoice Due<br>' . $money($amounts['total_cents'])) . '</td></tr></table>';
    $html .= '<div class="company"><strong class="navy">' . htmlEscape($company['name'] ?? '') . '</strong><br>'
        . '<span class="gray">' . nl2br(htmlEscape($company['address'] ?? '')) . '</span></div>';
    $html .= '<table class="block" style="margin-top:26px"><tr><td style="width:50%"><strong class="navy">Bill To:</strong><br>'
        . htmlEscape($invoice['company_name'] ?? '') . '<br>' . htmlEscape($invoice['contact_person'] ?? '')
        . '</td><td><strong class="navy">Invoice #:</strong> ' . htmlEscape($invoice['invoice_number'])
        . '<br><strong class="navy">Date:</strong> ' . htmlEscape($invoice['invoice_date'])
        . '</td></tr></table><table class="items"><thead><tr><th>Description</th><th class="right">Qty</th>'
        . '<th class="right">Price</th><th class="right">Total</th></tr></thead><tbody>';
    foreach ($invoice['items'] as $item) {
        $html .= '<tr><td>' . htmlEscape($item['title']);
        if (($item['description'] ?? '') !== '') {
            $html .= '<div class="sub">' . nl2br(htmlEscape($item['description'])) . '</div>';
        }
        $html .= '</td><td class="right">' . htmlEscape(formatDisplayQuantity((string)$item['quantity']))
            . '</td><td class="right">$' . htmlEscape(number_format((float)$item['unit_price'], 2, '.', ','))
            . '</td><td class="right">$' . htmlEscape(number_format((float)$item['total'], 2, '.', ','))
            . '</td></tr>';
    }
    $html .= '</tbody></table><table class="totals"><tr class="strong"><td>Total</td><td class="right">'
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
    $banks = array_values(array_filter(
        [$company['bank_info_1'] ?? '', $company['bank_info_2'] ?? ''],
        static fn($value) => trim((string)$value) !== ''
    ));
    if ($banks) {
        $html .= '<div class="rule"></div><table class="bank"><tr>';
        foreach ($banks as $bank) {
            $lines = preg_split('/\R/', trim((string)$bank));
            $first = array_shift($lines);
            $html .= '<td><span class="title">' . htmlEscape((string)$first) . '</span>'
                . ($lines ? '<br>' . nl2br(htmlEscape(implode("\n", $lines))) : '') . '</td>';
        }
        $html .= '</tr></table>';
    }
    $html .= '<p class="thanks">Thank you for your business!</p>';
    if ($advanceRequired) {
        $html .= '<div class="note">A 50% upfront deposit is required before project commencement.</div>';
    }
    $html .= '</main>';
    if (!$forPdf) {
        $html .= '<script nonce="' . htmlEscape($nonce)
            . '">document.getElementById("print").addEventListener("click",()=>window.print())</script>';
    }
    if ($forPdf) {
        $svg = '<svg xmlns="http://www.w3.org/2000/svg" width="700" height="1000" viewBox="0 0 700 1000">'
            . '<text x="350" y="560" font-family="DejaVu Sans" font-weight="bold" font-size="170" fill="#ebedf1" '
            . 'text-anchor="middle" transform="rotate(-55 350 500)">' . htmlEscape($status) . '</text></svg>';
        $html = str_replace(
            '<main>',
            '<img class="watermark" src="data:image/svg+xml;base64,' . base64_encode($svg) . '"><main>',
            $html
        );
    }
    return $html . '</body></html>';
}

function renderInvoicePreview(int $userId, int $invoiceId): never
{
    $data = loadInvoiceRenderData($userId, $invoiceId);
    header('Content-Type: text/html; charset=utf-8');
    header('Cache-Control: no-store');
    $nonce = bin2hex(random_bytes(16));
    // The React dev server runs on another port and shows this page in an iframe.
    $local = preg_match('/^(localhost|127\.0\.0\.1)(:\d+)?$/', $_SERVER['HTTP_HOST'] ?? '');
    header("Content-Security-Policy: default-src 'none'; style-src 'unsafe-inline'; script-src 'nonce-$nonce'; "
        . "base-uri 'none'; form-action 'none'; frame-ancestors 'self'" . ($local ? ' http://localhost:3000' : ''));
    echo buildInvoiceHtml($data, false, $nonce);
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
