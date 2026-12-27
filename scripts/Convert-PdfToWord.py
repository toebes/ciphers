"""Convert a local PDF into an editable or bitmap-based Word document.

Install once: py -m pip install pdf2docx
Usage: py Convert-PdfToWord.py input.pdf [output.docx]
       py Convert-PdfToWord.py input.pdf --bitmap --dpi 600
"""

import argparse
from io import BytesIO
from pathlib import Path
import re


def preserve_cipher_spacing(pdf: Path, docx: Path) -> None:
    """Restore spaces between PDF cipher units when the converter drops them."""
    import pymupdf
    from docx import Document
    from docx.text.paragraph import Paragraph

    groups = set()
    with pymupdf.open(pdf) as source:
        for page in source:
            for line in page.get_text().splitlines():
                tokens = tuple(line.split())
                if len(tokens) > 1 and all(
                    re.fullmatch(r"[A-Z]{2}|[0-9]{1,3}", token) for token in tokens
                ):
                    groups.add(tokens)

    document = Document(docx)
    for element in document.element.xpath("//w:p"):
        paragraph = Paragraph(element, document)
        runs = paragraph.runs
        if tuple(run.text for run in runs) not in groups:
            continue
        # Each run is a complete cipher unit from an original PDF line.
        for run in runs[:-1]:
            run.text += " "
    document.save(docx)


def convert_bitmap(pdf: Path, docx: Path, dpi: int) -> None:
    """Embed each PDF page as a full-color, lossless PNG image."""
    import pymupdf
    from docx import Document
    from docx.enum.section import WD_SECTION_START
    from docx.enum.text import WD_ALIGN_PARAGRAPH
    from docx.oxml import OxmlElement
    from docx.shared import Pt

    document = Document()
    document.settings.element.append(OxmlElement("w:doNotAutoCompressPictures"))

    with pymupdf.open(pdf) as source:
        previous_size = None
        for index, page in enumerate(source):
            width, height = page.rect.width, page.rect.height
            size = (width, height)
            new_section = size != previous_size
            if new_section:
                section = document.sections[0] if index == 0 else document.add_section(WD_SECTION_START.NEW_PAGE)
                section.page_width = Pt(width)
                section.page_height = Pt(height)
                section.top_margin = section.bottom_margin = Pt(3)
                section.left_margin = section.right_margin = Pt(3)
                section.header_distance = section.footer_distance = Pt(0)
                previous_size = size

            # Leave a small vertical allowance for the inline picture paragraph.
            scale = min((width - 6) / width, (height - 18) / height)
            image = page.get_pixmap(dpi=dpi, alpha=False)
            paragraph = document.add_paragraph()
            paragraph.alignment = WD_ALIGN_PARAGRAPH.CENTER
            paragraph.paragraph_format.space_before = Pt(0)
            paragraph.paragraph_format.space_after = Pt(0)
            paragraph.paragraph_format.line_spacing = 1.0
            paragraph.paragraph_format.page_break_before = index > 0 and not new_section
            paragraph.paragraph_format.widow_control = False
            run = paragraph.add_run()
            run.font.size = Pt(1)
            run.add_picture(BytesIO(image.tobytes("png")), width=Pt(width * scale))

    document.save(docx)


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("pdf", type=Path, help="Input PDF file")
    parser.add_argument("docx", type=Path, nargs="?", help="Output Word file")
    parser.add_argument("--bitmap", action="store_true", help="Preserve page appearance using embedded PNG images")
    parser.add_argument("--dpi", type=int, default=300, help="Bitmap resolution in dots per inch (default: 300)")
    args = parser.parse_args()

    source = args.pdf.resolve()
    if args.dpi < 72:
        parser.error("The bitmap resolution must be at least 72 DPI.")
    default_destination = source.with_name(f"{source.stem} - {args.dpi}dpi.docx") if args.bitmap else source.with_suffix(".docx")
    destination = (args.docx or default_destination).resolve()
    if not source.is_file() or source.suffix.lower() != ".pdf":
        parser.error("The input must be an existing PDF file.")
    if destination.suffix.lower() != ".docx":
        parser.error("The output filename must end in .docx.")
    if destination.exists():
        parser.error(f"The output already exists: {destination}")

    if args.bitmap:
        try:
            convert_bitmap(source, destination, args.dpi)
        except ImportError:
            parser.error("Install the converter first: py -m pip install pdf2docx")
        print(f"Created {destination}")
        return

    try:
        from pdf2docx import Converter
    except ImportError:
        parser.error("Install the converter first: py -m pip install pdf2docx")

    converter = Converter(str(source))
    try:
        converter.convert(str(destination))
    finally:
        converter.close()

    preserve_cipher_spacing(source, destination)

    print(f"Created {destination}")


if __name__ == "__main__":
    main()
