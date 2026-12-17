"use client";

import React, { useEffect, useState } from "react";
import {
  AlertTriangle,
  BookOpen,
  Edit3,
  FileUp,
  Plus,
  Search,
  Trash2,
} from "lucide-react";
import { api, ProfileEntry, QAEntry } from "@/lib/api";
import { useApp } from "@/components/providers/AppProviders";
import { Badge, Button, Card, EmptyState, Skeleton } from "@/components/ui/primitives";
import { Drawer } from "@/components/ui/Drawer";

function formatProfileContentToText(content: Record<string, unknown>): string {
  if (typeof content?.text === "string") {
    return content.text;
  }
  const lines: string[] = [];
  for (const [key, val] of Object.entries(content || {})) {
    const label = key
      .replace(/_/g, " ")
      .replace(/\b\w/g, (c) => c.toUpperCase());
    if (Array.isArray(val)) {
      if (val.every((v) => typeof v === "string")) {
        if (val.length > 0 && val.some((v) => v.length > 40)) {
          lines.push(`${label}:`);
          val.forEach((v) => lines.push(`• ${v}`));
        } else {
          lines.push(`${label}: ${val.join(", ")}`);
        }
      } else {
        lines.push(`${label}: ${JSON.stringify(val)}`);
      }
    } else if (val !== null && val !== undefined && String(val).trim() !== "") {
      lines.push(`${label}: ${String(val)}`);
    }
  }
  return lines.join("\n");
}

export default function KnowledgeBasePage() {
  const { toast } = useApp();
  const [profile, setProfile] = useState<ProfileEntry[]>([]);
  const [qaList, setQaList] = useState<QAEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [qaSearch, setQaSearch] = useState("");

  // Resume upload drawer state
  const [uploadDrawerOpen, setUploadDrawerOpen] = useState(false);
  const [resumeFile, setResumeFile] = useState<File | null>(null);
  const [replaceExisting, setReplaceExisting] = useState(false);
  const [uploading, setUploading] = useState(false);

  // Clean plain-text Profile drawer state
  const [profileDrawerOpen, setProfileDrawerOpen] = useState(false);
  const [section, setSection] = useState("experience");
  const [title, setTitle] = useState("");
  const [plainText, setPlainText] = useState("");
  const [editingProfileId, setEditingProfileId] = useState<string | null>(null);
  const [profileError, setProfileError] = useState<string | null>(null);

  // Add / Edit Q&A drawer state
  const [qaDrawerOpen, setQaDrawerOpen] = useState(false);
  const [editingQaId, setEditingQaId] = useState<string | null>(null);
  const [qaQuestion, setQaQuestion] = useState("");
  const [qaAnswer, setQaAnswer] = useState("");

  const load = async () => {
    try {
      const [p, q] = await Promise.all([api.listProfile(), api.listQA()]);
      setProfile(p);
      setQaList(q);
    } catch {
      // backend offline
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const handleUploadResume = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resumeFile) return;
    setUploading(true);
    try {
      const created = await api.importResumeProfile(resumeFile, replaceExisting);
      toast(`Extracted ${created.length} profile section(s)`, {
        description: `Imported from ${resumeFile.name} into your Master Profile.`,
      });
      setResumeFile(null);
      setUploadDrawerOpen(false);
      await load();
    } catch (err) {
      toast("Resume import failed", {
        type: "error",
        description: err instanceof Error ? err.message : "Could not parse resume.",
      });
    } finally {
      setUploading(false);
    }
  };

  const openNewProfile = () => {
    setEditingProfileId(null);
    setSection("experience");
    setTitle("");
    setPlainText("");
    setProfileError(null);
    setProfileDrawerOpen(true);
  };

  const openEditProfile = (entry: ProfileEntry) => {
    setEditingProfileId(entry.id);
    setSection(entry.section);
    setTitle(entry.title);
    setPlainText(formatProfileContentToText(entry.content_json));
    setProfileError(null);
    setProfileDrawerOpen(true);
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setProfileError(null);
    if (!title.trim()) {
      setProfileError("Title is required.");
      return;
    }
    if (!plainText.trim()) {
      setProfileError("Details text is required.");
      return;
    }

    const content_json = { text: plainText.trim() };
    if (editingProfileId) {
      await api.updateProfileEntry(editingProfileId, {
        section,
        title: title.trim(),
        content_json,
        verified: true,
      });
      toast("Profile entry updated");
    } else {
      await api.createProfileEntry({
        section,
        title: title.trim(),
        content_json,
        verified: true,
      });
      toast("Verified profile entry added");
    }
    setProfileDrawerOpen(false);
    await load();
  };

  const handleDeleteProfile = async (id: string) => {
    await api.deleteProfileEntry(id);
    toast("Profile entry deleted", { type: "info" });
    await load();
  };

  const openNewQA = () => {
    setEditingQaId(null);
    setQaQuestion("");
    setQaAnswer("");
    setQaDrawerOpen(true);
  };

  const openEditQA = (entry: QAEntry) => {
    setEditingQaId(entry.id);
    setQaQuestion(entry.question_raw);
    setQaAnswer(entry.answer_text || "");
    setQaDrawerOpen(true);
  };

  const handleSaveQA = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!qaQuestion.trim() || !qaAnswer.trim()) return;
    if (editingQaId) {
      await api.updateQA(editingQaId, qaQuestion.trim(), qaAnswer.trim());
      toast("Q&A entry updated");
    } else {
      await api.createQA(qaQuestion.trim(), qaAnswer.trim());
      toast("Verified Q&A added");
    }
    setQaDrawerOpen(false);
    await load();
  };

  const handleDeleteQA = async (id: string) => {
    await api.deleteQA(id);
    toast("Q&A entry deleted", { type: "info" });
    await load();
  };

  const handleApproveQA = async (id: string) => {
    const answer = drafts[id]?.trim();
    if (!answer) return;
    await api.approveQA(id, answer);
    toast("Answer verified", {
      description: "Saved to Knowledge Base; paused applications will auto-resume.",
    });
    await load();
  };

  const pendingQA = qaList.filter((q) => q.status === "pending_review");
  const verifiedQA = qaList
    .filter((q) => q.status === "verified")
    .filter(
      (q) =>
        !qaSearch.trim() ||
        q.question_raw.toLowerCase().includes(qaSearch.toLowerCase()) ||
        (q.answer_text || "").toLowerCase().includes(qaSearch.toLowerCase())
    );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-semibold tracking-tight text-foreground">
            Knowledge Base
          </h2>
          <p className="mt-0.5 text-sm text-muted-foreground">
            Import your resume into your verified Master Profile and maintain your reusable Q&amp;A bank.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" size="sm" onClick={() => setUploadDrawerOpen(true)}>
            <FileUp className="h-4 w-4" />
            Import Resume (PDF/DOCX)
          </Button>
          <Button variant="secondary" size="sm" onClick={openNewQA}>
            <Plus className="h-4 w-4" />
            Add Q&amp;A
          </Button>
          <Button size="sm" onClick={openNewProfile}>
            <Plus className="h-4 w-4" />
            Add Profile Entry
          </Button>
        </div>
      </div>

      {/* Priority Unknown Questions Banner */}
      {pendingQA.length > 0 && (
        <Card className="space-y-4 border-amber-500/40 bg-amber-500/5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <AlertTriangle className="h-5 w-5 text-amber-500" />
              <div>
                <h3 className="text-sm font-semibold text-foreground">
                  Unknown Application Questions Awaiting Your Answer
                </h3>
                <p className="text-xs text-muted-foreground">
                  OpenBot paused rather than guessing. Answering automatically resumes paused applications.
                </p>
              </div>
            </div>
            <Badge variant="warning">{pendingQA.length} pending</Badge>
          </div>
          <div className="space-y-2.5">
            {pendingQA.map((q) => (
              <div
                key={q.id}
                className="space-y-2 rounded-xl border border-border bg-card p-3.5"
              >
                <div className="flex items-start justify-between gap-2">
                  <p className="text-sm font-medium text-foreground">{q.question_raw}</p>
                  <button
                    onClick={() => handleDeleteQA(q.id)}
                    aria-label="Delete question"
                    className="cursor-pointer rounded-md p-1 text-muted-foreground hover:bg-rose-500/15 hover:text-rose-500"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
                <div className="flex gap-2">
                  <input
                    value={drafts[q.id] || ""}
                    onChange={(e) => setDrafts({ ...drafts, [q.id]: e.target.value })}
                    placeholder="Type your verified answer..."
                    className="flex-1 rounded-lg border border-border bg-background px-3 py-1.5 text-sm text-foreground focus:border-primary focus:outline-none"
                  />
                  <Button size="sm" onClick={() => handleApproveQA(q.id)}>
                    Approve &amp; Resume
                  </Button>
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}

      {loading ? (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <Skeleton className="h-64" />
          <Skeleton className="h-64" />
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          {/* Master Profile Cards (Clean Readable Text) */}
          <Card className="space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-foreground">
                Verified Master Profile ({profile.length})
              </h3>
              <Badge variant="success">Truthfulness Source</Badge>
            </div>
            {profile.length === 0 ? (
              <EmptyState
                icon={<BookOpen className="h-5 w-5" />}
                title="No profile entries yet"
                description="Import your existing PDF or DOCX resume to auto-populate your Master Profile, or add entries manually."
                action={
                  <Button size="sm" onClick={() => setUploadDrawerOpen(true)}>
                    <FileUp className="h-4 w-4" />
                    Import Resume
                  </Button>
                }
              />
            ) : (
              <div className="space-y-3">
                {profile.map((entry) => (
                  <div
                    key={entry.id}
                    className="rounded-xl border border-border bg-muted/25 p-3.5 transition-colors hover:border-primary/40"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-semibold text-foreground">
                          {entry.title}
                        </span>
                        <Badge variant="info">{entry.section}</Badge>
                      </div>
                      <div className="flex items-center gap-1">
                        <button
                          onClick={() => openEditProfile(entry)}
                          aria-label="Edit profile entry"
                          className="cursor-pointer rounded-md p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                        </button>
                        <button
                          onClick={() => handleDeleteProfile(entry.id)}
                          aria-label="Delete profile entry"
                          className="cursor-pointer rounded-md p-1.5 text-muted-foreground hover:bg-rose-500/15 hover:text-rose-500"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                    <div className="mt-2 max-h-48 overflow-y-auto whitespace-pre-wrap rounded-lg bg-background/70 p-3 text-xs leading-relaxed text-muted-foreground">
                      {formatProfileContentToText(entry.content_json)}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Card>

          {/* Searchable Verified Q&A Bank with Edit & Delete */}
          <Card className="space-y-4">
            <div className="flex items-center justify-between gap-3">
              <h3 className="text-sm font-semibold text-foreground">
                Verified Q&amp;A Bank ({verifiedQA.length})
              </h3>
            </div>
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
              <input
                value={qaSearch}
                onChange={(e) => setQaSearch(e.target.value)}
                placeholder="Search saved questions or answers..."
                className="w-full rounded-lg border border-border bg-background py-2 pl-9 pr-3 text-sm text-foreground focus:border-primary focus:outline-none"
              />
            </div>
            {verifiedQA.length === 0 ? (
              <p className="py-6 text-center text-xs text-muted-foreground">
                No matching verified Q&amp;A entries.
              </p>
            ) : (
              <div className="space-y-2.5">
                {verifiedQA.map((q) => (
                  <div
                    key={q.id}
                    className="rounded-xl border border-border bg-muted/25 p-3.5 transition-colors hover:border-primary/40"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <p className="text-sm font-medium text-foreground">{q.question_raw}</p>
                      <div className="flex shrink-0 items-center gap-1">
                        <button
                          onClick={() => openEditQA(q)}
                          aria-label="Edit Q&A"
                          className="cursor-pointer rounded-md p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                        </button>
                        <button
                          onClick={() => handleDeleteQA(q.id)}
                          aria-label="Delete Q&A"
                          className="cursor-pointer rounded-md p-1.5 text-muted-foreground hover:bg-rose-500/15 hover:text-rose-500"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                    <p className="mt-1.5 whitespace-pre-wrap text-xs font-medium text-emerald-600 dark:text-emerald-400">
                      {q.answer_text}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>
      )}

      {/* Import Resume (PDF/DOCX) Drawer */}
      <Drawer
        open={uploadDrawerOpen}
        onClose={() => setUploadDrawerOpen(false)}
        title="Import Resume into Master Profile"
        subtitle="Instantly extracts Summary, Experience, Skills, Projects, and Education from PDF or DOCX."
      >
        <form onSubmit={handleUploadResume} className="space-y-4">
          <label className="block space-y-2 text-xs font-medium text-muted-foreground">
            <span>Select Resume File (.pdf or .docx)</span>
            <input
              type="file"
              accept=".pdf,.docx"
              onChange={(e) => setResumeFile(e.target.files?.[0] || null)}
              className="w-full cursor-pointer rounded-xl border border-dashed border-border bg-background p-4 text-sm text-foreground file:mr-3 file:rounded-lg file:border-0 file:bg-primary file:px-3 file:py-1.5 file:text-xs file:font-medium file:text-primary-foreground"
            />
          </label>
          <label className="flex cursor-pointer items-center gap-2 text-xs text-foreground">
            <input
              type="checkbox"
              checked={replaceExisting}
              onChange={(e) => setReplaceExisting(e.target.checked)}
              className="h-4 w-4 accent-primary"
            />
            Replace existing Master Profile entries (uncheck to append)
          </label>
          <Button type="submit" disabled={!resumeFile || uploading} className="w-full">
            <FileUp className="h-4 w-4" />
            {uploading ? "Extracting Resume..." : "Extract & Save to Profile"}
          </Button>
        </form>
      </Drawer>

      {/* Clean Plain-Text Profile Entry Drawer */}
      <Drawer
        open={profileDrawerOpen}
        onClose={() => setProfileDrawerOpen(false)}
        title={editingProfileId ? "Edit Profile Entry" : "Add Verified Profile Entry"}
        subtitle="Write in clean plain text or bullet points — no JSON required."
      >
        <form onSubmit={handleSaveProfile} className="space-y-4">
          <label className="block space-y-1.5 text-xs font-medium text-muted-foreground">
            <span>Section</span>
            <select
              value={section}
              onChange={(e) => setSection(e.target.value)}
              className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground"
            >
              <option value="summary">summary</option>
              <option value="experience">experience</option>
              <option value="skills">skills</option>
              <option value="projects">projects</option>
              <option value="education">education</option>
              <option value="certifications">certifications</option>
            </select>
          </label>
          <label className="block space-y-1.5 text-xs font-medium text-muted-foreground">
            <span>Title</span>
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g., Senior Backend Engineer — Acme Corp (2023–Present)"
              className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground"
            />
          </label>
          <label className="block space-y-1.5 text-xs font-medium text-muted-foreground">
            <span>Details (plain text or bullets)</span>
            <textarea
              rows={10}
              value={plainText}
              onChange={(e) => setPlainText(e.target.value)}
              placeholder={"• Built FastAPI microservices serving 50M+ requests/mo\n• Reduced PostgreSQL p95 latency by 62%"}
              className="w-full rounded-lg border border-border bg-background p-3 text-sm leading-relaxed text-foreground focus:border-primary focus:outline-none"
            />
          </label>
          {profileError && <p className="text-xs text-rose-500">{profileError}</p>}
          <Button type="submit" className="w-full">
            {editingProfileId ? "Update Entry" : "Save Profile Entry"}
          </Button>
        </form>
      </Drawer>

      {/* Add / Edit Verified Q&A Drawer */}
      <Drawer
        open={qaDrawerOpen}
        onClose={() => setQaDrawerOpen(false)}
        title={editingQaId ? "Edit Verified Q&A" : "Add Verified Q&A"}
        subtitle="OpenBot uses these exact answers on career portal application forms."
      >
        <form onSubmit={handleSaveQA} className="space-y-4">
          <label className="block space-y-1.5 text-xs font-medium text-muted-foreground">
            <span>Application Question</span>
            <input
              value={qaQuestion}
              onChange={(e) => setQaQuestion(e.target.value)}
              placeholder="e.g., What is your expected base salary?"
              className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground"
            />
          </label>
          <label className="block space-y-1.5 text-xs font-medium text-muted-foreground">
            <span>Verified Answer</span>
            <textarea
              rows={5}
              value={qaAnswer}
              onChange={(e) => setQaAnswer(e.target.value)}
              placeholder="Enter exact answer OpenBot should use..."
              className="w-full rounded-lg border border-border bg-background p-3 text-sm text-foreground"
            />
          </label>
          <Button type="submit" className="w-full">
            {editingQaId ? "Update Q&A" : "Save to Q&A Bank"}
          </Button>
        </form>
      </Drawer>
    </div>
  );
}
