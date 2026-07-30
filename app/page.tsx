"use client";

import { FormEvent, useEffect, useMemo, useRef, useState } from "react";

type Session = { id: string; date: string; duration: number; type: "timer" | "manual" };
type Topic = {
  id: string;
  title: string;
  description: string;
  color: string;
  targetDuration: number | null;
  totalDuration: number;
  sessions: Session[];
  notes: string;
  completedAt?: string | null;
};
type TimerState = {
  topicId: string;
  startedAt: number | null;
  accumulatedMs: number;
  status: "running" | "paused";
} | null;
type ThemeMode = "dark" | "light";
type ThemeSettings = { mode: ThemeMode; primary: string; secondary: string };
type TopicDraft = Pick<Topic, "title" | "description" | "color" | "targetDuration">;

const COLORS = ["#818cf8", "#34d399", "#fbbf24", "#fb7185", "#38bdf8", "#c084fc"];
const PALETTES = [
  { primary: "#35c7bc", secondary: "#38bdf8" },
  { primary: "#a78bfa", secondary: "#f472b6" },
  { primary: "#f59e0b", secondary: "#fb7185" },
  { primary: "#34d399", secondary: "#a3e635" },
  { primary: "#60a5fa", secondary: "#818cf8" },
  { primary: "#f43f5e", secondary: "#fbbf24" },
  { primary: "#c084fc", secondary: "#22d3ee" },
  { primary: "#fb7185", secondary: "#be185d" },
  { primary: "#2563eb", secondary: "#6ee7b7" },
  { primary: "#d97706", secondary: "#fca5a5" },
];
const DEFAULT_THEME: ThemeSettings = { mode: "dark", primary: "#35c7bc", secondary: "#38bdf8" };
const TOPICS_KEY = "prayer-cloud-topics-v2";
const THEME_KEY = "prayer-cloud-theme-v2";
const TIMER_KEY = "prayer-cloud-timer-v2";
const NAME_KEY = "prayer-cloud-name-v1";
const VISITED_KEY = "prayer-cloud-has-visited-v1";
const GUIDE_KEY = "prayer-cloud-guide-seen-v1";

type TourStep = {
  title: string;
  body: string;
  selector?: string;
  details?: string[];
  action?: "open-menu";
  actionLabel?: string;
  demo?: "time" | "sessions" | "goal-form" | "goal-card";
};

const TOUR_STEPS: TourStep[] = [
  {
    title: "Welcome to Prayer Cloud",
    body: "This is a hands-on tour. Prayer Cloud will open each feature as it explains it, so you can see how the app works before you begin.",
  },
  {
    title: "Open the main menu",
    body: "Select the highlighted three-line button to open the app menu. You can also use the button below.",
    selector: '[data-tour="menu-button"]',
    action: "open-menu",
    actionLabel: "Open menu",
  },
  {
    title: "Everything in the menu",
    body: "This menu holds the app’s personal settings and tools:",
    selector: '[data-tour="app-menu"]',
    details: [
      "Your name — personalizes the greeting on your dashboard.",
      "Appearance — changes light or dark mode and your colour pair.",
      "App guide — starts this tutorial again whenever you need it.",
      "About Prayer Cloud — shows why the app was created.",
      "Download backup — saves a copy of your prayer data.",
      "Restore backup — brings a saved copy back into the app.",
    ],
  },
  {
    title: "Your personal dashboard",
    body: "Your greeting follows the time on your device. Add your name from the menu and Prayer Cloud will use it here whenever you return.",
    selector: '[data-tour="welcome"]',
  },
  {
    title: "All-time Prayer",
    body: "This card totals every minute you have prayed. The preview shows how your time will be separated by prayer goal.",
    selector: '[data-tour="all-time-card"]',
    demo: "time",
  },
  {
    title: "Sessions",
    body: "A session is created whenever prayer time is saved. The preview shows how many sessions belong to each goal.",
    selector: '[data-tour="sessions-card"]',
    demo: "sessions",
  },
  {
    title: "Create a prayer goal",
    body: "Select New goal whenever you are ready. This form preview shows what you can add without creating a sample goal or changing your data.",
    selector: '[data-tour="new-goal"]',
    demo: "goal-form",
  },
  {
    title: "Your Prayer Goals tab",
    body: "This is where all your prayer goals live. Active shows goals you are still praying about. Completed keeps goals that have reached their target or that you marked complete. You can move a completed goal back to Active.",
    selector: '[data-tour="goal-tabs"]',
  },
  {
    title: "Open a goal and begin",
    body: "A goal card shows progress and lets you begin praying. Selecting it opens the description, notes and complete session history.",
    selector: '[data-tour="goals"] .goal-card, [data-tour="goals"] .empty-state',
    demo: "goal-card",
  },
  {
    title: "You are ready",
    body: "Your goals, notes, themes and name stay in this browser. Download a backup from the menu to keep a copy. If you need this walkthrough again, open the menu and select App guide.",
    selector: '[data-tour="guide-menu-item"]',
  },
];

const uid = () =>
  globalThis.crypto?.randomUUID?.() ??
  `${Date.now()}-${Math.random().toString(16).slice(2)}`;

const readJson = <T,>(key: string, fallback: T): T => {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
};

const formatDuration = (ms: number) => {
  const totalMinutes = Math.floor(ms / 60000);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  if (hours && minutes) return `${hours}h ${minutes}m`;
  if (hours) return `${hours}h`;
  if (minutes) return `${minutes}m`;
  return ms > 0 ? "<1m" : "0m";
};

const formatTimer = (ms: number) => {
  const seconds = Math.max(0, Math.floor(ms / 1000));
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(Math.floor(seconds / 3600))}:${pad(Math.floor((seconds % 3600) / 60))}:${pad(seconds % 60)}`;
};

const timeGreeting = (time: number) => {
  const hour = new Date(time).getHours();
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
};

const formatDashboardDate = (time: number) =>
  new Intl.DateTimeFormat(undefined, {
    weekday: "long",
    day: "numeric",
    month: "long",
  }).format(new Date(time));

function Icon({ name }: { name: string }) {
  const paths: Record<string, React.ReactNode> = {
    target: <><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/></>,
    plus: <><path d="M12 5v14"/><path d="M5 12h14"/></>,
    play: <path d="m8 5 11 7-11 7Z"/>,
    pause: <><path d="M8 5v14"/><path d="M16 5v14"/></>,
    stop: <rect x="6" y="6" width="12" height="12" rx="2"/>,
    note: <><path d="M5 4h14v16H5z"/><path d="M8 8h8M8 12h8"/></>,
    clock: <><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></>,
    trash: <><path d="M4 7h16M9 7V4h6v3M7 7l1 13h8l1-13"/></>,
    sun: <><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.5 1.5M17.5 17.5 19 19M19 5l-1.5 1.5M6.5 17.5 5 19"/></>,
    moon: <path d="M20 15.5A8.5 8.5 0 0 1 8.5 4 8.5 8.5 0 1 0 20 15.5Z"/>,
    download: <><path d="M12 3v12m0 0 4-4m-4 4-4-4"/><path d="M5 19h14"/></>,
    close: <><path d="m6 6 12 12M18 6 6 18"/></>,
    menu: <><path d="M4 7h16M4 12h16M4 17h16"/></>,
    user: <><circle cx="12" cy="8" r="3.5"/><path d="M5 20c.8-4 3.1-6 7-6s6.2 2 7 6"/></>,
    palette: <><circle cx="12" cy="12" r="9"/><circle cx="8" cy="10" r="1"/><circle cx="12" cy="7" r="1"/><circle cx="16" cy="10" r="1"/><path d="M15 17c-1.5 0-2-1-2-2s.7-2 2-2h2.5c1.7 0 2.5 1.2 2.5 2.5"/></>,
    info: <><circle cx="12" cy="12" r="9"/><path d="M12 11v6"/><path d="M12 7h.01"/></>,
    check: <path d="m5 12 4 4L19 6"/>,
    chevron: <path d="m9 18 6-6-6-6"/>,
    sessions: <><path d="M7 6h13M7 12h13M7 18h13"/><circle cx="3.5" cy="6" r=".5" fill="currentColor"/><circle cx="3.5" cy="12" r=".5" fill="currentColor"/><circle cx="3.5" cy="18" r=".5" fill="currentColor"/></>,
    edit: <><path d="m4 20 4.2-1 10.5-10.5a2.1 2.1 0 0 0-3-3L5.2 16Z"/><path d="m14.5 6.5 3 3"/></>,
    guide: <><path d="M12 3a9 9 0 1 0 9 9"/><path d="M12 7a3 3 0 0 1 2.1 5.1c-1.2 1.1-2.1 1.6-2.1 3.4"/><path d="M12 19h.01"/><path d="M17 3h4v4M21 3l-4.5 4.5"/></>,
  };
  return <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">{paths[name]}</svg>;
}

export default function Home() {
  const [ready, setReady] = useState(false);
  const [name, setName] = useState("");
  const [returningVisitor, setReturningVisitor] = useState(false);
  const [greetingTime, setGreetingTime] = useState(Date.now());
  const [theme, setTheme] = useState<ThemeSettings>(DEFAULT_THEME);
  const [topics, setTopics] = useState<Topic[]>([]);
  const [timer, setTimer] = useState<TimerState>(null);
  const [now, setNow] = useState(Date.now());
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingTopic, setEditingTopic] = useState<Topic | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [appearanceOpen, setAppearanceOpen] = useState(false);
  const [aboutOpen, setAboutOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [manualTopic, setManualTopic] = useState<Topic | null>(null);
  const [notesTopic, setNotesTopic] = useState<Topic | null>(null);
  const [deleteTopic, setDeleteTopic] = useState<Topic | null>(null);
  const [detailTopicId, setDetailTopicId] = useState<string | null>(null);
  const [summaryOpen, setSummaryOpen] = useState<"time" | "sessions" | null>(null);
  const [goalView, setGoalView] = useState<"active" | "completed">("active");
  const [guideStep, setGuideStep] = useState<number | null>(null);
  const [notice, setNotice] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const autoCompletingRef = useRef(false);

  useEffect(() => {
    const storedTheme = readJson<ThemeSettings | ThemeMode>(THEME_KEY, DEFAULT_THEME);
    setTheme(typeof storedTheme === "string" ? { ...DEFAULT_THEME, mode: storedTheme } : { ...DEFAULT_THEME, ...storedTheme });
    setName(localStorage.getItem(NAME_KEY) ?? "");
    setReturningVisitor(localStorage.getItem(VISITED_KEY) === "true");
    localStorage.setItem(VISITED_KEY, "true");
    setTopics(readJson<Topic[]>(TOPICS_KEY, []));
    const storedTimer = readJson<TimerState | { topicId: string; startedAt: number }>(TIMER_KEY, null);
    setTimer(storedTimer && !("status" in storedTimer)
      ? { topicId: storedTimer.topicId, startedAt: storedTimer.startedAt, accumulatedMs: 0, status: "running" }
      : storedTimer);
    if (localStorage.getItem(GUIDE_KEY) !== "true") setGuideStep(0);
    setReady(true);
  }, []);

  useEffect(() => {
    if (!ready) return;
    localStorage.setItem(TOPICS_KEY, JSON.stringify(topics));
  }, [topics, ready]);
  useEffect(() => {
    if (!ready) return;
    localStorage.setItem(THEME_KEY, JSON.stringify(theme));
    document.documentElement.dataset.theme = theme.mode;
    document.documentElement.style.setProperty("--primary", theme.primary);
    document.documentElement.style.setProperty("--secondary", theme.secondary);
  }, [theme, ready]);
  useEffect(() => {
    if (!ready) return;
    localStorage.setItem(TIMER_KEY, JSON.stringify(timer));
  }, [timer, ready]);
  useEffect(() => {
    if (!ready) return;
    if (name) localStorage.setItem(NAME_KEY, name);
    else localStorage.removeItem(NAME_KEY);
  }, [name, ready]);
  useEffect(() => {
    const id = window.setInterval(() => setGreetingTime(Date.now()), 60000);
    return () => window.clearInterval(id);
  }, []);
  useEffect(() => {
    if (!menuOpen) return;
    const closeMenu = (event: MouseEvent | KeyboardEvent) => {
      if (event instanceof KeyboardEvent && event.key !== "Escape") return;
      if (event instanceof MouseEvent && menuRef.current?.contains(event.target as Node)) return;
      setMenuOpen(false);
    };
    window.addEventListener("mousedown", closeMenu);
    window.addEventListener("keydown", closeMenu);
    return () => {
      window.removeEventListener("mousedown", closeMenu);
      window.removeEventListener("keydown", closeMenu);
    };
  }, [menuOpen]);
  useEffect(() => {
    if (guideStep === null) return;
    setMenuOpen(guideStep === 2 || guideStep === TOUR_STEPS.length - 1);
    setSummaryOpen(null);
    setEditorOpen(false);
  }, [guideStep]);
  useEffect(() => {
    if (!timer || timer.status === "paused" || timer.startedAt === null) {
      document.title = "Prayer Cloud";
      return;
    }
    const tick = () => {
      const time = Date.now();
      setNow(time);
      document.title = `${formatTimer(timer.accumulatedMs + time - timer.startedAt!)} · Prayer Cloud`;
    };
    tick();
    const id = window.setInterval(tick, 1000);
    return () => {
      clearInterval(id);
      document.title = "Prayer Cloud";
    };
  }, [timer]);

  const activeTopic = useMemo(
    () => topics.find((topic) => topic.id === timer?.topicId) ?? null,
    [topics, timer],
  );
  useEffect(() => {
    if (ready && timer && !activeTopic) setTimer(null);
  }, [activeTopic, ready, timer]);
  const elapsed = timer
    ? timer.accumulatedMs + (timer.status === "running" && timer.startedAt !== null ? now - timer.startedAt : 0)
    : 0;
  const allTimePrayer = topics.reduce((sum, topic) => sum + topic.totalDuration, 0);
  const sessionCount = topics.reduce((sum, topic) => sum + topic.sessions.length, 0);
  const activeTopics = topics.filter((topic) => !topic.completedAt);
  const completedTopics = topics.filter((topic) => Boolean(topic.completedAt));
  const visibleTopics = goalView === "active" ? activeTopics : completedTopics;
  const detailTopic = topics.find((topic) => topic.id === detailTopicId) ?? null;

  useEffect(() => {
    const target = activeTopic?.targetDuration;
    if (!timer || !activeTopic || !target || activeTopic.completedAt || elapsed < target - activeTopic.totalDuration) {
      autoCompletingRef.current = false;
      return;
    }
    if (autoCompletingRef.current) return;
    autoCompletingRef.current = true;

    const duration = Math.max(1, elapsed);
    const completedAt = new Date().toISOString();
    setTopics((current) =>
      current.map((topic) =>
        topic.id === activeTopic.id
          ? {
              ...topic,
              totalDuration: topic.totalDuration + duration,
              sessions: [...topic.sessions, { id: uid(), date: completedAt, duration, type: "timer" }],
              completedAt,
            }
          : topic,
      ),
    );
    setTimer(null);
    setGoalView("completed");
    setNotice(`Target reached. ${activeTopic.title} was marked complete.`);
  }, [activeTopic, elapsed, timer]);

  const addTopic = (topic: TopicDraft) => {
    setTopics((current) => [
      { ...topic, id: uid(), totalDuration: 0, sessions: [], notes: "", completedAt: null },
      ...current,
    ]);
    setEditorOpen(false);
    setNotice("Prayer goal created.");
  };

  const updateTopic = (topicId: string, draft: TopicDraft) => {
    setTopics((current) =>
      current.map((topic) => {
        if (topic.id !== topicId) return topic;
        const targetReached = !topic.completedAt &&
          draft.targetDuration !== null &&
          topic.totalDuration >= draft.targetDuration;
        return {
          ...topic,
          ...draft,
          completedAt: targetReached ? new Date().toISOString() : topic.completedAt,
        };
      }),
    );
    setEditingTopic(null);
    if (draft.targetDuration !== null) {
      const current = topics.find((topic) => topic.id === topicId);
      if (current && !current.completedAt && current.totalDuration >= draft.targetDuration) {
        setGoalView("completed");
        setNotice("Goal updated and marked complete because its new target is already reached.");
        return;
      }
    }
    setNotice("Goal updated.");
  };

  const saveSession = (topicId: string, duration: number, type: Session["type"]) => {
    if (!Number.isFinite(duration) || duration <= 0) return;
    setTopics((current) =>
      current.map((topic) =>
        topic.id === topicId
          ? (() => {
              const totalDuration = topic.totalDuration + duration;
              return {
              ...topic,
              totalDuration,
              sessions: [...topic.sessions, { id: uid(), date: new Date().toISOString(), duration, type }],
              completedAt: topic.completedAt ?? (
                topic.targetDuration && totalDuration >= topic.targetDuration
                  ? new Date().toISOString()
                  : null
              ),
            };
            })()
          : topic,
      ),
    );
  };

  const finishTimer = () => {
    if (!timer) return;
    const duration = timer.accumulatedMs +
      (timer.status === "running" && timer.startedAt !== null ? Date.now() - timer.startedAt : 0);
    saveSession(timer.topicId, duration, "timer");
    setTimer(null);
    setNotice("Session saved.");
  };

  const pauseTimer = () => {
    if (!timer || timer.status !== "running" || timer.startedAt === null) return;
    setTimer({ ...timer, accumulatedMs: timer.accumulatedMs + Date.now() - timer.startedAt, startedAt: null, status: "paused" });
    setNotice("Timer paused.");
  };

  const resumeTimer = () => {
    if (!timer || timer.status !== "paused") return;
    setNow(Date.now());
    setTimer({ ...timer, startedAt: Date.now(), status: "running" });
  };

  const exportData = () => {
    const blob = new Blob([JSON.stringify({ version: 3, exportedAt: new Date().toISOString(), name, topics }, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `prayer-cloud-${new Date().toISOString().slice(0, 10)}.json`;
    link.click();
    URL.revokeObjectURL(url);
    setNotice("Backup downloaded.");
  };

  const importData = async (file?: File) => {
    if (!file) return;
    try {
      const parsed = JSON.parse(await file.text());
      if (!Array.isArray(parsed.topics)) throw new Error("Invalid backup");
      setTopics(parsed.topics);
      if (typeof parsed.name === "string") setName(parsed.name.trim().slice(0, 60));
      setTimer(null);
      setNotice("Backup restored.");
    } catch {
      setNotice("That file is not a valid Prayer Cloud backup.");
    } finally {
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  const startGuide = () => {
    setEditorOpen(false);
    setEditingTopic(null);
    setAppearanceOpen(false);
    setAboutOpen(false);
    setProfileOpen(false);
    setManualTopic(null);
    setNotesTopic(null);
    setDeleteTopic(null);
    setDetailTopicId(null);
    setSummaryOpen(null);
    setGuideStep(0);
  };

  const closeGuide = () => {
    localStorage.setItem(GUIDE_KEY, "true");
    setGuideStep(null);
    setMenuOpen(false);
    setSummaryOpen(null);
    setEditorOpen(false);
  };

  const advanceGuide = () => {
    if (guideStep === null) return;
    const action = TOUR_STEPS[guideStep].action;
    if (action === "open-menu") setMenuOpen(true);
    if (guideStep === TOUR_STEPS.length - 1) closeGuide();
    else setGuideStep(guideStep + 1);
  };

  if (!ready) return <main className="loading"><div className="brand-mark"><Icon name="target"/></div><p>Opening Prayer Cloud…</p></main>;

  return (
    <main className="app-shell">
      <header className="topbar">
        <div className="header-left">
          <div className="menu-wrap" ref={menuRef}>
            <button className="icon-button" data-tour="menu-button" onClick={() => setMenuOpen((open) => !open)} aria-label="Open menu" aria-haspopup="menu" aria-expanded={menuOpen}>
              <Icon name="menu"/>
            </button>
            {menuOpen && <div className="app-menu" data-tour="app-menu" role="menu">
              <button role="menuitem" onClick={() => { setProfileOpen(true); setMenuOpen(false); }}><Icon name="user"/><span><strong>Your name</strong><small>{name || "Add your name"}</small></span></button>
              <button role="menuitem" onClick={() => { setAppearanceOpen(true); setMenuOpen(false); }}><Icon name="palette"/><span><strong>Appearance</strong><small>Colours and light mode</small></span></button>
              <button role="menuitem" data-tour="guide-menu-item" onClick={() => { setMenuOpen(false); startGuide(); }}><Icon name="guide"/><span><strong>App guide</strong><small>Take the tour again</small></span></button>
              <button role="menuitem" onClick={() => { setAboutOpen(true); setMenuOpen(false); }}><Icon name="info"/><span><strong>About Prayer Cloud</strong><small>Why this app was created</small></span></button>
              <button role="menuitem" onClick={() => { exportData(); setMenuOpen(false); }}><Icon name="download"/><span><strong>Download backup</strong><small>Save a copy of your data</small></span></button>
              <label role="menuitem"><span aria-hidden="true">↥</span><span><strong>Restore backup</strong><small>Import a saved copy</small></span><input ref={fileRef} type="file" accept="application/json" onChange={(e) => { importData(e.target.files?.[0]); setMenuOpen(false); }}/></label>
            </div>}
          </div>
          <button className="brand" onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })} aria-label="Prayer Cloud home">
            <span className="brand-mark"><Icon name="target"/></span>
            <span>Prayer Cloud</span>
          </button>
        </div>
        <div className="header-actions">
          <button className="primary compact" data-tour="new-goal" onClick={() => setEditorOpen(true)}><Icon name="plus"/> <span>New goal</span></button>
        </div>
      </header>

      <section className="dashboard-overview" aria-labelledby="dashboard-greeting">
        <div className="welcome-panel" data-tour="welcome">
          <time dateTime={new Date(greetingTime).toISOString()}>{formatDashboardDate(greetingTime)}</time>
          <div className="welcome-heading">
            <h1 id="dashboard-greeting">{timeGreeting(greetingTime)}{name ? `, ${name}` : ""}.</h1>
          </div>
          <p>{returningVisitor ? "Welcome back. Your prayer space is ready." : "Welcome to your private prayer space."}</p>
        </div>
        <div className="summary-grid" data-tour="summary" aria-label="Prayer summary">
          <button className="stat-card stat-card-featured stat-button" data-tour="all-time-card" onClick={() => setSummaryOpen("time")} aria-haspopup="dialog">
            <span>All-time prayer</span>
            <strong>{formatDuration(allTimePrayer)}</strong>
            <small>Time recorded · View breakdown</small>
            <span className="stat-arrow"><Icon name="chevron"/></span>
          </button>
          <article className="stat-card">
            <span>Prayer goals</span>
            <strong>{topics.length}</strong>
            <small>{activeTopics.length} active · {completedTopics.length} completed</small>
          </article>
          <button className="stat-card stat-button" data-tour="sessions-card" onClick={() => setSummaryOpen("sessions")} aria-haspopup="dialog">
            <span>Sessions</span>
            <strong>{sessionCount}</strong>
            <small>{sessionCount === 1 ? "Moment completed · View breakdown" : "Moments completed · View breakdown"}</small>
            <span className="stat-arrow"><Icon name="chevron"/></span>
          </button>
        </div>
      </section>

      {timer && activeTopic && (
        <section className="timer-card" aria-live="polite">
          <div>
            <p className="eyebrow">{timer.status === "paused" ? "Session paused" : "Session in progress"}</p>
            <h2>{activeTopic.title}</h2>
          </div>
          <output aria-label="Elapsed prayer time">{formatTimer(elapsed)}</output>
          <div className="timer-actions">
            <button className="ghost" onClick={() => setTimer(null)}>Discard</button>
            {timer.status === "running"
              ? <button className="ghost pause-button" onClick={pauseTimer}><Icon name="pause"/> Pause</button>
              : <button className="ghost pause-button" onClick={resumeTimer}><Icon name="play"/> Resume</button>}
            <button className="primary" onClick={finishTimer}><Icon name="stop"/> Finish & save</button>
          </div>
        </section>
      )}

      <section className="goals-section" data-tour="goals">
        <div className="section-heading">
          <div><p className="eyebrow">Your prayer cloud</p><h2>Prayer goals</h2></div>
          {topics.length > 0 && <button className="text-button" onClick={() => setEditorOpen(true)}>+ Add another</button>}
        </div>
        <div className="goal-tabs" data-tour="goal-tabs" role="tablist" aria-label="Prayer goal status">
            <button role="tab" aria-selected={goalView === "active"} className={goalView === "active" ? "selected" : ""} onClick={() => setGoalView("active")}>
              Active <span>{activeTopics.length}</span>
            </button>
            <button role="tab" aria-selected={goalView === "completed"} className={goalView === "completed" ? "selected" : ""} onClick={() => setGoalView("completed")}>
              Completed <span>{completedTopics.length}</span>
            </button>
        </div>

        {topics.length === 0 ? (
          <div className="empty-state">
            <span className="empty-icon"><Icon name="target"/></span>
            <h2>Start with one intention</h2>
            <p>Add a prayer goal, choose a target if you want one, and begin when you are ready.</p>
            <button className="primary" onClick={() => setEditorOpen(true)}><Icon name="plus"/> Create your first goal</button>
          </div>
        ) : (
          visibleTopics.length === 0 ? (
            <div className="filtered-empty">
              <span className="empty-icon"><Icon name={goalView === "completed" ? "check" : "target"}/></span>
              <h3>{goalView === "completed" ? "No completed goals yet" : "No active goals"}</h3>
              <p>{goalView === "completed" ? "Goals you mark as complete will appear here." : "Create a new goal or restore one from Completed."}</p>
            </div>
          ) : <div className="goal-grid">
            {visibleTopics.map((topic) => {
              const progress = topic.targetDuration ? Math.min(100, topic.totalDuration / topic.targetDuration * 100) : 0;
              return (
                <article className="goal-card" key={topic.id} style={{ "--accent": topic.color } as React.CSSProperties} onClick={() => setDetailTopicId(topic.id)} onKeyDown={(event) => {
                  if (event.key === "Enter" || event.key === " ") {
                    event.preventDefault();
                    setDetailTopicId(topic.id);
                  }
                }} tabIndex={0} aria-label={`View details for ${topic.title}`}>
                  <div className="goal-accent"/>
                  <div className="goal-header">
                    <div><h3>{topic.title}</h3>{topic.description && <p>{topic.description}</p>}</div>
                    <div className="card-actions" onClick={(event) => event.stopPropagation()}>
                      {!topic.completedAt && <button onClick={() => setNotesTopic(topic)} aria-label={`Open notes for ${topic.title}`} title="Notes"><Icon name="note"/></button>}
                      {!topic.completedAt && <button onClick={() => setManualTopic(topic)} aria-label={`Add manual time to ${topic.title}`} title="Add time"><Icon name="clock"/></button>}
                      <button className="complete-action" onClick={() => {
                        setTopics((current) => current.map((item) => item.id === topic.id ? { ...item, completedAt: item.completedAt ? null : new Date().toISOString() } : item));
                        setNotice(topic.completedAt ? "Goal moved back to Active." : "Goal marked complete.");
                      }} aria-label={topic.completedAt ? `Restore ${topic.title} to active goals` : `Mark ${topic.title} complete`} title={topic.completedAt ? "Restore to active" : "Mark complete"}><Icon name="check"/></button>
                    </div>
                  </div>
                  <div className="goal-meta"><strong>{formatDuration(topic.totalDuration)}</strong>{topic.targetDuration && <span>of {formatDuration(topic.targetDuration)}</span>}</div>
                  {topic.targetDuration && <div className="progress" aria-label={`${Math.round(progress)}% complete`}><span style={{ width: `${progress}%` }}/></div>}
                  {!topic.completedAt && <button className="start-button" onClick={(event) => {
                    event.stopPropagation();
                    const startedAt = Date.now();
                    setNow(startedAt);
                    setTimer({ topicId: topic.id, startedAt, accumulatedMs: 0, status: "running" });
                  }} disabled={Boolean(timer)}>
                    <Icon name="play"/> {timer ? "Finish the active session first" : "Start praying"}
                  </button>}
                  {topic.completedAt && <div className="completed-label"><Icon name="check"/> Completed</div>}
                  <span className="view-detail">View details <Icon name="chevron"/></span>
                </article>
              );
            })}
          </div>
        )}
      </section>

      <footer><span><Icon name="target"/> Prayer Cloud</span><p>Your data stays in this browser unless you export it.</p></footer>

      {editorOpen && <TopicModal onClose={() => setEditorOpen(false)} onSave={addTopic}/>}
      {editingTopic && <TopicModal topic={editingTopic} onClose={() => setEditingTopic(null)} onSave={(draft) => updateTopic(editingTopic.id, draft)}/>}
      {profileOpen && <ProfileModal name={name} onClose={() => setProfileOpen(false)} onSave={(nextName) => { setName(nextName); setProfileOpen(false); setNotice(nextName ? "Name saved." : "Name removed."); }}/>}
      {appearanceOpen && <AppearanceModal theme={theme} onClose={() => setAppearanceOpen(false)} onChange={setTheme}/>}
      {aboutOpen && <AboutModal onClose={() => setAboutOpen(false)}/>}
      {manualTopic && <ManualModal topic={manualTopic} onClose={() => setManualTopic(null)} onSave={(duration) => { saveSession(manualTopic.id, duration, "manual"); setManualTopic(null); setNotice("Manual session saved."); }}/>}
      {notesTopic && <NotesModal topic={topics.find((t) => t.id === notesTopic.id) ?? notesTopic} onClose={() => setNotesTopic(null)} onChange={(notes) => setTopics((current) => current.map((t) => t.id === notesTopic.id ? { ...t, notes } : t))}/>}
      {deleteTopic && <ConfirmModal title={`Delete “${deleteTopic.title}”?`} message="Its sessions and notes will also be deleted. This cannot be undone." onClose={() => setDeleteTopic(null)} onConfirm={() => { setTopics((current) => current.filter((t) => t.id !== deleteTopic.id)); if (timer?.topicId === deleteTopic.id) setTimer(null); setDeleteTopic(null); setNotice("Goal deleted."); }}/>}
      {detailTopic && <GoalDetailsModal topic={detailTopic} onClose={() => setDetailTopicId(null)} onEdit={() => { setDetailTopicId(null); setEditingTopic(detailTopic); }} onNotes={() => { setDetailTopicId(null); setNotesTopic(detailTopic); }} onManual={() => { setDetailTopicId(null); setManualTopic(detailTopic); }} onToggleComplete={() => {
        setTopics((current) => current.map((item) => item.id === detailTopic.id ? { ...item, completedAt: item.completedAt ? null : new Date().toISOString() } : item));
        setDetailTopicId(null);
        setNotice(detailTopic.completedAt ? "Goal moved back to Active." : "Goal marked complete.");
      }} onDelete={() => { setDetailTopicId(null); setDeleteTopic(detailTopic); }}/>}
      {summaryOpen && <SummaryModal mode={summaryOpen} topics={topics} onClose={() => setSummaryOpen(null)} onOpenGoal={(topicId) => { setSummaryOpen(null); setDetailTopicId(topicId); }}/>}
      {guideStep !== null && <TourGuide stepIndex={guideStep} onBack={() => setGuideStep((step) => step === null ? null : Math.max(0, step - 1))} onNext={advanceGuide} onClose={closeGuide}/>}
      {notice && <div className="toast" role="status" onAnimationEnd={() => setNotice("")}>{notice}</div>}
    </main>
  );
}

function TourDemo({ kind }: { kind: NonNullable<TourStep["demo"]> }) {
  if (kind === "goal-form") {
    return <aside className="tour-demo tour-demo-form" aria-label="Example goal form">
      <div className="tour-demo-label"><span>Demo preview</span><small>Nothing will be saved</small></div>
      <h3>Create a prayer goal</h3>
      <label>Goal name<input value="Family and loved ones" readOnly tabIndex={-1}/></label>
      <label>Description<textarea value="Pray for their health, direction and peace." readOnly tabIndex={-1}/></label>
      <div className="tour-demo-form-row">
        <label>Hours<input value="1" readOnly tabIndex={-1}/></label>
        <label>Minutes<input value="30" readOnly tabIndex={-1}/></label>
      </div>
      <div className="tour-demo-save">Create goal</div>
    </aside>;
  }

  if (kind === "goal-card") {
    return <aside className="tour-demo" aria-label="Example prayer goal">
      <div className="tour-demo-label"><span>Demo preview</span><small>Example only</small></div>
      <div className="tour-demo-tabs"><b>Active <span>1</span></b><span>Completed <i>1</i></span></div>
      <article className="tour-demo-goal">
        <div className="tour-demo-accent"/>
        <small>PRAYER GOAL</small>
        <h3>Family and loved ones</h3>
        <p>Pray for their health, direction and peace.</p>
        <div><strong>42m</strong><span> of 1h 30m</span></div>
        <div className="tour-demo-progress"><span/></div>
        <div className="tour-demo-save"><Icon name="play"/> Start praying</div>
      </article>
    </aside>;
  }

  const timeDemo = kind === "time";
  return <aside className="tour-demo" aria-label={timeDemo ? "Example prayer-time breakdown" : "Example session breakdown"}>
    <div className="tour-demo-label"><span>Demo preview</span><small>Example only</small></div>
    <h3>{timeDemo ? "Prayer time by goal" : "Sessions by goal"}</h3>
    <div className="tour-demo-total">
      <span>{timeDemo ? "All-time prayer" : "All sessions"}</span>
      <strong>{timeDemo ? "1h 12m" : "5"}</strong>
    </div>
    <div className="tour-demo-list">
      <div><i className="demo-dot demo-dot-one"/><span><b>Family and loved ones</b><small>Active</small></span><strong>{timeDemo ? "42m" : "3 sessions"}</strong><Icon name="chevron"/></div>
      <div><i className="demo-dot demo-dot-two"/><span><b>Exams and studies</b><small>Completed</small></span><strong>{timeDemo ? "30m" : "2 sessions"}</strong><Icon name="chevron"/></div>
    </div>
    <p className="tour-demo-hint">Selecting a goal opens its dates, minutes, notes and complete history.</p>
  </aside>;
}

function TourGuide({ stepIndex, onBack, onNext, onClose }: { stepIndex: number; onBack: () => void; onNext: () => void; onClose: () => void }) {
  const step = TOUR_STEPS[stepIndex];
  const [rect, setRect] = useState<DOMRect | null>(null);
  const [viewport, setViewport] = useState(() => ({
    width: typeof window === "undefined" ? 1024 : window.innerWidth,
    height: typeof window === "undefined" ? 768 : window.visualViewport?.height ?? window.innerHeight,
  }));
  const firstMeasure = useRef(true);

  useEffect(() => {
    firstMeasure.current = true;
    const measure = () => {
      const viewportHeight = window.visualViewport?.height ?? window.innerHeight;
      setViewport({ width: window.innerWidth, height: viewportHeight });
      const element = step.selector ? document.querySelector<HTMLElement>(step.selector) : null;
      if (element && firstMeasure.current) {
        firstMeasure.current = false;
        const isMobile = window.innerWidth <= 600;
        element.scrollIntoView({ behavior: "smooth", block: isMobile ? "start" : "center" });
        if (isMobile && !element.closest(".modal-layer")) {
          window.setTimeout(() => {
            const nextRect = element.getBoundingClientRect();
            window.scrollBy({ top: nextRect.top - 78, behavior: "smooth" });
          }, 260);
        }
      }
      window.requestAnimationFrame(() => setRect(element?.getBoundingClientRect() ?? null));
    };
    const first = window.setTimeout(measure, 80);
    const second = window.setTimeout(measure, 560);
    window.addEventListener("resize", measure);
    window.addEventListener("scroll", measure, true);
    window.visualViewport?.addEventListener("resize", measure);
    window.visualViewport?.addEventListener("scroll", measure);
    return () => {
      window.clearTimeout(first);
      window.clearTimeout(second);
      window.removeEventListener("resize", measure);
      window.removeEventListener("scroll", measure, true);
      window.visualViewport?.removeEventListener("resize", measure);
      window.visualViewport?.removeEventListener("scroll", measure);
    };
  }, [step]);

  useEffect(() => {
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
      if (event.key === "ArrowRight") onNext();
      if (event.key === "ArrowLeft" && stepIndex > 0) onBack();
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [onBack, onClose, onNext, stepIndex]);

  const mobile = viewport.width <= 600;
  const pad = mobile ? 5 : 8;
  const previewBottom = mobile ? Math.max(210, viewport.height * .55) : viewport.height - 8;
  const spotlightTop = rect ? Math.max(8, rect.top - pad) : 0;
  const spotlight = !step.demo && rect && spotlightTop < previewBottom - 24 ? {
    top: spotlightTop,
    left: Math.max(8, rect.left - pad),
    width: Math.min(viewport.width - 16, rect.width + pad * 2),
    height: Math.max(24, Math.min(
      rect.height + pad * 2,
      previewBottom - spotlightTop - 8,
    )),
  } : null;
  const cardStyle: React.CSSProperties | undefined = spotlight && !mobile
    ? (() => {
        const cardWidth = 360;
        const gap = 16;
        const targetRight = spotlight.left + spotlight.width;
        const fitsRight = targetRight + gap + cardWidth <= viewport.width - 16;
        const fitsLeft = spotlight.left - gap - cardWidth >= 16;
        if (fitsRight || fitsLeft) {
          return {
            left: fitsRight ? targetRight + gap : spotlight.left - gap - cardWidth,
            top: Math.max(16, Math.min(spotlight.top, viewport.height - 560)),
          };
        }
        return {
          left: Math.min(viewport.width - cardWidth - 16, Math.max(16, spotlight.left)),
          top: spotlight.top + spotlight.height + gap + 360 < viewport.height
            ? spotlight.top + spotlight.height + gap
            : 16,
        };
      })()
    : undefined;

  return <div className={`tour-layer${step.selector && !step.demo ? " tour-targeted" : ""}${step.demo ? " tour-has-demo" : ""}${mobile ? " tour-mobile" : ""}`} role="dialog" aria-modal="true" aria-labelledby="tour-title" aria-describedby="tour-copy">
    <div className="tour-blocker"/>
    {spotlight && <button className={`tour-spotlight${step.action ? " tour-spotlight-action" : ""}`} style={spotlight} onClick={step.action ? onNext : undefined} aria-label={step.action ? step.actionLabel : undefined} tabIndex={step.action ? 0 : -1}/>}
    {step.demo && <TourDemo kind={step.demo}/>}
    <section className={`tour-card${spotlight ? "" : " tour-card-centered"}${step.demo ? " tour-card-with-demo" : ""}`} style={cardStyle}>
      <div className="tour-scroll">
        <div className="tour-topline">
          <span><Icon name="guide"/> App guide</span>
          <button onClick={onClose} aria-label="Close guide"><Icon name="close"/></button>
        </div>
        <div className="tour-progress" aria-label={`Step ${stepIndex + 1} of ${TOUR_STEPS.length}`}>
          {TOUR_STEPS.map((_, index) => <span key={index} className={index <= stepIndex ? "reached" : ""}/>)}
        </div>
        <p className="tour-count">Step {stepIndex + 1} of {TOUR_STEPS.length}</p>
        <h2 id="tour-title">{step.title}</h2>
        <p id="tour-copy">{step.body}</p>
        {step.details && <ul className="tour-details">{step.details.map((detail) => <li key={detail}>{detail}</li>)}</ul>}
      </div>
      <div className="tour-actions">
        <div className="tour-actions-start">
          {stepIndex > 0 && <button className="ghost" onClick={onBack}>Back</button>}
          <button className="tour-skip" onClick={onClose}>Skip tutorial</button>
        </div>
        <button className="primary" onClick={onNext}>{step.actionLabel ?? (stepIndex === TOUR_STEPS.length - 1 ? "Finish" : "Next")}</button>
      </div>
    </section>
  </div>;
}

function formatSessionDate(date: string) {
  const value = new Date(date);
  if (Number.isNaN(value.getTime())) return "Unknown date";
  return new Intl.DateTimeFormat(undefined, {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(value);
}

function SummaryModal({ mode, topics, onClose, onOpenGoal }: { mode: "time" | "sessions"; topics: Topic[]; onClose: () => void; onOpenGoal: (id: string) => void }) {
  const total = mode === "time"
    ? topics.reduce((sum, topic) => sum + topic.totalDuration, 0)
    : topics.reduce((sum, topic) => sum + topic.sessions.length, 0);
  return <Modal title={mode === "time" ? "Prayer time by goal" : "Sessions by goal"} onClose={onClose} dataTour="summary-modal">
    <div className="summary-total">
      <span>{mode === "time" ? "All-time prayer" : "All sessions"}</span>
      <strong>{mode === "time" ? formatDuration(total) : total}</strong>
    </div>
    {topics.length ? <div className="breakdown-list">
      {[...topics].sort((a, b) => mode === "time" ? b.totalDuration - a.totalDuration : b.sessions.length - a.sessions.length).map((topic) => (
        <button key={topic.id} onClick={() => onOpenGoal(topic.id)}>
          <span className="goal-dot" style={{ background: topic.color }}/>
          <span><strong>{topic.title}</strong><small>{topic.completedAt ? "Completed" : "Active"}</small></span>
          <b>{mode === "time" ? formatDuration(topic.totalDuration) : `${topic.sessions.length} ${topic.sessions.length === 1 ? "session" : "sessions"}`}</b>
          <Icon name="chevron"/>
        </button>
      ))}
    </div> : <p className="modal-copy">Your goal breakdown will appear here after you create a prayer goal.</p>}
  </Modal>;
}

function GoalDetailsModal({ topic, onClose, onEdit, onNotes, onManual, onToggleComplete, onDelete }: { topic: Topic; onClose: () => void; onEdit: () => void; onNotes: () => void; onManual: () => void; onToggleComplete: () => void; onDelete: () => void }) {
  const progress = topic.targetDuration ? Math.min(100, topic.totalDuration / topic.targetDuration * 100) : null;
  const sessions = [...topic.sessions].sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
  return <Modal title={topic.title} onClose={onClose}>
    <div className="detail-status">
      <span className="goal-dot large" style={{ background: topic.color }}/>
      <span>{topic.completedAt ? "Completed goal" : "Active goal"}</span>
    </div>
    {topic.description && <p className="detail-description">{topic.description}</p>}
    <div className="detail-stats">
      <div><span>Total prayed</span><strong>{formatDuration(topic.totalDuration)}</strong></div>
      <div><span>Sessions</span><strong>{topic.sessions.length}</strong></div>
      <div><span>Target</span><strong>{topic.targetDuration ? formatDuration(topic.targetDuration) : "None"}</strong></div>
    </div>
    {progress !== null && <div className="detail-progress">
      <div><span>Target progress</span><strong>{Math.round(progress)}%</strong></div>
      <div className="progress" aria-label={`${Math.round(progress)}% complete`} style={{ "--accent": topic.color } as React.CSSProperties}><span style={{ width: `${progress}%` }}/></div>
    </div>}
    <div className="detail-actions">
      <button className="ghost" onClick={onEdit}><Icon name="edit"/> Edit goal</button>
      {!topic.completedAt && <button className="ghost" onClick={onManual}><Icon name="clock"/> Add time</button>}
      <button className="ghost" onClick={onNotes}><Icon name="note"/> Notes</button>
      <button className="ghost" onClick={onToggleComplete}><Icon name="check"/> {topic.completedAt ? "Restore goal" : "Complete goal"}</button>
    </div>
    <div className="session-heading"><h3>Session history</h3><span>{sessions.length}</span></div>
    {sessions.length ? <ol className="session-list">
      {sessions.map((session) => <li key={session.id}>
        <span className="session-icon"><Icon name={session.type === "timer" ? "clock" : "plus"}/></span>
        <span><strong>{formatDuration(session.duration)}</strong><small>{formatSessionDate(session.date)}</small></span>
        <em>{session.type === "timer" ? "Timer" : "Manual"}</em>
      </li>)}
    </ol> : <div className="no-sessions"><Icon name="sessions"/><p>No sessions recorded for this goal yet.</p></div>}
    <button className="delete-link" onClick={onDelete}><Icon name="trash"/> Delete goal</button>
  </Modal>;
}

function Modal({ title, children, onClose, dataTour }: { title: string; children: React.ReactNode; onClose: () => void; dataTour?: string }) {
  useEffect(() => {
    const key = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [onClose]);
  return <div className="modal-layer" role="presentation" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
    <section className="modal" data-tour={dataTour} role="dialog" aria-modal="true" aria-labelledby="modal-title">
      <div className="modal-header"><h2 id="modal-title">{title}</h2><button className="icon-button" onClick={onClose} aria-label="Close"><Icon name="close"/></button></div>
      {children}
    </section>
  </div>;
}

function ProfileModal({ name, onClose, onSave }: { name: string; onClose: () => void; onSave: (name: string) => void }) {
  const [draft, setDraft] = useState(name);
  return <Modal title="Your name" onClose={onClose}>
    <form onSubmit={(event) => { event.preventDefault(); onSave(draft.trim()); }}>
      <label>Name<input autoFocus maxLength={60} value={draft} onChange={(event) => setDraft(event.target.value)} placeholder="What should Prayer Cloud call you?"/></label>
      <p className="save-hint">Your name stays on this device and can be changed anytime.</p>
      <button className="primary full" type="submit">Save name</button>
    </form>
  </Modal>;
}

function AboutModal({ onClose }: { onClose: () => void }) {
  return <Modal title="About Prayer Cloud" onClose={onClose}>
    <div className="about-message" aria-label="Why Prayer Cloud was created">
      <div className="about-symbol" aria-hidden="true">
        <span className="about-orbit"/>
        <span className="brand-mark"><Icon name="target"/></span>
      </div>
      <div className="about-copy">
        <p>I wanted a way to track my prayers effectively but I simply couldn&apos;t find one that worked for me.</p>
        <span className="about-divider" aria-hidden="true"/>
        <p>So, I decided to create this one, a simple, quiet place to focus on what matters most.</p>
      </div>
    </div>
    <button className="primary full" onClick={onClose}>Done</button>
  </Modal>;
}

function TopicModal({ topic, onClose, onSave }: { topic?: Topic; onClose: () => void; onSave: (topic: TopicDraft) => void }) {
  const targetMinutes = topic?.targetDuration ? Math.floor(topic.targetDuration / 60000) : 0;
  const [title, setTitle] = useState(topic?.title ?? "");
  const [description, setDescription] = useState(topic?.description ?? "");
  const [color, setColor] = useState(topic?.color ?? COLORS[0]);
  const [hours, setHours] = useState(targetMinutes ? String(Math.floor(targetMinutes / 60)) : "");
  const [minutes, setMinutes] = useState(targetMinutes ? String(targetMinutes % 60) : "");
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const h = Math.max(0, Number(hours) || 0);
    const m = Math.max(0, Number(minutes) || 0);
    onSave({ title: title.trim(), description: description.trim(), color, targetDuration: h || m ? (h * 60 + m) * 60000 : null });
  };
  return <Modal title={topic ? "Edit prayer goal" : "Create a prayer goal"} onClose={onClose} dataTour={topic ? undefined : "goal-editor"}><form onSubmit={submit}>
    <label>Goal name<input autoFocus required maxLength={80} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Family, health, direction…"/></label>
    <label>What are you praying for?<textarea rows={3} maxLength={500} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Add a short, private description"/></label>
    <fieldset><legend>Colour</legend><div className="color-picker">{COLORS.map((item) => <button type="button" key={item} className={color === item ? "selected" : ""} style={{ background: item }} onClick={() => setColor(item)} aria-label={`Choose ${item}`} aria-pressed={color === item}/>)}</div></fieldset>
    <fieldset><legend>Optional time target</legend><div className="time-inputs"><label>Hours<input min="0" max="999" inputMode="numeric" type="number" value={hours} onChange={(e) => setHours(e.target.value)}/></label><label>Minutes<input min="0" max="59" inputMode="numeric" type="number" value={minutes} onChange={(e) => setMinutes(e.target.value)}/></label></div></fieldset>
    {topic && <p className="edit-preserve-note">Your prayer sessions, total time, and notes will stay unchanged.</p>}
    <button className="primary full" disabled={!title.trim()}>{topic ? "Save changes" : "Create goal"}</button>
  </form></Modal>;
}

function ManualModal({ topic, onClose, onSave }: { topic: Topic; onClose: () => void; onSave: (duration: number) => void }) {
  const [hours, setHours] = useState("");
  const [minutes, setMinutes] = useState("");
  const duration = (Math.max(0, Number(hours) || 0) * 60 + Math.max(0, Number(minutes) || 0)) * 60000;
  return <Modal title={`Add time to ${topic.title}`} onClose={onClose}><div className="time-inputs"><label>Hours<input autoFocus min="0" max="999" type="number" inputMode="numeric" value={hours} onChange={(e) => setHours(e.target.value)}/></label><label>Minutes<input min="0" max="59" type="number" inputMode="numeric" value={minutes} onChange={(e) => setMinutes(e.target.value)}/></label></div><button className="primary full" disabled={!duration} onClick={() => onSave(duration)}>Save time</button></Modal>;
}

function NotesModal({ topic, onClose, onChange }: { topic: Topic; onClose: () => void; onChange: (notes: string) => void }) {
  return <Modal title={`${topic.title} notes`} onClose={onClose}><label>Private journal<textarea autoFocus className="notes-area" rows={10} value={topic.notes} onChange={(e) => onChange(e.target.value)} placeholder="Write a reflection, prayer point, or verse reference…"/></label><p className="save-hint">Saved automatically on this device.</p><button className="primary full" onClick={onClose}>Done</button></Modal>;
}

function AppearanceModal({ theme, onClose, onChange }: { theme: ThemeSettings; onClose: () => void; onChange: (theme: ThemeSettings) => void }) {
  return <Modal title="Change appearance" onClose={onClose}>
    <fieldset className="mode-picker">
      <legend>Brightness</legend>
      <div>
        <button className={theme.mode === "dark" ? "selected" : ""} onClick={() => onChange({ ...theme, mode: "dark" })}><Icon name="moon"/> Dark</button>
        <button className={theme.mode === "light" ? "selected" : ""} onClick={() => onChange({ ...theme, mode: "light" })}><Icon name="sun"/> Light</button>
      </div>
    </fieldset>
    <fieldset className="palette-picker">
      <legend>Colour pairs</legend>
      <div className="palette-grid">
        {PALETTES.map((palette, index) => {
          const selected = theme.primary === palette.primary && theme.secondary === palette.secondary;
          return <button type="button" key={`${palette.primary}-${palette.secondary}`} className={selected ? "selected" : ""} onClick={() => onChange({ ...theme, primary: palette.primary, secondary: palette.secondary })} aria-label={`Choose colour combination ${index + 1}`} aria-pressed={selected}>
            <span className="palette-swatch" style={{ background: `linear-gradient(135deg, ${palette.primary}, ${palette.secondary})` }}/>
          </button>;
        })}
      </div>
    </fieldset>
    <fieldset className="custom-colours">
      <legend>Make your own</legend>
      <div>
        <label>Primary colour<input type="color" value={theme.primary} onChange={(e) => onChange({ ...theme, primary: e.target.value })}/></label>
        <label>Second colour<input type="color" value={theme.secondary} onChange={(e) => onChange({ ...theme, secondary: e.target.value })}/></label>
      </div>
    </fieldset>
    <p className="save-hint">Your theme is saved automatically on this device.</p>
    <button className="primary full" onClick={onClose}>Done</button>
  </Modal>;
}

function ConfirmModal({ title, message, onClose, onConfirm }: { title: string; message: string; onClose: () => void; onConfirm: () => void }) {
  return <Modal title={title} onClose={onClose}><p className="modal-copy">{message}</p><div className="confirm-actions"><button className="ghost" onClick={onClose}>Cancel</button><button className="danger-button" onClick={onConfirm}>Delete goal</button></div></Modal>;
}
