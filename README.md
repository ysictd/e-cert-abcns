# e-cert-abcns

Bulk certificate generator for Education Fair / ABCNS participation certificates.

## Features

- Upload Excel/CSV student names
- Upload your own PDF certificate template
- Position student names (X/Y), font, size, color, alignment
- Wrap long names within a max text width
- Live preview while adjusting settings
- Generate all certificates and download as a ZIP

## How to use

1. Open `index.html` (or `html/index.html`) in Chrome or Edge.
2. **Students** — choose your Excel/CSV and map the name column.
3. **Certificate Template** — upload your PDF, set name placement, preview, save.
4. **Generate & Download** — generate all PDFs and download the ZIP.

All processing runs in your browser. No files are uploaded to a server.

## Fonts

TTF fonts live in `assets/fonts/`:

- `arial.ttf`
- `century-gothic.ttf`
- `vivaldi.ttf`
- `times-new-roman.ttf`
- `cambria.ttf`

If a font is missing on another machine, copy it from `C:\Windows\Fonts\` into that folder using the filenames above.

## Sample data

Use `students-template.csv` (or `html/students-template.csv`) as a starting list format.
