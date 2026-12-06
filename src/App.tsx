import { useEffect } from "react";
import { Icon } from "./components/Icon";
import { PassageSheet } from "./components/PassageSheet";
import { goTab, nav, useMediaQuery, type Tab } from "./lib/nav";
import { settings, useStore } from "./lib/store";
import { Ask } from "./screens/Ask";
import { Me } from "./screens/Me";
import { Plans } from "./screens/Plans";
import { Read } from "./screens/Read";
import { Sermons } from "./screens/Sermons";

const TABS: { id: Tab; label: string; icon: string }[] = [
  { id: "read", label: "Read", icon: "book" },
  { id: "ask", label: "Ask", icon: "ask" },
  { id: "sermons", label: "Sermons", icon: "sermon" },
  { id: "plans", label: "Plans", icon: "plans" },
  { id: "me", label: "Me", icon: "me" },
];

export function App() {
  const { tab } = useStore(nav);
  const { theme } = useStore(settings);
  const systemDark = useMediaQuery("(prefers-color-scheme: dark)");
  const dark = theme === "dark" || (theme === "system" && systemDark);

  useEffect(() => {
    document.documentElement.dataset.theme = dark ? "dark" : "light";
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", dark ? "#121316" : "#f6f5f1");
  }, [dark]);

  return (
    <div className="app">
      <main className="main" key={tab}>
        {tab === "read" && <Read />}
        {tab === "ask" && <Ask />}
        {tab === "sermons" && <Sermons />}
        {tab === "plans" && <Plans />}
        {tab === "me" && <Me />}
      </main>
      <nav className="tabbar" aria-label="Main">
        {TABS.map((t) => (
          <button key={t.id} className={"tab" + (tab === t.id ? " on" : "")} onClick={() => goTab(t.id)} aria-current={tab === t.id ? "page" : undefined}>
            <Icon name={t.icon} size={24} stroke={tab === t.id ? 2.1 : 1.7} />
            <span>{t.label}</span>
          </button>
        ))}
      </nav>
      <PassageSheet />
    </div>
  );
}
