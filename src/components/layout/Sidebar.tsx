"use client";

import React, { useState } from "react";
import {
  Building2,
  Calculator,
  ChevronDown,
  ChevronRight,
  Database,
  LayoutDashboard,
  Lock,
  MessageSquare,
  Package,
  ShoppingCart,
} from "lucide-react";
import { useAuth } from "@/components/auth/AuthContext";
import { NAV_GROUPS } from "@/config/navigation";
import { cn } from "@/lib/utils";
import type { ModuleId, TabKey } from "@/types/erp";

const GROUP_ICONS: Record<ModuleId, React.ReactNode> = {
  system: <Building2 className="h-3.5 w-3.5 shrink-0" />,
  master: <Database className="h-3.5 w-3.5 shrink-0" />,
  inventory: <Package className="h-3.5 w-3.5 shrink-0" />,
  trade: <ShoppingCart className="h-3.5 w-3.5 shrink-0" />,
  accounting: <Calculator className="h-3.5 w-3.5 shrink-0" />,
  groupware: <MessageSquare className="h-3.5 w-3.5 shrink-0" />,
};

interface SidebarProps {
  activeTab: TabKey;
  onOpenTab: (key: TabKey) => void;
  collapsed: boolean;
}

export function Sidebar({ activeTab, onOpenTab, collapsed }: SidebarProps) {
  const { hasPermission } = useAuth();
  const [expanded, setExpanded] = useState<Record<ModuleId, boolean>>({
    system: true,
    master: true,
    inventory: true,
    trade: true,
    accounting: true,
    groupware: false,
  });

  const toggleGroup = (id: ModuleId) => {
    setExpanded((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  if (collapsed) {
    return (
      <aside className="flex w-[60px] shrink-0 flex-col items-center border-r border-slate-800 bg-[#0f172a] py-2 text-slate-200">
        <button
          type="button"
          onClick={() => onOpenTab("dashboard")}
          title="Tổng quan ERP"
          className={cn(
            "mb-2 flex h-8 w-8 items-center justify-center rounded hover:bg-white/10",
            activeTab === "dashboard" && "bg-blue-600 text-white"
          )}
        >
          <LayoutDashboard className="h-4 w-4" />
        </button>
        {NAV_GROUPS.map((group) => {
          const allowed = hasPermission(`${group.id}.view`);
          if (!allowed) return null;
          return (
            <button
              key={group.id}
              type="button"
              title={`${group.code}. ${group.label}`}
              onClick={() => {
                const first = group.items[0];
                if (first) onOpenTab(first.key);
              }}
              className="mb-1 flex h-8 w-8 items-center justify-center rounded hover:bg-white/10"
            >
              {GROUP_ICONS[group.id]}
            </button>
          );
        })}
      </aside>
    );
  }

  return (
    <aside className="flex w-[228px] shrink-0 flex-col border-r border-slate-800 bg-[#0f172a] text-slate-100">
      <div className="border-b border-white/10 p-1.5">
        <button
          type="button"
          onClick={() => onOpenTab("dashboard")}
          className={cn(
            "flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-xs font-medium transition-colors",
            activeTab === "dashboard"
              ? "bg-blue-600 text-white"
              : "text-slate-100 hover:bg-white/10"
          )}
        >
          <LayoutDashboard className="h-3.5 w-3.5 shrink-0" />
          <span>Tổng quan ERP</span>
        </button>
      </div>

      <nav className="flex-1 overflow-y-auto px-1.5 py-2">
        {NAV_GROUPS.map((group) => {
          const allowed = hasPermission(`${group.id}.view`);
          const isOpen = expanded[group.id] && allowed;
          return (
            <div key={group.id} className="mb-1">
              <button
                type="button"
                disabled={!allowed}
                onClick={() => toggleGroup(group.id)}
                title={allowed ? undefined : `Cần quyền ${group.id}.view`}
                className={cn(
                  "flex w-full items-center justify-between rounded px-2 py-1.5 text-left text-[11px] font-semibold tracking-wide uppercase",
                  allowed
                    ? "text-slate-200 hover:bg-white/10"
                    : "cursor-not-allowed text-slate-400/50"
                )}
              >
                <span className="flex min-w-0 items-center gap-1.5">
                  {GROUP_ICONS[group.id]}
                  <span className="truncate">
                    {group.code}. {group.label}
                  </span>
                </span>
                {allowed ? (
                  isOpen ? (
                    <ChevronDown className="h-3 w-3 shrink-0 opacity-80" />
                  ) : (
                    <ChevronRight className="h-3 w-3 shrink-0 opacity-80" />
                  )
                ) : (
                  <Lock className="h-3 w-3 shrink-0 opacity-60" />
                )}
              </button>

              {isOpen && (
                <div className="mt-0.5 ml-3 space-y-0.5 border-l border-white/15 pl-2">
                  {group.items.map((item) => {
                    const isActive = activeTab === item.key;
                    return (
                      <button
                        key={item.key}
                        type="button"
                        onClick={() => onOpenTab(item.key)}
                        className={cn(
                          "block w-full truncate rounded px-2 py-1 text-left text-xs transition-colors",
                          isActive
                            ? "bg-slate-700 font-medium text-white"
                            : "text-slate-200/90 hover:bg-white/10 hover:text-white"
                        )}
                      >
                        {item.label}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </nav>

      <div className="border-t border-white/10 px-3 py-2 text-[10px] text-slate-300/80">
        <div>ECOUNT Clone v0.2</div>
        <div>Supabase Auth · RBAC + RLS</div>
      </div>
    </aside>
  );
}
