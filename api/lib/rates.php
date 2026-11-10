<?php
declare(strict_types=1);

require_once __DIR__ . '/http.php';

function fetchCmeRates(): never
{
    $endpoint = 'https://www.cme.sr/Home/GetTodaysExchangeRates/?BusinessDate=2016-07-25';
    $context = stream_context_create([
        'http' => [
            'method' => 'POST',
            'timeout' => 10,
            'ignore_errors' => true,
            'content' => '',
            'header' => "User-Agent: invoice-app/1.0\r\nX-Requested-With: XMLHttpRequest\r\nContent-Length: 0\r\n",
        ],
    ]);
    $response = @file_get_contents($endpoint, false, $context);
    if ($response !== false) {
        $decoded = json_decode($response, true);
        $data = is_array($decoded) && array_is_list($decoded) ? ($decoded[0] ?? null) : $decoded;
        if (is_array($data)
            && isset($data['SaleUsdExchangeRate'], $data['SaleEuroExchangeRate'])
            && is_numeric($data['SaleUsdExchangeRate'])
            && is_numeric($data['SaleEuroExchangeRate'])) {
            jsonResponse([
                'usd' => number_format((float)$data['SaleUsdExchangeRate'], 2, '.', ''),
                'eur' => number_format((float)$data['SaleEuroExchangeRate'], 2, '.', ''),
                'source' => 'CME',
                'type' => 'We Sell',
                'businessDate' => $data['BusinessDate'] ?? null,
                'updatedTime' => $data['UpdatedTime'] ?? null,
            ]);
        }
    }

    $html = @file_get_contents('https://www.cme.sr/', false, stream_context_create([
        'http' => ['timeout' => 10, 'ignore_errors' => true, 'header' => "User-Agent: invoice-app/1.0\r\n"],
    ]));
    if ($html !== false && class_exists(DOMDocument::class)) {
        $document = new DOMDocument();
        $previous = libxml_use_internal_errors(true);
        $loaded = $document->loadHTML($html);
        libxml_clear_errors();
        libxml_use_internal_errors($previous);
        if ($loaded) {
            $xpath = new DOMXPath($document);
            $usd = trim($xpath->evaluate('string(//*[@id="SaleUSDRate"][1])'));
            $eur = trim($xpath->evaluate('string(//*[@id="SaleEURORate"][1])'));
            if ($usd !== '' && $eur !== '') {
                jsonResponse(['usd' => $usd, 'eur' => $eur, 'source' => 'CME', 'type' => 'We Sell']);
            }
        }
    }
    fail(502, 'Failed to fetch CME rates');
}
