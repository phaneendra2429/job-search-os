"use client";

import React, { useEffect, useState } from "react";
import {
  AlertTriangle,
  BookOpen,
  Edit3,
  Plus,
  Search,
  Trash2,
} from "lucide-react";
import { api, ProfileEntry, QAEntry } from "@/lib/api";
import { useApp } from "@/components/providers/AppProviders";
import { Badge, Button, Card, EmptyState, Skeleton } from "@/components/ui/primitives";
import { Drawer } from "@/components/ui/Drawer";

export default function KnowledgeBasePage() {
  const { toast } = useApp();
  const [profile, setProfile] = useState<ProfileEntry[]>([]);
  const [qaList, setQaList] = useState<QAEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [qaSearch, setQaSearch] = useState("");

  // Profile drawer state
  const [profileDrawerOpen, setProfileDrawerOpen] = useState(false);
  const [section, setSection] = useState("experience");
  const [title, setTitle] = useState("");
  const [contentRaw, setContentRaw] = useState(
    '{\n  "company": "",\n  "role": "",\n  "highlights": []\n}'
  );
  const [editingId, setEditingId] = useState<string | null>(null);
  const [profileError, setProfileError] = useState<string | null>(null);

  // Add Q&A drawer state
  const [qaDrawerOpen, setQaDrawerOpen] = useState(false);
  const [newQuestion, setNewQuestion] = useState("");
  const [newAnswer, setNewAnswer] = useState("");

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

  const openNewProfile = () => {
    setEditingId(null);
    setSection("experience");
    setTitle("");
    setContentRaw('{\n  "company": "",\n  "role": "",\n  "highlights": []\n}');
    setProfileError(null);
    setProfileDrawerOpen(true);
  };

  const openEditProfile = (entry: ProfileEntry) => {
    setEditingId(entry.id);
    setSection(entry.section);
    setTitle(entry.title);
    setContentRaw(JSON.stringify(entry.content_json, null, 2));
    setProfileError(null);
    setProfileDrawerOpen(true);
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setProfileError(null);
    let parsed: Record<string, unknown>;
    try {
      parsed = JSON.parse(contentRaw);
    } catch {
      setProfileError("Content must be valid JSON.");
      return;
    }
    if (!title.trim()) {
      setProfileError("Title is required.");
      return;
    }

    if (editingId) {
      await api.updateProfileEntry(editingId, {
        section,
        title: title.trim(),
        content_json: parsed,
        verified: true,
      });
      toast("Profile entry updated");
    } else {
      await api.createProfileEntry({
        section,
        title: title.trim(),
        content_json: parsed,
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

  const handleApproveQA = async (id: string) => {
    const answer = drafts[id]?.trim();
    if (!answer) return;
    await api.approveQA(id, answer);
    toast("Answer verified", {
      description: "Saved to Knowledge Base; paused applications will auto-resume.",
    });
    await load();
  };

  const handleAddQA = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newQuestion.trim() || !newAnswer.trim()) return;
    await api.createQA(newQuestion.trim(), newAnswer.trim());
    setNewQuestion("");
    setNewAnswer("");
    setQaDrawerOpen(false);
    toast("Verified Q&A added");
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
            Canonical verified Master Profile (truthfulness source for resumes) and reusable Q&amp;A bank.
          </p>
        </div>
        <div className="flex gap-2">
          <Button variant="secondary" size="sm" onClick={() => setQaDrawerOpen(true)}>
            <Plus className="h-4 w-4" />
            Add Verified Q&amp;A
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
                <p className="text-sm font-medium text-foreground">{q.question_raw}</p>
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
          {/* Master Profile Cards */}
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
                title="No profile entries"
                description="Add your verified work experience, skills, and education."
                action={
                  <Button size="sm" onClick={openNewProfile}>
                    Add First Entry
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
                          aria-label="Edit entry"
                          className="cursor-pointer rounded-md p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                        </button>
                        <button
                          onClick={() => handleDeleteProfile(entry.id)}
                          aria-label="Delete entry"
                          className="cursor-pointer rounded-md p-1.5 text-muted-foreground hover:bg-rose-500/15 hover:text-rose-500"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                    <pre className="mt-2 max-h-40 overflow-auto rounded-lg bg-background/70 p-2.5 font-mono text-[11px] text-muted-foreground">
                      {JSON.stringify(entry.content_json, null, 2)}
                    </pre>
                  </div>
                ))}
              </div>
            )}
          </Card>

          {/* Searchable Verified Q&A Bank */}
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
            <div className="space-y-2.5">
              {verifiedQA.map((q) => (
                <div
                  key={q.id}
                  className="rounded-xl border border-border bg-muted/25 p-3.5"
                >
                  <p className="text-sm font-medium text-foreground">{q.question_raw}</p>
                  <p className="mt-1.5 text-xs font-medium text-emerald-600 dark:text-emerald-400">
                    {q.answer_text}
                  </p>
                </div>
              ))}
            </div>
          </Card>
        </div>
      )}

      {/* Add / Edit Profile Entry Drawer */}
      <Drawer
        open={profileDrawerOpen}
        onClose={() => setProfileDrawerOpen(false)}
        title={editingId ? "Edit Master Profile Entry" : "Add Verified Profile Entry"}
        subtitle="OpenBot Resume Building uses these verified facts strictly — zero fabrication."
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
            </select>
          </label>
          <label className="block space-y-1.5 text-xs font-medium text-muted-foreground">
            <span>Entry Title</span>
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g., Senior Backend Engineer — Acme Corp"
              className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground"
            />
          </label>
          <label className="block space-y-1.5 text-xs font-medium text-muted-foreground">
            <span>Structured JSON Details</span>
            <textarea
              rows={10}
              value={contentRaw}
              onChange={(e) => setContentRaw(e.target.value)}
              className="w-full rounded-lg border border-border bg-background p-3 font-mono text-xs text-foreground"
            />
          </label>
          {profileError && <p className="text-xs text-rose-500">{profileError}</p>}
          <Button type="submit" className="w-full">
            {editingId ? "Update Entry" : "Save Verified Entry"}
          </Button>
        </form>
      </Drawer>

      {/* Add Verified Q&A Drawer */}
      <Drawer
        open={qaDrawerOpen}
        onClose={() => setQaDrawerOpen(false)}
        title="Add Verified Q&A"
        subtitle="Pre-populate answers for common career portal questions."
      >
        <form onSubmit={handleAddQA} className="space-y-4">
          <label className="block space-y-1.5 text-xs font-medium text-muted-foreground">
            <span>Application Question</span>
            <input
              value={newQuestion}
              onChange={(e) => setNewQuestion(e.target.value)}
              placeholder="e.g., What is your expected base salary?"
              className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground"
            />
          </label>
          <label className="block space-y-1.5 text-xs font-medium text-muted-foreground">
            <span>Verified Answer</span>
            <textarea
              rows={4}
              value={newAnswer}
              onChange={(e) => setNewAnswer(e.target.value)}
              placeholder="Enter exact answer OpenBot should use..."
              className="w-full rounded-lg border border-border bg-background p-3 text-sm text-foreground"
            />
          </label>
          <Button type="submit" className="w-full">
            Save to Q&amp;A Bank
          </Button>
        </form>
      </Drawer>
    </div>
  );
}
