"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  addEdge,
  Background,
  Connection,
  Controls,
  Edge,
  Handle,
  MarkerType,
  Node,
  NodeProps,
  Position,
  ReactFlow,
  useEdgesState,
  useNodesState,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import {
  Award,
  Clock,
  Eye,
  Flag,
  GitBranch,
  Heart,
  MessageSquare,
  Play,
  Plus,
  RotateCcw,
  Save,
  Trash2,
  UserMinus,
  UserPlus,
} from "lucide-react";
import {
  CampaignItem,
  CampaignStageAnalytics,
  CampaignWorkflowEdge,
  CampaignWorkflowNode,
} from "@/lib/api";
import { Badge, Button } from "@/components/ui/primitives";
import { Drawer } from "@/components/ui/Drawer";

const MERGE_VARS = [
  "{{first_name}}",
  "{{company}}",
  "{{job_title}}",
  "{{top_skill}}",
  "{{my_name}}",
];

const SAMPLE_VARS: Record<string, string> = {
  "{{first_name}}": "Maya",
  "{{company}}": "Stripe",
  "{{job_title}}": "Staff Backend Engineer",
  "{{top_skill}}": "Python & FastAPI",
  "{{my_name}}": "Your Name",
};

function renderPreview(tpl: string): string {
  let out = tpl;
  for (const [k, v] of Object.entries(SAMPLE_VARS)) {
    out = out.split(k).join(v);
  }
  return out;
}

const NODE_META: Record<
  string,
  { icon: React.ReactNode; accent: string; badge: string }
> = {
  start: {
    icon: <Play className="h-3.5 w-3.5" />,
    accent: "border-emerald-500/60 bg-emerald-500/10 text-emerald-500",
    badge: "Start",
  },
  visit_profile: {
    icon: <Eye className="h-3.5 w-3.5" />,
    accent: "border-sky-500/50 bg-sky-500/10 text-sky-500",
    badge: "Warm-up",
  },
  like_post: {
    icon: <Heart className="h-3.5 w-3.5" />,
    accent: "border-pink-500/50 bg-pink-500/10 text-pink-500",
    badge: "Warm-up",
  },
  endorse_skill: {
    icon: <Award className="h-3.5 w-3.5" />,
    accent: "border-violet-500/50 bg-violet-500/10 text-violet-500",
    badge: "Warm-up",
  },
  connection_request: {
    icon: <UserPlus className="h-3.5 w-3.5" />,
    accent: "border-primary/60 bg-primary/10 text-primary",
    badge: "Connect",
  },
  if_connected: {
    icon: <GitBranch className="h-3.5 w-3.5" />,
    accent: "border-amber-500/60 bg-amber-500/10 text-amber-500",
    badge: "Branch",
  },
  delay: {
    icon: <Clock className="h-3.5 w-3.5" />,
    accent: "border-slate-500/50 bg-muted text-muted-foreground",
    badge: "Wait",
  },
  message: {
    icon: <MessageSquare className="h-3.5 w-3.5" />,
    accent: "border-indigo-500/60 bg-indigo-500/10 text-indigo-500",
    badge: "Message",
  },
  withdraw_request: {
    icon: <UserMinus className="h-3.5 w-3.5" />,
    accent: "border-rose-500/50 bg-rose-500/10 text-rose-500",
    badge: "Cleanup",
  },
  end: {
    icon: <Flag className="h-3.5 w-3.5" />,
    accent: "border-border bg-muted text-foreground",
    badge: "End",
  },
};

type CustomNodeData = CampaignWorkflowNode["data"] & {
  passed?: number;
  current?: number;
};

function CampaignNodeCard({ data, selected }: NodeProps<Node<CustomNodeData>>) {
  const meta = NODE_META[data.nodeType] || NODE_META.end;
  const isCondition = data.nodeType === "if_connected";
  const isStart = data.nodeType === "start";
  const isEnd = data.nodeType === "end";

  let subtitle = "";
  if (data.nodeType === "delay") {
    subtitle = `Wait ${data.delay_value ?? 1} ${data.delay_unit ?? "days"}`;
  } else if (data.nodeType === "if_connected") {
    subtitle = `Timeout: ${data.timeout_days ?? 14}d`;
  } else if (data.message_template) {
    subtitle = data.message_template.slice(0, 38) + (data.message_template.length > 38 ? "…" : "");
  }

  return (
    <div
      className={`min-w-[215px] rounded-xl border bg-card px-3.5 py-2.5 shadow-md transition-all ${
        selected ? "border-primary ring-2 ring-primary/30" : "border-border hover:border-primary/50"
      }`}
    >
      {!isStart && (
        <Handle
          type="target"
          position={Position.Top}
          className="!h-2.5 !w-2.5 !border-2 !border-card !bg-primary"
        />
      )}

      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <div className={`flex h-7 w-7 items-center justify-center rounded-lg border ${meta.accent}`}>
            {meta.icon}
          </div>
          <div className="min-w-0">
            <p className="truncate text-xs font-semibold text-foreground">{data.label}</p>
            {subtitle && (
              <p className="max-w-[140px] truncate text-[10px] text-muted-foreground">
                {subtitle}
              </p>
            )}
          </div>
        </div>
      </div>

      {(data.passed !== undefined || data.current !== undefined) && (
        <div className="mt-2 flex items-center justify-between border-t border-border pt-1.5 font-mono text-[10px] tabular-nums">
          <span className="text-muted-foreground">Passed: {data.passed ?? 0}</span>
          <span className="font-semibold text-primary">At stage: {data.current ?? 0}</span>
        </div>
      )}

      {!isEnd && !isCondition && (
        <Handle
          type="source"
          position={Position.Bottom}
          className="!h-2.5 !w-2.5 !border-2 !border-card !bg-primary"
        />
      )}

      {isCondition && (
        <>
          <Handle
            type="source"
            id="yes"
            position={Position.Bottom}
            style={{ left: "28%" }}
            className="!h-3 !w-3 !border-2 !border-card !bg-emerald-500"
          />
          <Handle
            type="source"
            id="no"
            position={Position.Bottom}
            style={{ left: "72%" }}
            className="!h-3 !w-3 !border-2 !border-card !bg-amber-500"
          />
          <div className="mt-1 flex justify-between px-4 text-[9px] font-semibold">
            <span className="text-emerald-500">YES</span>
            <span className="text-amber-500">NO</span>
          </div>
        </>
      )}
    </div>
  );
}

const ADD_STEP_TYPES = [
  { nodeType: "visit_profile", label: "Visit Profile" },
  { nodeType: "like_post", label: "Like Recent Post" },
  { nodeType: "endorse_skill", label: "Endorse Skill" },
  { nodeType: "connection_request", label: "Connection Request" },
  { nodeType: "delay", label: "Delay Step" },
  { nodeType: "message", label: "Follow-up Message" },
  { nodeType: "withdraw_request", label: "Withdraw Request" },
  { nodeType: "end", label: "End of Campaign" },
];

export function CampaignFlowchart({
  campaign,
  stagesAnalytics,
  onSave,
  onReset,
  onDirtyChange,
  saveRef,
}: {
  campaign: CampaignItem;
  stagesAnalytics?: CampaignStageAnalytics[];
  onSave: (workflow: { nodes: CampaignWorkflowNode[]; edges: CampaignWorkflowEdge[] }) => Promise<void>;
  onReset: () => Promise<void>;
  onDirtyChange?: (dirty: boolean) => void;
  saveRef?: React.MutableRefObject<(() => Promise<void>) | null>;
}) {
  const analyticsMap = useMemo(() => {
    const map: Record<string, CampaignStageAnalytics> = {};
    for (const s of stagesAnalytics || []) map[s.node_id] = s;
    return map;
  }, [stagesAnalytics]);

  const buildNodes = useCallback(
    (rawNodes: CampaignWorkflowNode[]): Node<CustomNodeData>[] =>
      rawNodes.map((n) => ({
        id: n.id,
        type: "campaignNode",
        position: n.position,
        data: {
          ...n.data,
          passed: analyticsMap[n.id]?.passed_through ?? 0,
          current: analyticsMap[n.id]?.currently_at ?? 0,
        },
      })),
    [analyticsMap]
  );

  const buildEdges = useCallback(
    (rawEdges: CampaignWorkflowEdge[]): Edge[] =>
      rawEdges.map((e) => ({
        id: e.id,
        source: e.source,
        target: e.target,
        sourceHandle: e.sourceHandle ?? undefined,
        label: e.label,
        animated: e.sourceHandle === "yes",
        style: {
          stroke:
            e.sourceHandle === "yes"
              ? "#10b981"
              : e.sourceHandle === "no"
              ? "#f59e0b"
              : "hsl(var(--border))",
          strokeWidth: 2,
        },
        markerEnd: {
          type: MarkerType.ArrowClosed,
          color:
            e.sourceHandle === "yes"
              ? "#10b981"
              : e.sourceHandle === "no"
              ? "#f59e0b"
              : "#64748b",
        },
      })),
    []
  );

  const [nodes, setNodes, onNodesChange] = useNodesState<Node<CustomNodeData>>(
    buildNodes(campaign.workflow_json?.nodes || [])
  );
  const [edges, setEdges, onEdgesChange] = useEdgesState<Edge>(
    buildEdges(campaign.workflow_json?.edges || [])
  );
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [newNodeType, setNewNodeType] = useState("message");
  const [dirty, setDirty] = useState(false);

  const markDirty = useCallback(
    (next: boolean) => {
      setDirty(next);
      onDirtyChange?.(next);
    },
    [onDirtyChange]
  );

  useEffect(() => {
    setNodes(buildNodes(campaign.workflow_json?.nodes || []));
    setEdges(buildEdges(campaign.workflow_json?.edges || []));
    setSelectedNodeId(null);
    markDirty(false);
  }, [campaign.id, campaign.updated_at, buildNodes, buildEdges, campaign.workflow_json, setNodes, setEdges, markDirty]);

  const nodeTypes = useMemo(() => ({ campaignNode: CampaignNodeCard }), []);

  const onConnect = useCallback(
    (conn: Connection) => {
      setEdges((eds) =>
        addEdge(
          {
            ...conn,
            label:
              conn.sourceHandle === "yes"
                ? "YES"
                : conn.sourceHandle === "no"
                ? "NO"
                : undefined,
            markerEnd: { type: MarkerType.ArrowClosed },
          },
          eds
        )
      );
      markDirty(true);
    },
    [setEdges, markDirty]
  );

  const selectedNode = useMemo(
    () => nodes.find((n) => n.id === selectedNodeId) || null,
    [nodes, selectedNodeId]
  );

  const updateSelectedData = (patch: Partial<CustomNodeData>) => {
    if (!selectedNodeId) return;
    setNodes((nds) =>
      nds.map((n) => (n.id === selectedNodeId ? { ...n, data: { ...n.data, ...patch } } : n))
    );
    markDirty(true);
  };

  const deleteSelectedNode = () => {
    if (!selectedNodeId || selectedNode?.data.nodeType === "start") return;
    setNodes((nds) => nds.filter((n) => n.id !== selectedNodeId));
    setEdges((eds) =>
      eds.filter((e) => e.source !== selectedNodeId && e.target !== selectedNodeId)
    );
    setSelectedNodeId(null);
    markDirty(true);
  };

  const handleAddNode = () => {
    const meta = ADD_STEP_TYPES.find((t) => t.nodeType === newNodeType);
    const id = `${newNodeType}_${Date.now().toString(36)}`;
    const maxY = nodes.reduce((acc, n) => Math.max(acc, n.position.y), 0);
    setNodes((nds) => [
      ...nds,
      {
        id,
        type: "campaignNode",
        position: { x: 280, y: maxY + 110 },
        data: {
          nodeType: newNodeType,
          label: meta?.label || newNodeType,
          delay_value: newNodeType === "delay" ? 2 : undefined,
          delay_unit: newNodeType === "delay" ? "days" : undefined,
          message_template:
            newNodeType === "message" || newNodeType === "connection_request"
              ? "Hi {{first_name}}, wanted to follow up about {{job_title}} at {{company}}."
              : undefined,
          passed: 0,
          current: 0,
        },
      },
    ]);
    setSelectedNodeId(id);
    markDirty(true);
  };

  const handleSave = useCallback(async () => {
    setSaving(true);
    try {
      const cleanNodes: CampaignWorkflowNode[] = nodes.map((n) => ({
        id: n.id,
        type: "campaignNode",
        position: n.position,
        data: {
          nodeType: n.data.nodeType,
          label: n.data.label,
          delay_value: n.data.delay_value,
          delay_unit: n.data.delay_unit,
          timeout_days: n.data.timeout_days,
          message_template: n.data.message_template,
        },
      }));
      const cleanEdges: CampaignWorkflowEdge[] = edges.map((e) => ({
        id: e.id,
        source: e.source,
        target: e.target,
        sourceHandle: e.sourceHandle ?? null,
        label: typeof e.label === "string" ? e.label : undefined,
      }));
      await onSave({ nodes: cleanNodes, edges: cleanEdges });
      markDirty(false);
    } finally {
      setSaving(false);
    }
  }, [nodes, edges, onSave, markDirty]);

  useEffect(() => {
    if (saveRef) {
      saveRef.current = handleSave;
    }
    return () => {
      if (saveRef) saveRef.current = null;
    };
  }, [saveRef, handleSave]);

  return (
    <div className="space-y-3">
      {/* Flowchart Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-card p-3">
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={newNodeType}
            onChange={(e) => setNewNodeType(e.target.value)}
            className="rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs text-foreground"
          >
            {ADD_STEP_TYPES.map((t) => (
              <option key={t.nodeType} value={t.nodeType}>
                {t.label}
              </option>
            ))}
          </select>
          <Button size="sm" variant="secondary" onClick={handleAddNode}>
            <Plus className="h-3.5 w-3.5" />
            Add Node
          </Button>
          <span className="hidden text-xs text-muted-foreground md:inline">
            Click any node to edit message template, delay, or timeout.
          </span>
        </div>

        <div className="flex items-center gap-2">
          {dirty && <Badge variant="warning">Unsaved changes</Badge>}
          <Button size="sm" variant="ghost" onClick={onReset}>
            <RotateCcw className="h-3.5 w-3.5" />
            Reset Default
          </Button>
          <Button size="sm" onClick={handleSave} disabled={saving}>
            <Save className="h-3.5 w-3.5" />
            {saving ? "Saving..." : "Save Workflow"}
          </Button>
        </div>
      </div>

      {/* Interactive React Flow Canvas */}
      <div className="h-[620px] w-full overflow-hidden rounded-xl border border-border bg-background">
        <ReactFlow
          nodes={nodes}
          edges={edges}
          nodeTypes={nodeTypes}
          onNodesChange={(changes) => {
            onNodesChange(changes);
            if (Array.isArray(changes) && changes.some((c) => c.type === "remove")) markDirty(true);
          }}
          onEdgesChange={(changes) => {
            onEdgesChange(changes);
            if (Array.isArray(changes) && changes.some((c) => c.type === "remove")) markDirty(true);
          }}
          onNodeDragStop={() => markDirty(true)}
          onConnect={onConnect}
          onNodeClick={(_, node) => setSelectedNodeId(node.id)}
          minZoom={0.2}
          fitView
          fitViewOptions={{ padding: 0.15 }}
        >
          <Background gap={20} size={1} color="rgba(148,163,184,0.18)" />
          <Controls className="!rounded-lg !border !border-border !bg-card" />
        </ReactFlow>
      </div>

      {/* Node Configuration Side Drawer */}
      <Drawer
        open={Boolean(selectedNode)}
        onClose={() => setSelectedNodeId(null)}
        title={selectedNode?.data.label || "Edit Step"}
        subtitle={`Node Type: ${selectedNode?.data.nodeType || ""} · ID: ${selectedNode?.id || ""}`}
        footer={
          selectedNode && selectedNode.data.nodeType !== "start" ? (
            <div className="flex items-center justify-between">
              <Button size="sm" variant="danger" onClick={deleteSelectedNode}>
                <Trash2 className="h-3.5 w-3.5" />
                Delete Step
              </Button>
              <Button size="sm" onClick={() => setSelectedNodeId(null)}>
                Done
              </Button>
            </div>
          ) : undefined
        }
      >
        {selectedNode && (
          <div className="space-y-4">
            <div className="flex flex-wrap gap-2">
              <Badge variant="info">Type: {selectedNode.data.nodeType}</Badge>
              <Badge>Passed: {selectedNode.data.passed ?? 0}</Badge>
              <Badge variant="success">At stage: {selectedNode.data.current ?? 0}</Badge>
            </div>

            <label className="block space-y-1.5 text-xs font-medium text-muted-foreground">
              <span>Step Label</span>
              <input
                value={selectedNode.data.label}
                onChange={(e) => updateSelectedData({ label: e.target.value })}
                className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground"
              />
            </label>

            {selectedNode.data.nodeType === "delay" && (
              <div className="grid grid-cols-2 gap-3">
                <label className="space-y-1.5 text-xs font-medium text-muted-foreground">
                  <span>Delay Amount</span>
                  <input
                    type="number"
                    min={1}
                    max={90}
                    value={selectedNode.data.delay_value ?? 1}
                    onChange={(e) =>
                      updateSelectedData({ delay_value: Math.max(1, Number(e.target.value)) })
                    }
                    className="w-full rounded-lg border border-border bg-background px-3 py-2 font-mono text-sm text-foreground"
                  />
                </label>
                <label className="space-y-1.5 text-xs font-medium text-muted-foreground">
                  <span>Unit</span>
                  <select
                    value={selectedNode.data.delay_unit ?? "days"}
                    onChange={(e) => updateSelectedData({ delay_unit: e.target.value })}
                    className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground"
                  >
                    <option value="hours">Hours</option>
                    <option value="days">Days</option>
                  </select>
                </label>
              </div>
            )}

            {selectedNode.data.nodeType === "if_connected" && (
              <label className="block space-y-1.5 text-xs font-medium text-muted-foreground">
                <span>Connection Timeout (days before NO branch)</span>
                <input
                  type="number"
                  min={1}
                  max={60}
                  value={selectedNode.data.timeout_days ?? 14}
                  onChange={(e) =>
                    updateSelectedData({ timeout_days: Math.max(1, Number(e.target.value)) })
                  }
                  className="w-full rounded-lg border border-border bg-background px-3 py-2 font-mono text-sm text-foreground"
                />
              </label>
            )}

            {(selectedNode.data.nodeType === "message" ||
              selectedNode.data.nodeType === "connection_request") && (
              <div className="space-y-3">
                <label className="block space-y-1.5 text-xs font-medium text-muted-foreground">
                  <span>Message Template</span>
                  <textarea
                    rows={5}
                    value={selectedNode.data.message_template ?? ""}
                    onChange={(e) => updateSelectedData({ message_template: e.target.value })}
                    className="w-full rounded-lg border border-border bg-background p-3 text-sm leading-relaxed text-foreground"
                  />
                </label>

                <div className="space-y-1.5">
                  <span className="text-[11px] font-medium text-muted-foreground">
                    Insert Merge Variable:
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {MERGE_VARS.map((v) => (
                      <button
                        key={v}
                        type="button"
                        onClick={() =>
                          updateSelectedData({
                            message_template: `${selectedNode.data.message_template ?? ""} ${v}`.trim(),
                          })
                        }
                        className="cursor-pointer rounded-md border border-border bg-muted/60 px-2 py-1 font-mono text-[11px] text-primary hover:bg-muted"
                      >
                        {v}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="rounded-xl border border-border bg-muted/30 p-3.5 text-xs">
                  <p className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                    Live Preview (Sample Contact)
                  </p>
                  <p className="whitespace-pre-wrap text-foreground">
                    {renderPreview(selectedNode.data.message_template ?? "")}
                  </p>
                </div>
              </div>
            )}
          </div>
        )}
      </Drawer>
    </div>
  );
}
