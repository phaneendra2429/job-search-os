from __future__ import annotations

import io
import re
from typing import Any

from docx import Document as DocxDocument
from pypdf import PdfReader

SECTION_PATTERNS: list[tuple[str, str, re.Pattern[str]]] = [
    (
        "summary",
        "Profile Summary",
        re.compile(r"^(summary|professional summary|about|profile|objective)\b", re.IGNORECASE),
    ),
    (
        "experience",
        "Work Experience",
        re.compile(
            r"^(experience|work experience|professional experience|employment history)\b",
            re.IGNORECASE,
        ),
    ),
    (
        "skills",
        "Technical Skills",
        re.compile(r"^(skills|technical skills|core competencies|technologies)\b", re.IGNORECASE),
    ),
    (
        "projects",
        "Projects",
        re.compile(r"^(projects|selected projects|key projects)\b", re.IGNORECASE),
    ),
    (
        "education",
        "Education",
        re.compile(r"^(education|academic background)\b", re.IGNORECASE),
    ),
    (
        "certifications",
        "Certifications & Awards",
        re.compile(r"^(certifications|certificates|awards|honors|publications)\b", re.IGNORECASE),
    ),
]


def extract_text_from_resume(filename: str, content: bytes) -> str:
    lower = filename.lower()
    if lower.endswith(".pdf"):
        reader = PdfReader(io.BytesIO(content))
        parts = [(page.extract_text() or "").strip() for page in reader.pages]
        return "\n\n".join(p for p in parts if p)
    if lower.endswith(".docx"):
        doc = DocxDocument(io.BytesIO(content))
        lines = [p.text.strip() for p in doc.paragraphs if p.text.strip()]
        for table in doc.tables:
            for row in table.rows:
                cells = [c.text.strip() for c in row.cells if c.text.strip()]
                if cells:
                    lines.append(" | ".join(cells))
        return "\n".join(lines)
    raise ValueError("Unsupported file format. Please upload a .pdf or .docx resume.")


def parse_resume_to_profile_entries(filename: str, content: bytes) -> list[dict[str, Any]]:
    """Parse raw PDF/DOCX text into clean, editable plain-text Master Profile entries."""
    raw_text = extract_text_from_resume(filename, content).strip()
    if not raw_text:
        raise ValueError("Could not extract any readable text from the uploaded resume.")

    lines = [line.strip() for line in raw_text.splitlines()]
    sections: list[tuple[str, str, list[str]]] = []
    current_section = "summary"
    current_title = "Header & Summary"
    current_lines: list[str] = []

    for line in lines:
        if not line:
            if current_lines and current_lines[-1] != "":
                current_lines.append("")
            continue

        matched: tuple[str, str] | None = None
        if len(line) <= 60:
            cleaned_heading = re.sub(r"[:\-–—|]+$", "", line).strip()
            for sec_key, sec_title, pattern in SECTION_PATTERNS:
                if pattern.match(cleaned_heading):
                    matched = (sec_key, sec_title)
                    break

        if matched:
            body = "\n".join(current_lines).strip()
            if body:
                sections.append((current_section, current_title, [body]))
            current_section, current_title = matched
            current_lines = []
        else:
            current_lines.append(line)

    trailing = "\n".join(current_lines).strip()
    if trailing:
        sections.append((current_section, current_title, [trailing]))

    if not sections:
        return [
            {
                "section": "summary",
                "title": f"Imported Resume ({filename})",
                "content_json": {"text": raw_text},
                "verified": True,
            }
        ]

    entries: list[dict[str, Any]] = []
    for sec_key, sec_title, chunks in sections:
        text = "\n\n".join(chunks).strip()
        if not text:
            continue
        entries.append(
            {
                "section": sec_key,
                "title": sec_title,
                "content_json": {"text": text},
                "verified": True,
            }
        )
    return entries
