"use client";

import React from "react";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";
import type { OpenTab, TabKey } from "@/types/erp";

interface TabBarProps {
  tabs: OpenTab[];
  activeTab: TabKey;
  onSelectTab: (key: TabKey) => void;
  onCloseTab: (key: TabKey) => void;
  onCloseOthers: () => void;
}

export function TabBar({
  tabs,
  activeTab,
  onSelectTab,
  onCloseTab,
  onCloseOthers,
}: TabBarProps) {
  return (
    <div className="flex h-8 shrink-0 items-center border-b border-slate-200 bg-slate-100 px-1.5">
      <div className="flex flex-1 items-center gap-1 overflow-x-auto">
        {tabs.map((tab) => {
          const isActive = tab.key === activeTab;
          return (
            <div
              key={tab.key}
              className={cn(
                "group flex h-7 max-w-[190px] shrink-0 items-center gap-1.5 rounded-t border border-b-0 px-2.5 text-xs transition-colors",
                isActive
                  ? "border-slate-200 bg-white font-semibold text-indigo-700"
                  : "border-transparent bg-transparent text-slate-600 hover:bg-white/70 hover:text-slate-900"
              )}
            >
              <button
                type="button"
                onClick={() => onSelectTab(tab.key)}
                className="truncate text-left"
              >
                {tab.title}
              </button>
              {tab.closable && (
                <button
                  type="button"
                  title="Đóng tab"
                  onClick={(e) => {
                    e.stopPropagation();
                    onCloseTab(tab.key);
                  }}
                  className="rounded p-0.5 text-slate-400 hover:bg-slate-200 hover:text-slate-800"
                >
                  <X className="h-3 w-3" />
                </button>
              )}
            </div>
          );
        })}
      </div>

      {tabs.length > 1 && (
        <button
          type="button"
          onClick={onCloseOthers}
          className="ml-2 shrink-0 rounded border border-slate-300 bg-white px-2 py-0.5 text-[11px] text-slate-600 hover:bg-slate-50"
        >
          Đóng tab khác
        </button>
      )}
    </div>
  );
}
