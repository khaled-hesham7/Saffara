<?php

namespace App\Services\Documents;

use OpenSpout\Common\Entity\Cell;
use OpenSpout\Common\Entity\Cell\StringCell;
use OpenSpout\Common\Entity\Row;
use OpenSpout\Common\Entity\Style\CellAlignment;
use OpenSpout\Common\Entity\Style\CellVerticalAlignment;
use OpenSpout\Common\Entity\Style\Style;
use OpenSpout\Writer\AutoFilter;
use OpenSpout\Writer\XLSX\Entity\SheetView;
use OpenSpout\Writer\XLSX\Writer;
use Symfony\Component\HttpFoundation\Response;

final class ExcelDocument
{
    public function download(string $filename, string $title, array $meta, array $sections): Response
    {
        $path = tempnam(sys_get_temp_dir(), 'saffara-');
        $writer = new Writer();
        $writer->setCreator('Saffara');
        try {
            $writer->openToFile($path);
            try {
                foreach ($sections as $index => $section) {
                    $this->sheet($writer, $index, $title, $meta, $section);
                }
            } finally {
                $writer->close();
            }

            return response(file_get_contents($path), 200, [
                'Content-Type' => 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
                'Content-Disposition' => 'attachment; filename="'.$filename.'"',
                'Cache-Control' => 'private, no-store',
            ]);
        } finally {
            unlink($path);
        }
    }

    private function sheet(Writer $writer, int $index, string $title, array $meta, array $section): void
    {
        $sheet = $index === 0 ? $writer->getCurrentSheet() : $writer->addNewSheetAndMakeItCurrent();
        $sheet->setName($section['title']);
        $sheet->setSheetView((new SheetView())->setRightToLeft(true)->setShowGridLines(false)->setFreezeRow(4));
        $columns = count($section['headers']);
        $widths = [];
        foreach ($section['headers'] as $i => $label) {
            $widths[$i] = max(21, mb_strlen($label) + 8, $i === 0 ? 32 : 0,
                in_array($label, ['رقم العملية', 'رقم الحجز'], true) ? 43 : 0, ceil(84 / $columns));
            $sheet->setColumnWidth($widths[$i], $i + 1);
        }
        if ($columns > 1) {
            foreach ([1, 2] as $row) {
                $writer->getOptions()->mergeCells(0, $row, $columns - 1, $row, $index);
            }
        }
        $info = [];
        foreach ($meta as $label => $value) {
            $info[] = $label.': '.$value;
        }
        $this->row($writer, [$title.'   |   '.$section['title']], $this->style('152D43', 'FFFFFF')->setFontBold()->setFontSize(14), $widths, [], 32);
        $this->row($writer, [implode('    •    ', $info)], $this->style('EEF6F7'), [array_sum($widths)], [], 36);
        $this->row($writer, $section['headers'], $this->style('006A64', 'FFFFFF')->setFontBold(), $widths, [], 26);

        $styles = [$this->style('FFFFFF'), $this->style('F2F7FA')];
        $count = 0;
        foreach ($section['rows'] as $row) {
            $this->row($writer, $row, $styles[$count % 2], $widths, $section['decimals'] ?? []);
            $count++;
        }
        if (!$count) {
            $this->row($writer, ['لا توجد بيانات'], $styles[0], $widths);
        } elseif ($count > 1) {
            $sheet->setAutoFilter(new AutoFilter(0, 3, $columns - 1, 3 + $count));
        }
    }

    private function style(string $background, string $foreground = '152D43'): Style
    {
        return (new Style())->setFontName('Arial')->setFontSize(11)
            ->setFontColor($foreground)->setBackgroundColor($background)
            ->setCellAlignment(CellAlignment::CENTER)->setCellVerticalAlignment(CellVerticalAlignment::CENTER)
            ->setShouldWrapText();
    }

    private function row(Writer $writer, array $values, Style $style, array $widths, array $decimals = [], int $height = 22): void
    {
        $cells = [];
        foreach ($values as $i => $value) {
            if (is_string($value) || $value === null) {
                // OpenSpout's automatic type detection treats leading "=" as a formula.
                $cells[] = new StringCell($value ?? '—', $style);
                $height = max($height, 17 * ceil(mb_strlen((string) $value) / ($widths[$i] - 3)));
            } else {
                $numeric = $style;
                if (isset($decimals[$i])) {
                    $numeric = (clone $style)->setFormat('#,##0'.($decimals[$i] ? '.'.str_repeat('0', $decimals[$i]) : ''));
                }
                $cells[] = Cell::fromValue($value, $numeric);
            }
        }
        $writer->addRow((new Row($cells))->setHeight(min(409, $height)));
    }
}
