<?php

namespace App\Services\Documents;

use Symfony\Component\HttpFoundation\Response;
use TCPDF;

/** Plain text cells only: names and payment references are never interpreted as HTML. */
final class PdfDocument
{
    private const INK = [21, 45, 67];
    private const TEAL = [0, 106, 100];
    private const MIST = [238, 246, 247];
    private const WHITE = [255, 255, 255];
    private const MARGIN = 13;
    private TCPDF $pdf;
    private float $width;
    private float $bottom;
    private float $y;
    private string $pageLabel;

    public function download(string $filename, string $title, array $meta, array $sections, bool $landscape = false): Response
    {
        // TCPDF 7 loads generated font definitions from this directory, not from the OS.
        if (!defined('K_TCPDF_EXTERNAL_CONFIG')) {
            define('K_TCPDF_EXTERNAL_CONFIG', true);
            define('K_PATH_FONTS', resource_path('fonts/dejavu').'/');
            define('PDF_FONT_NAME_MAIN', 'dejavusans');
        }

        $this->pdf = new TCPDF($landscape ? 'L' : 'P', 'mm', 'A4');
        $this->pdf->setPrintHeader(false);
        $this->pdf->setPrintFooter(false);
        $this->pdf->setAutoPageBreak(false);
        $this->pdf->setMargins(0, 0, 0);
        $this->pdf->setCreator('Saffara');
        $this->pdf->setTitle($title);
        $this->pdf->setCellPaddings(1, 1, 1, 1);
        $this->pageLabel = $meta['النادي'] ?? $meta['رقم الإيصال'] ?? 'صفارة';
        $this->page($title);

        foreach (array_chunk($meta, 2, true) as $pair) {
            $cells = [];
            foreach ($pair as $label => $value) {
                array_push($cells, $label, $value);
            }
            $this->line(array_pad($cells, 4, ''), 9, false, self::INK, self::MIST);
        }

        foreach ($sections as $section) {
            $first = true;
            foreach ($section['rows'] as $row) {
                foreach ($section['decimals'] ?? [] as $index => $precision) {
                    if (isset($row[$index])) {
                        $row[$index] = number_format($row[$index], $precision, '.', ',');
                    }
                }
                $height = $this->height($row, 9, false);
                if ($first || $this->y + $height > $this->bottom) {
                    $this->section($section, $title, $height);
                    $first = false;
                    $striped = false;
                }
                $this->line($row, 9, false, self::INK, $striped ? self::MIST : self::WHITE, $height);
                $striped = !$striped;
            }
            if ($first) {
                $this->section($section, $title, 9);
                $this->line(['لا توجد بيانات'], 9, false, self::INK, self::WHITE);
            }
        }

        return response($this->pdf->Output($filename, 'S'), 200, [
            'Content-Type' => 'application/pdf',
            'Content-Disposition' => 'attachment; filename="'.$filename.'"',
            'Cache-Control' => 'private, no-store',
        ]);
    }

    private function page(string $title): void
    {
        $this->pdf->AddPage();
        $this->width = $this->pdf->getPageWidth() - 2 * self::MARGIN;
        $this->bottom = $this->pdf->getPageHeight() - 16;
        $this->y = $this->bottom + 3;
        $this->line([mb_strimwidth($this->pageLabel, 0, 27, '…'), (string) $this->pdf->getPage(), 'SAFFARA'], 8, false, self::TEAL, self::MIST);
        $this->y = 10;
        $this->line([$title, 'SAFFARA   /   صفارة'], 14, true, self::WHITE, self::INK, 14);
        $this->y += 3;
    }

    private function section(array $section, string $title, float $rowHeight): void
    {
        $height = $this->height($section['headers'], 9, true);
        if ($this->y + 15 + $height + $rowHeight > $this->bottom) {
            $this->page($title);
        }
        $this->y += 4;
        $this->line([$section['title']], 10, true, self::TEAL, self::WHITE, 10);
        $this->line($section['headers'], 9, true, self::WHITE, self::TEAL, $height);
    }

    private function height(array $cells, int $size, bool $bold): float
    {
        $this->pdf->setFont('dejavusans', $bold ? 'B' : '', $size);
        $width = $this->width / count($cells);
        $height = 9;
        foreach ($cells as $value) {
            $height = max($height, $this->pdf->getStringHeight($width - 1, $this->text($value)) + 1);
        }

        return $height;
    }

    private function line(array $cells, int $size, bool $bold, array $color, array $fill, ?float $height = null): void
    {
        $height ??= $this->height($cells, $size, $bold);
        $this->pdf->setFont('dejavusans', $bold ? 'B' : '', $size);
        $this->pdf->setTextColor(...$color);
        $this->pdf->setFillColor(...$fill);
        $width = $this->width / count($cells);
        foreach (array_reverse($cells) as $index => $value) {
            $x = self::MARGIN + $width * $index;
            $this->pdf->MultiCell($width, $height, $this->text($value), 0, 'C', true, 0,
                $x, $this->y, true, 0, false, true, $height, 'M');
        }
        $this->y += $height;
    }

    private function text(mixed $value): string
    {
        // The shaping engine otherwise substitutes U+FDF2, missing from DejaVu Sans.
        return str_replace(['الله', 'ﷲ'], 'اللـه', (string) ($value ?? '—'));
    }
}
