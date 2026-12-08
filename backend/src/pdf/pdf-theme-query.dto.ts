import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsIn, IsOptional } from 'class-validator';
import { PDF_THEMES, PdfTheme, toPdfTheme } from './pdf-design';

/**
 * `?theme=dark|light` on every PDF download: the site's theme as the user sees it, so a dark site gives a dark PDF
 * (Ahmed, 2026-12-09). A missing or unknown value is light; it never fails the download.
 */
export class PdfThemeQueryDto {
  @ApiPropertyOptional({
    enum: PDF_THEMES,
    default: 'light',
    description:
      'The colour theme of the PDF, matching the site theme the user sees. "light" is also the printable version. Anything else is treated as light.',
  })
  @IsOptional()
  @Transform(({ value }: { value: unknown }) => toPdfTheme(value))
  @IsIn(PDF_THEMES)
  theme?: PdfTheme;
}
