import React from 'react';
import { BookOpen, FolderTree, PlusCircle, Settings } from 'lucide-react';

export type MobileTab = 'terms' | 'categories' | 'new' | 'settings';

interface MobileNavBarProps {
  activeTab: MobileTab;
  onSelectTab: (tab: MobileTab) => void;
}

export const MobileNavBar: React.FC<MobileNavBarProps> = ({ activeTab, onSelectTab }) => {
  const items: Array<{ id: MobileTab; label: string; icon: React.ReactNode }> = [
    { id: 'terms', label: '词条', icon: <BookOpen size={19} /> },
    { id: 'categories', label: '分类', icon: <FolderTree size={19} /> },
    { id: 'new', label: '收录', icon: <PlusCircle size={19} /> },
    { id: 'settings', label: '设置', icon: <Settings size={19} /> },
  ];

  return (
    <nav
      aria-label="移动端底部导航"
      className="pb-safe flex shrink-0 items-center justify-around px-2 pt-1.5"
      style={{
        backgroundColor: 'var(--bg-sidebar)',
        borderTop: '1px solid var(--border-subtle)',
      }}
    >
      {items.map((item) => {
        const active = activeTab === item.id;
        return (
          <button
            key={item.id}
            type="button"
            onClick={() => onSelectTab(item.id)}
            className="flex flex-1 flex-col items-center justify-center gap-0.5 py-1.5 text-[11px] transition-colors cursor-pointer"
            style={{
              color: active ? 'var(--accent)' : 'var(--text-muted)',
              fontWeight: active ? 600 : 400,
            }}
          >
            {item.icon}
            <span>{item.label}</span>
          </button>
        );
      })}
    </nav>
  );
};
