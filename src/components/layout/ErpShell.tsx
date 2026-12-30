"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  Building2,
  Database,
  LogOut,
  Menu,
  Search,
  Shield,
  X,
} from "lucide-react";
import { useAuth } from "@/components/auth/AuthContext";
import { Sidebar } from "@/components/layout/Sidebar";
import { TabBar } from "@/components/layout/TabBar";
import { ModuleView } from "@/components/modules/ModuleView";
import { NAV_GROUPS, TAB_TITLES } from "@/config/navigation";
import type { OpenTab, TabKey } from "@/types/erp";

const INITIAL_TABS: OpenTab[] = [
  { key: "dashboard", title: TAB_TITLES.dashboard, closable: false },
];

export function ErpShell() {
  const { configured, profile, loading, signOut, hasPermission } = useAuth();
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [tabs, setTabs] = useState<OpenTab[]>(INITIAL_TABS);
  const [activeTab, setActiveTab] = useState<TabKey>("dashboard");
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [paletteQuery, setPaletteQuery] = useState("");
  const paletteInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const handleShortcut = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setPaletteOpen(true);
      }
      if (event.key === "Escape") setPaletteOpen(false);
    };
    window.addEventListener("keydown", handleShortcut);
    return () => window.removeEventListener("keydown", handleShortcut);
  }, []);

  useEffect(() => {
    if (paletteOpen) {
      setPaletteQuery("");
      requestAnimationFrame(() => paletteInput.current?.focus());
    }
  }, [paletteOpen]);

  const openTab = (key: TabKey) => {
    setTabs((prev) => {
      if (prev.some((t) => t.key === key)) return prev;
      return [
        ...prev,
        { key, title: TAB_TITLES[key], closable: key !== "dashboard" },
      ];
    });
    setActiveTab(key);
  };

  const closeTab = (key: TabKey) => {
    setTabs((prev) => {
      const idx = prev.findIndex((t) => t.key === key);
      if (idx === -1) return prev;
      const next = prev.filter((t) => t.key !== key);
      if (activeTab === key) {
        const fallback = next[Math.max(0, idx - 1)] ?? next[0];
        if (fallback) setActiveTab(fallback.key);
      }
      return next;
    });
  };

  const closeOtherTabs = () => {
    setTabs((prev) =>
      prev.filter((t) => t.key === "dashboard" || t.key === activeTab)
    );
  };

  const availableCommands = [
    { key: "dashboard" as TabKey, title: TAB_TITLES.dashboard, group: "Tổng quan" },
    ...NAV_GROUPS.flatMap((group) =>
      hasPermission(`${group.id}.view`)
        ? group.items.map((item) => ({
            key: item.key,
            title: item.label,
            group: group.label,
          }))
        : []
    ),
  ].filter((item) =>
    `${item.title} ${item.group}`.toLowerCase().includes(paletteQuery.trim().toLowerCase())
  );
  const activeGroup = NAV_GROUPS.find((group) =>
    group.items.some((item) => item.key === activeTab)
  );
  const breadcrumb =
    activeTab === "dashboard"
      ? TAB_TITLES.dashboard
      : `${activeGroup?.label ?? "ERP"} / ${TAB_TITLES[activeTab]}`;

  const selectCommand = (key: TabKey) => {
    openTab(key);
    setPaletteOpen(false);
  };

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-[#f4f5f7]">
      <header className="flex h-12 shrink-0 items-center justify-between border-b border-slate-200 bg-white px-3 text-slate-700">
        <div className="flex min-w-0 items-center gap-3">
          <button
            type="button"
            onClick={() => setSidebarCollapsed((c) => !c)}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-slate-500 hover:bg-slate-100 hover:text-slate-900"
            title="Thu gọn / mở rộng menu"
          >
            <Menu className="h-4 w-4" />
          </button>
          <span className="hidden shrink-0 text-xs font-bold tracking-wide text-slate-800 md:inline">
            ECOUNT <span className="font-normal text-slate-500">ERP</span>
          </span>
          <span className="h-5 w-px shrink-0 bg-slate-200" />
          <span className="hidden max-w-64 truncate text-xs font-medium text-slate-500 sm:block">
            {breadcrumb}
          </span>
          <div className="relative min-w-0">
            <button
              type="button"
              onClick={() => setPaletteOpen(true)}
              className="flex h-8 w-[min(34vw,320px)] min-w-36 items-center gap-2 rounded-md border border-slate-200 bg-slate-50 px-2.5 text-left text-xs text-slate-500 hover:border-slate-300 hover:bg-white"
              aria-label="Tìm nhanh màn hình"
            >
              <Search className="h-3.5 w-3.5 shrink-0" />
              <span className="flex-1 truncate">Tìm nhanh màn hình...</span>
              <kbd className="rounded border border-slate-200 bg-white px-1 py-0.5 text-[10px] text-slate-500">
                Ctrl K
              </kbd>
            </button>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-2 text-[11px]">
          <span className="hidden items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2 py-1 text-slate-600 lg:inline-flex">
            <Building2 className="h-3.5 w-3.5 text-slate-500" />
            {profile?.branchName ?? "HQ - TP.HCM"}
          </span>

          {configured ? (
            <>
              <span className="hidden items-center gap-1.5 rounded-md bg-emerald-50 px-2 py-1 font-medium text-emerald-700 sm:inline-flex">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                Supabase Live
              </span>
              {!loading && profile && (
                <>
                  <div className="flex items-center gap-2 border-l border-slate-200 pl-2">
                    <span className="flex h-7 w-7 items-center justify-center rounded-full bg-slate-200 text-[10px] font-semibold text-slate-700">
                      {(profile.fullName.trim().slice(0, 1) || "U").toUpperCase()}
                    </span>
                    <div className="hidden leading-tight sm:block">
                      <div className="max-w-32 truncate font-medium text-slate-700">{profile.fullName}</div>
                      <div className="flex items-center gap-1 text-[9px] font-semibold tracking-wider text-slate-500">
                        <Shield className="h-2.5 w-2.5" />
                        {(profile.roleCode ?? "VIEWER").toUpperCase()}
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => void signOut()}
                    title="Đăng xuất"
                    className="inline-flex h-7 items-center gap-1 rounded-md border border-slate-200 px-2 text-slate-600 hover:border-rose-200 hover:bg-rose-50 hover:text-rose-700"
                  >
                    <LogOut className="h-3 w-3" />
                    Thoát
                  </button>
                </>
              )}
            </>
          ) : (
            <span className="inline-flex items-center gap-1.5 rounded-md bg-amber-50 px-2 py-1 font-medium text-amber-800">
              <Database className="h-3.5 w-3.5" />
              Mock Mode
            </span>
          )}
        </div>
      </header>

      {/* Body: Sidebar trái + Tab workspace */}
      <div className="flex min-h-0 flex-1 overflow-hidden">
        <Sidebar
          activeTab={activeTab}
          onOpenTab={openTab}
          collapsed={sidebarCollapsed}
        />

        <main className="flex min-w-0 flex-1 flex-col overflow-hidden">
          <TabBar
            tabs={tabs}
            activeTab={activeTab}
            onSelectTab={setActiveTab}
            onCloseTab={closeTab}
            onCloseOthers={closeOtherTabs}
          />
          <div className="min-h-0 min-w-0 flex-1 overflow-auto p-3">
            <ModuleView tabKey={activeTab} onOpenTab={openTab} />
          </div>
        </main>
      </div>

      {paletteOpen && (
        <div
          className="fixed inset-0 z-50 flex items-start justify-center bg-slate-950/30 px-4 pt-[12vh]"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setPaletteOpen(false);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Tìm nhanh màn hình"
            className="w-full max-w-xl overflow-hidden rounded-lg border border-slate-200 bg-white shadow-xl"
          >
            <div className="flex h-12 items-center gap-2 border-b border-slate-200 px-3">
              <Search className="h-4 w-4 text-slate-400" />
              <input
                ref={paletteInput}
                value={paletteQuery}
                onChange={(event) => setPaletteQuery(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter" && availableCommands[0]) {
                    selectCommand(availableCommands[0].key);
                  }
                }}
                placeholder="Tìm phân hệ hoặc màn hình..."
                className="h-full min-w-0 flex-1 border-0 bg-transparent text-sm outline-none"
              />
              <button
                type="button"
                onClick={() => setPaletteOpen(false)}
                className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                aria-label="Đóng tìm kiếm"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="max-h-[55vh] overflow-y-auto p-1.5">
              {availableCommands.length ? (
                availableCommands.map((command) => (
                  <button
                    key={command.key}
                    type="button"
                    onClick={() => selectCommand(command.key)}
                    className="flex w-full items-center justify-between rounded-md px-3 py-2 text-left hover:bg-slate-50"
                  >
                    <span className="truncate text-sm font-medium text-slate-700">{command.title}</span>
                    <span className="ml-3 shrink-0 text-[11px] text-slate-400">{command.group}</span>
                  </button>
                ))
              ) : (
                <p className="px-3 py-6 text-center text-xs text-slate-500">Không tìm thấy màn hình phù hợp.</p>
              )}
            </div>
            <div className="flex items-center justify-between border-t border-slate-100 px-3 py-2 text-[10px] text-slate-400">
              <span>Chỉ hiển thị màn hình bạn có quyền truy cập</span>
              <span>Enter để mở · Esc để đóng</span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
