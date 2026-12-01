import { useLayoutEffect, useRef, useState } from "react";
import { NavLink, Outlet } from "react-router-dom";
import { List, PieChart, GitCompare, Settings, Wallet } from "lucide-react";
import { ScenarioSelect } from "./scenarios/ScenarioSelect";
import { ScenarioCreateModal } from "./scenarios/ScenarioCreateModal";
import { CloudSyncToolbar } from "./CloudSyncToolbar";
import { CloudSyncOfflineBanner } from "./CloudSyncOfflineBanner";



const LOGO_SRC = "/wealth-symmetry-logo.png";

const tabs = [
  { to: "/", label: "Активы", icon: Wallet, end: true },
  { to: "/transactions", label: "Операции", icon: List, end: false },
  { to: "/budget", label: "Бюджет", icon: PieChart, end: false },
  { to: "/forecast", label: "Прогноз", icon: GitCompare, end: false },
  { to: "/settings", label: "Настройки", icon: Settings, end: false },
] as const;

export function AppLayout() {
  const header = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const node = header.current!;
    const measure = () => node.parentElement?.style.setProperty("--wealth-header-height", node.offsetHeight+"px");
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  const [scenarioModalOpen, setScenarioModalOpen] = useState(false);

  return (
    <div className="min-h-screen pb-20 md:pb-8">
      <header ref={header} className="sticky top-0 z-50 border-b border-slate-800/80 bg-canvas/90 backdrop-blur-xl">
        <div className="absolute right-3 top-3 z-[60] md:right-8">
          <CloudSyncToolbar />
        </div>
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3 pr-[6.1rem] md:px-8 md:pr-[6.5rem]">
          <NavLink
            to="/"
            end
            className="wealth-brand group flex min-w-0 shrink-0 items-center gap-3 rounded-xl py-1 pr-2 transition hover:opacity-90"
            aria-label="Wealth Symmetry — на главную"
          >
            <img
              src={LOGO_SRC}
              alt=""
              className="h-10 w-10 shrink-0 object-contain drop-shadow-[0_0_14px_rgba(34,211,238,0.55)] sm:h-11 sm:w-11"
              width={44}
              height={44}
            />
            <div className="min-w-0 leading-tight">
              <p className="truncate font-semibold tracking-tight text-white group-hover:text-cyan-50 sm:text-base">
                Wealth Symmetry
              </p>
              <p className="hidden font-mono text-[10px] uppercase tracking-[0.2em] text-emerald-400/80 sm:block">
                Personal finance
              </p>
            </div>
          </NavLink>

          <div className="flex flex-wrap items-center gap-3 md:gap-4">
            <ScenarioSelect onCreateClick={() => setScenarioModalOpen(true)} />
            <nav className="hidden gap-1 lg:flex" aria-label="Основные разделы">
              {tabs.map(({ to, label, end }) => (
                <NavLink
                  key={to}
                  to={to}
                  end={end}
                  className={({ isActive }) =>
                    `rounded-lg px-3 py-2 font-mono text-[11px] uppercase tracking-wider transition xl:px-4 xl:text-xs ${
                      isActive
                        ? "bg-cyan-500/15 text-cyan-400 shadow-glow-sm"
                        : "text-slate-500 hover:text-slate-300"
                    }`
                  }
                >
                  {label}
                </NavLink>
              ))}
            </nav>
          </div>
        </div>

        <nav
          className="mx-auto hidden max-w-7xl gap-1 border-t border-slate-800/50 px-4 py-2 md:flex lg:hidden"
          aria-label="Основные разделы (планшет)"
        >
          {tabs.map(({ to, label, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              className={({ isActive }) =>
                `rounded-lg px-3 py-1.5 font-mono text-[10px] uppercase tracking-wider ${
                  isActive ? "bg-cyan-500/15 text-cyan-400" : "text-slate-500"
                }`
              }
            >
              {label}
            </NavLink>
          ))}
        </nav>
      </header>

      <CloudSyncOfflineBanner />


      <Outlet />

      <ScenarioCreateModal
        open={scenarioModalOpen}
        onClose={() => setScenarioModalOpen(false)}
      />

      <nav
        className="fixed bottom-0 left-0 right-0 z-50 border-t border-slate-800/80 bg-slate-950/95 backdrop-blur-xl md:hidden"
        aria-label="Мобильная навигация"
      >
        <div className="wealth-mobile-tabs mx-auto flex max-w-lg justify-around px-1 py-1">
          {tabs.map(({ to, label, icon: Icon, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              className={({ isActive }) =>
                `flex flex-col items-center gap-0.5 rounded-xl px-1.5 py-2 text-[9px] transition ${
                  isActive ? "text-cyan-400" : "text-slate-500"
                }`
              }
            >
              <Icon className="h-5 w-5" aria-hidden />
              <span className="max-w-[4.5rem] truncate text-center font-medium">{label}</span>
            </NavLink>
          ))}
        </div>
      </nav>
    </div>
  );
}
