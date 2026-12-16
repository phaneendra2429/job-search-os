from __future__ import annotations

import json
import uuid
from pathlib import Path
from typing import Any

from docx import Document as DocxDocument
from docx.shared import Inches, Pt
from reportlab.lib.pagesizes import LETTER
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import inch
from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer


def validate_resume_truthfulness(
    resume_data: dict[str, Any],
    verified_profile_entries: list[dict[str, Any]],
) -> dict[str, Any]:
    """Verify tailored resume claims (companies, roles, skills) exist in verified Master Profile."""
    corpus = json.dumps(verified_profile_entries, ensure_ascii=False).lower()
    warnings: list[str] = []
    unverified_companies: list[str] = []
    unverified_skills: list[str] = []

    for exp in resume_data.get("experience", []):
        company = str(exp.get("company", "")).strip()
        if company and company.lower() not in corpus:
            unverified_companies.append(company)

    for skill in resume_data.get("skills", []):
        s = str(skill).strip()
        if s and s.lower() not in corpus:
            unverified_skills.append(s)

    if unverified_companies:
        warnings.append(f"Unverified companies not in Master Profile: {', '.join(unverified_companies)}")
    if unverified_skills:
        warnings.append(f"Skills not explicitly in Master Profile: {', '.join(unverified_skills)}")

    passed = len(unverified_companies) == 0
    return {
        "truthfulness_passed": passed,
        "unverified_companies": unverified_companies,
        "unverified_skills": unverified_skills,
        "warnings": warnings,
    }


def _escape_rl(text: str) -> str:
    return (
        str(text)
        .replace("&", "&amp;")
        .replace("<", "&lt;")
        .replace(">", "&gt;")
    )


def render_resume_pdf(resume_data: dict[str, Any], output_path: Path) -> int:
    """Render an ATS-friendly PDF resume and return exact page count."""
    output_path.parent.mkdir(parents=True, exist_ok=True)
    pages_rendered = {"count": 0}

    def _on_page(canvas, _doc):
        pages_rendered["count"] = max(pages_rendered["count"], canvas.getPageNumber())

    doc = SimpleDocTemplate(
        str(output_path),
        pagesize=LETTER,
        leftMargin=0.6 * inch,
        rightMargin=0.6 * inch,
        topMargin=0.55 * inch,
        bottomMargin=0.55 * inch,
    )
    styles = getSampleStyleSheet()
    name_style = ParagraphStyle("Name", parent=styles["Heading1"], fontSize=16, spaceAfter=2)
    contact_style = ParagraphStyle("Contact", parent=styles["Normal"], fontSize=9, spaceAfter=8)
    section_style = ParagraphStyle(
        "Section", parent=styles["Heading2"], fontSize=11, spaceBefore=8, spaceAfter=4
    )
    body_style = ParagraphStyle("Body", parent=styles["Normal"], fontSize=9.5, leading=13, spaceAfter=3)
    bullet_style = ParagraphStyle(
        "Bullet", parent=body_style, leftIndent=14, firstLineIndent=-8, spaceAfter=2
    )

    story: list[Any] = []
    story.append(Paragraph(_escape_rl(resume_data.get("full_name", "Candidate")), name_style))

    contact_parts = [
        resume_data.get("email"),
        resume_data.get("phone"),
        resume_data.get("location"),
        resume_data.get("linkedin_url"),
        resume_data.get("github_url"),
    ]
    contact_line = " | ".join(str(p) for p in contact_parts if p)
    if contact_line:
        story.append(Paragraph(_escape_rl(contact_line), contact_style))

    if resume_data.get("summary"):
        story.append(Paragraph("SUMMARY", section_style))
        story.append(Paragraph(_escape_rl(resume_data["summary"]), body_style))

    if resume_data.get("skills"):
        story.append(Paragraph("SKILLS", section_style))
        skills_text = ", ".join(str(s) for s in resume_data["skills"])
        story.append(Paragraph(_escape_rl(skills_text), body_style))

    if resume_data.get("experience"):
        story.append(Paragraph("EXPERIENCE", section_style))
        for exp in resume_data["experience"]:
            header = f"<b>{_escape_rl(exp.get('role', ''))}</b> — {_escape_rl(exp.get('company', ''))}"
            dates = " - ".join(filter(None, [exp.get("start_date"), exp.get("end_date")]))
            if dates:
                header += f" ({_escape_rl(dates)})"
            story.append(Paragraph(header, body_style))
            for bullet in exp.get("highlights", []):
                story.append(Paragraph(f"• {_escape_rl(bullet)}", bullet_style))
            story.append(Spacer(1, 3))

    if resume_data.get("education"):
        story.append(Paragraph("EDUCATION", section_style))
        for edu in resume_data["education"]:
            line = f"<b>{_escape_rl(edu.get('degree', ''))}</b> — {_escape_rl(edu.get('school', ''))}"
            if edu.get("year"):
                line += f" ({_escape_rl(edu['year'])})"
            story.append(Paragraph(line, body_style))

    doc.build(story, onFirstPage=_on_page, onLaterPages=_on_page)
    return max(pages_rendered["count"], 1)


def render_resume_docx(resume_data: dict[str, Any], output_path: Path) -> None:
    """Render an ATS-friendly DOCX resume."""
    output_path.parent.mkdir(parents=True, exist_ok=True)
    doc = DocxDocument()
    for section in doc.sections:
        section.top_margin = Inches(0.6)
        section.bottom_margin = Inches(0.6)
        section.left_margin = Inches(0.65)
        section.right_margin = Inches(0.65)

    title = doc.add_heading(str(resume_data.get("full_name", "Candidate")), level=0)
    title.runs[0].font.size = Pt(16)

    contact_parts = [
        resume_data.get("email"),
        resume_data.get("phone"),
        resume_data.get("location"),
        resume_data.get("linkedin_url"),
    ]
    contact_line = " | ".join(str(p) for p in contact_parts if p)
    if contact_line:
        p = doc.add_paragraph(contact_line)
        p.runs[0].font.size = Pt(9)

    if resume_data.get("summary"):
        doc.add_heading("Summary", level=1)
        doc.add_paragraph(str(resume_data["summary"]))

    if resume_data.get("skills"):
        doc.add_heading("Skills", level=1)
        doc.add_paragraph(", ".join(str(s) for s in resume_data["skills"]))

    if resume_data.get("experience"):
        doc.add_heading("Experience", level=1)
        for exp in resume_data["experience"]:
            dates = " - ".join(filter(None, [exp.get("start_date"), exp.get("end_date")]))
            p = doc.add_paragraph()
            run = p.add_run(f"{exp.get('role', '')} — {exp.get('company', '')}")
            run.bold = True
            if dates:
                p.add_run(f" ({dates})")
            for bullet in exp.get("highlights", []):
                doc.add_paragraph(str(bullet), style="List Bullet")

    if resume_data.get("education"):
        doc.add_heading("Education", level=1)
        for edu in resume_data["education"]:
            doc.add_paragraph(
                f"{edu.get('degree', '')} — {edu.get('school', '')} ({edu.get('year', '')})"
            )

    doc.save(str(output_path))


def render_cover_letter_pdf(letter_data: dict[str, Any], output_path: Path) -> int:
    """Render a clean PDF cover letter and return page count."""
    output_path.parent.mkdir(parents=True, exist_ok=True)
    pages_rendered = {"count": 0}

    def _on_page(canvas, _doc):
        pages_rendered["count"] = max(pages_rendered["count"], canvas.getPageNumber())

    doc = SimpleDocTemplate(
        str(output_path),
        pagesize=LETTER,
        leftMargin=0.8 * inch,
        rightMargin=0.8 * inch,
        topMargin=0.8 * inch,
        bottomMargin=0.8 * inch,
    )
    styles = getSampleStyleSheet()
    body = ParagraphStyle("CLBody", parent=styles["Normal"], fontSize=10.5, leading=15, spaceAfter=10)

    story: list[Any] = [
        Paragraph(f"<b>{_escape_rl(letter_data.get('full_name', 'Candidate'))}</b>", styles["Heading2"]),
        Spacer(1, 8),
        Paragraph(_escape_rl(letter_data.get("greeting", "Dear Hiring Team,")), body),
    ]
    for para in letter_data.get("paragraphs", []):
        story.append(Paragraph(_escape_rl(para), body))
    story.append(Paragraph(_escape_rl(letter_data.get("signoff", "Sincerely,")), body))
    story.append(Paragraph(_escape_rl(letter_data.get("full_name", "Candidate")), body))

    doc.build(story, onFirstPage=_on_page, onLaterPages=_on_page)
    return max(pages_rendered["count"], 1)


def build_storage_paths(storage_dir: Path, application_id: uuid.UUID, prefix: str) -> tuple[Path, Path]:
    folder = storage_dir / str(application_id)
    folder.mkdir(parents=True, exist_ok=True)
    return folder / f"{prefix}.pdf", folder / f"{prefix}.docx"
