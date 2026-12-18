import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import {
  ArrowDownToLine,
  ArrowRight,
  ArrowUpRight,
  AudioLines,
  Brain,
  CalendarDays,
  Check,
  CheckCircle2,
  ChevronRight,
  Circle,
  FileText,
  History,
  Layers3,
  LayoutDashboard,
  LoaderCircle,
  MapPin,
  MessageSquare,
  Plus,
  Search,
  Settings2,
  ShieldCheck,
  Sparkles,
  Target,
  Users,
  Video,
  X,
  AlertCircle,
  LogOut,
  Trash2,
} from 'lucide-react';
import './styles.css';
import { AuthPage, HiveMark } from './AuthPage.jsx';
import { RichText } from './RichText.jsx';
import { fetchWithTimeout, readJson, SERVER_WAKING } from './http.js';

const nav = [
  ['Overview', LayoutDashboard],
  ['Meetings', CalendarDays],
  ['People & memory', Users],
  ['Follow-ups', CheckCircle2],
  ['Memory lab', Brain],
];
const NoticeContext = createContext(null);
const dateKey = (d) =>
  new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date(d));
const dateLabel = (d) =>
  new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    month: 'short',
    day: 'numeric',
  }).format(new Date(d));
const timeLabel = (d) =>
  new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    hour: 'numeric',
    minute: '2-digit',
  }).format(new Date(d));
const overdue = (a) => a.status === 'open' && a.due < dateKey(new Date());
const initials = (n) =>
  n
    .split(' ')
    .map((p) => p[0])
    .slice(0, 2)
    .join('');
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
const providerLabel = (p) => (p === 'hindsight' ? 'Hindsight AI' : 'No memory');
// Briefs and memory answers can take a while; allow up to 3 minutes.
const fetchOrExplain = (url, options) => fetchWithTimeout(url, options, 180000);
async function api(url, body, method = 'POST') {
  const res = await fetchOrExplain(
    `/api/${url}`,
    body === undefined
      ? {}
      : { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) },
  );
  const data = await readJson(res);
  // An expired or missing session returns the user to the sign-in page.
  if (res.status === 401) window.dispatchEvent(new Event('hivemind:signed-out'));
  if (!res.ok) throw new Error(data.error || 'Something went wrong');
  return data;
}
function Avatar({ contact, small = false }) {
  return (
    <span className={`avatar ${contact.color} ${small ? 'small' : ''}`}>
      {initials(contact.name)}
    </span>
  );
}
function Button({ children, variant = 'primary', className = '', ...props }) {
  return (
    <button className={`button ${variant} ${className}`} {...props}>
      {children}
    </button>
  );
}
function Tag({ children, tone = '' }) {
  return <span className={`tag ${tone}`}>{children}</span>;
}
function Empty({ title, children }) {
  return (
    <div className="empty">
      <Layers3 size={30} />
      <h3>{title}</h3>
      <p>{children}</p>
    </div>
  );
}
function Modal({ title, onClose, children, wide = false }) {
  const ref = useRef();
  const notice = useContext(NoticeContext);
  useEffect(() => {
    ref.current.showModal();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-label={title}
      className={wide ? 'modal wide' : 'modal'}
      onCancel={onClose}
      onClick={(e) => {
        if (e.target === ref.current) onClose();
      }}
    >
      <div className="modal-inner">
        <header className="modal-head">
          <div>
            <span className="eyebrow">HIVEMIND WORKSPACE</span>
            <h2>{title}</h2>
          </div>
          <button className="icon-button" aria-label="Close dialog" onClick={onClose}>
            <X />
          </button>
        </header>
        {notice?.error && (
          <div role="alert" className="notice error">
            <AlertCircle size={17} />
            <span>{notice.text}</span>
          </div>
        )}
        {children}
      </div>
    </dialog>
  );
}
function OrbitalArt() {
  return (
    <div className="orbital" aria-hidden="true">
      <div className="orbit orbit-one" />
      <div className="orbit orbit-two" />
      <div className="orbit orbit-three" />
      <div className="orbit-core">
        <AudioLines size={45} />
      </div>
      <span className="orbit-chip chip-one">
        <History size={15} /> Past conversations
      </span>
      <span className="orbit-chip chip-two">
        <CheckCircle2 size={15} /> Every commitment
      </span>
      <span className="orbit-dot dot-one" />
      <span className="orbit-dot dot-two" />
      <Sparkles className="orbit-star" size={26} />
    </div>
  );
}

function App({ user, onSignOut }) {
  const [data, setData] = useState(null);
  const [page, setPage] = useState('Overview');
  const [modal, setModal] = useState(null);
  const [selectedContact, setSelectedContact] = useState('');
  const [search, setSearch] = useState('');
  const [busy, setBusy] = useState('');
  const [notice, setNotice] = useState(null);
  const [brief, setBrief] = useState(null);
  const [comparison, setComparison] = useState(null);
  const [answer, setAnswer] = useState(null);
  const [showCompleted, setShowCompleted] = useState(false);
  const [meetingFilter, setMeetingFilter] = useState('Upcoming');
  async function refresh() {
    setData(await api('workspace'));
  }
  useEffect(() => {
    refresh().catch((e) => setNotice({ error: true, text: e.message }));
  }, []);
  useEffect(() => {
    if (!notice || notice.error) return;
    const t = setTimeout(() => setNotice(null), 5500);
    return () => clearTimeout(t);
  }, [notice]);
  async function run(key, task) {
    if (busy) return;
    setBusy(key);
    setNotice(null);
    try {
      await task();
    } catch (e) {
      setNotice({ error: true, text: e.message });
    } finally {
      setBusy('');
    }
  }
  function go(p) {
    setPage(p);
    setSearch('');
    setAnswer(null);
  }
  async function prepare(m) {
    await run(`brief-${m.id}`, async () => {
      const result = await api('briefs', { meetingId: m.id, useMemory: true });
      setBrief(result);
      setModal({ type: 'brief', meeting: m });
      await refresh();
    });
  }
  async function toggleAction(a) {
    await run(a.id, async () => {
      const result = await api(
        `actions/${a.id}`,
        { status: a.status === 'done' ? 'open' : 'done' },
        'PATCH',
      );
      await refresh();
      if (result.sync?.warning) setNotice({ error: true, text: result.sync.warning });
    });
  }
  // Meetings and notes belong to a person, so a new workspace adds one first.
  function needsPerson(next) {
    if (data.contacts.length) return setModal(next);
    setNotice({ text: 'Add a person first. Meetings and notes are always with someone.' });
    setModal({ type: 'contact' });
  }
  function openContact(id) {
    setSelectedContact(id);
    setAnswer(null);
    setSearch('');
    setPage('People & memory');
  }
  function downloadBrief() {
    const m = data.meetings.find((m) => m.id === brief.meetingId);
    const text = `# ${m.title}\n\nGenerated: ${new Date(brief.createdAt).toISOString()}\nMode: ${providerLabel(brief.provider)}\n\n${brief.summary}\n\n## Talking points\n${brief.talkingPoints.map((x) => `- ${x}`).join('\n')}\n\n## Questions\n${brief.questions.map((x) => `- ${x}`).join('\n')}\n\n## Watchouts\n${brief.watchouts.map((x) => `- ${x}`).join('\n')}\n\n## Preparation style\n${brief.approach}\n\n## Source notes\n${brief.sources.map((s) => `- ${s.title} (${dateLabel(s.date)}): ${s.text}`).join('\n')}\n\n## Memories recalled by Hindsight\n${brief.recalled.map((r) => `- ${r.text}`).join('\n')}`;
    const url = URL.createObjectURL(new Blob([text], { type: 'text/markdown' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = 'hivemind-meeting-brief.md';
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  if (!data)
    return (
      <div className="loading-screen">
        <div className="brand-mark">
          b<span>·</span>
        </div>
        <h2>Getting your workspace ready</h2>
        {notice ? (
          <>
            <p role="alert">{notice.text}</p>
            <Button
              onClick={() => refresh().catch((e) => setNotice({ error: true, text: e.message }))}
            >
              Retry connection
            </Button>
          </>
        ) : (
          <LoaderCircle className="spin" />
        )}
      </div>
    );
  const getContact = (id) => data.contacts.find((c) => c.id === id);
  const today = dateKey(new Date());
  const scheduled = data.meetings
    .filter((m) => m.status === 'scheduled')
    .sort((a, b) => a.date.localeCompare(b.date));
  const todays = scheduled.filter((m) => dateKey(m.date) === today);
  const activeContact = getContact(selectedContact) || data.contacts[0];
  const contactNotes = data.notes
    .filter((n) => n.contactId === activeContact?.id)
    .sort((a, b) => b.date.localeCompare(a.date));
  const contactActions = data.actions.filter((a) => a.contactId === activeContact?.id);
  const openActions = data.actions
    .filter((a) => a.status === 'open')
    .sort((a, b) => a.due.localeCompare(b.due));
  const latestNotes = [...data.notes].sort((a, b) => b.date.localeCompare(a.date));
  const match = (text) => text.toLowerCase().includes(search.toLowerCase());
  const contactOptions = data.contacts.map((c) => (
    <option key={c.id} value={c.id}>
      {c.name} · {c.company}
    </option>
  ));

  function MeetingRow({ meeting: m, index = 0 }) {
    const c = getContact(m.contactId);
    const notesCount = data.notes.filter((n) => n.contactId === c.id).length;
    const existing = [...data.briefs].reverse().find((b) => b.meetingId === m.id && b.useMemory);
    return (
      <div className={`meeting-row ${index === 0 ? 'first' : ''}`}>
        <div className="meeting-time">
          <strong>{timeLabel(m.date)}</strong>
          <span>{m.duration} min</span>
        </div>
        <div className="meeting-accent" />
        <Avatar contact={c} />
        <div className="meeting-info">
          <h3>{m.title}</h3>
          <p>
            {c.name}
            <span>·</span>
            {m.location === 'In person' ? <MapPin size={12} /> : <Video size={13} />} {m.location}
          </p>
          <div className="meeting-memory">
            <Brain size={12} />
            {notesCount} saved interaction{notesCount !== 1 ? 's' : ''}
            {existing && <span className="ready-dot">Brief saved</span>}
          </div>
        </div>
        <Button
          variant={index === 0 ? 'primary' : 'secondary'}
          disabled={!!busy}
          onClick={() => prepare(m)}
        >
          {busy === `brief-${m.id}` ? (
            <LoaderCircle size={15} className="spin" />
          ) : (
            <Sparkles size={15} />
          )}
          <span>{existing ? 'Refresh brief' : 'Prepare me'}</span>
        </Button>
      </div>
    );
  }
  function ActionRow({ action: a, compact = false }) {
    const c = getContact(a.contactId);
    return (
      <div className={`action-row ${a.status === 'done' ? 'done' : ''}`}>
        <button
          className="check-button"
          aria-label={`${a.status === 'done' ? 'Reopen' : 'Complete'} ${a.title}`}
          disabled={!!busy}
          onClick={() => toggleAction(a)}
        >
          {busy === a.id ? (
            <LoaderCircle size={19} className="spin" />
          ) : a.status === 'done' ? (
            <CheckCircle2 size={20} />
          ) : (
            <Circle size={20} />
          )}
        </button>
        <div className="action-info">
          <strong>{a.title}</strong>
          <p>
            <button className="text-button" onClick={() => openContact(c.id)}>
              {c.name}
            </button>
            <span>·</span>
            {a.owner}
          </p>
        </div>
        {!compact && <span className="company-label">{c.company}</span>}
        <Tag tone={a.status === 'done' ? 'green' : overdue(a) ? 'red' : ''}>
          {a.status === 'done'
            ? 'Completed'
            : overdue(a)
              ? 'Overdue'
              : a.due === today
                ? 'Today'
                : dateLabel(`${a.due}T12:00:00+05:30`)}
        </Tag>
      </div>
    );
  }

  return (
    <NoticeContext.Provider value={notice}>
      <div className="app-shell">
        <aside className="sidebar">
          <a
            className="brand"
            href="#"
            onClick={(e) => {
              e.preventDefault();
              go('Overview');
            }}
          >
            <span className="brand-mark">
              <HiveMark />
            </span>
            <span>
              HiveMind<span className="brand-period">.</span>
            </span>
          </a>
          <div className="workspace-picker">
            <span className="workspace-icon">
              <Layers3 size={17} />
            </span>
            <div>
              <strong>My workspace</strong>
              <span>Personal workspace</span>
            </div>
            <span className="workspace-chevron">⌄</span>
          </div>
          <span className="nav-label">WORKSPACE</span>
          <nav>
            {nav.map(([label, Icon]) => (
              <button
                key={label}
                className={`nav-item ${page === label ? 'active' : ''}`}
                onClick={() => go(label)}
              >
                <Icon size={19} />
                <span>{label}</span>
                {label === 'Follow-ups' && <span className="nav-count">{openActions.length}</span>}
                {label === 'Memory lab' && <span className="tiny-label">NEW</span>}
              </button>
            ))}
          </nav>
          <div className="sidebar-bottom">
            <div className="memory-card">
              <span className="memory-card-icon">
                <Brain size={21} />
              </span>
              <strong>
                A little more context.
                <br />A much better conversation.
              </strong>
              <p>Your memory grows with every meeting.</p>
              <button onClick={() => go('Memory lab')}>
                See memory in action <ArrowUpRight size={15} />
              </button>
            </div>
            <button
              className={`nav-item ${page === 'Settings' ? 'active' : ''}`}
              onClick={() => go('Settings')}
            >
              <Settings2 size={19} />
              Settings & preferences
            </button>
            <div className="profile">
              <span className="profile-avatar">{initials(user.name)}</span>
              <div>
                <strong>{user.name}</strong>
                <span title={user.email}>{user.email}</span>
              </div>
              <button className="icon-button sign-out" aria-label="Sign out" onClick={onSignOut}>
                <LogOut size={16} />
              </button>
            </div>
          </div>
        </aside>
        <div className="main-shell">
          <header className="topbar">
            <div className="breadcrumb">
              Workspace <ChevronRight size={14} />
              <strong>{page}</strong>
            </div>
            <div className="topbar-right">
              <span className={`connection ${data.integration.configured ? 'live' : ''}`}>
                <span />
                {data.integration.configured ? 'Hindsight configured' : 'Hindsight not connected'}
              </span>
              <button
                className="icon-button"
                onClick={() => go('Settings')}
                aria-label="Open settings"
              >
                <Settings2 size={18} />
              </button>
              <span className="top-avatar" title={user.email}>
                {initials(user.name)}
              </span>
            </div>
          </header>
          <main>
            {notice && (
              <div
                role={notice.error ? 'alert' : 'status'}
                className={`notice ${notice.error ? 'error' : ''}`}
              >
                {notice.error ? <AlertCircle size={18} /> : <CheckCircle2 size={18} />}
                <span>{notice.text}</span>
                <button
                  aria-label="Dismiss notification"
                  className="icon-button"
                  onClick={() => setNotice(null)}
                >
                  <X size={16} />
                </button>
              </div>
            )}
            <div className="page-heading">
              <div>
                <div className="eyebrow">
                  {page === 'Overview'
                    ? new Intl.DateTimeFormat('en-IN', {
                        timeZone: 'Asia/Kolkata',
                        weekday: 'long',
                        month: 'long',
                        day: 'numeric',
                      })
                        .format(new Date())
                        .toUpperCase()
                    : 'YOUR MEETING COMPANION'}
                </div>
                <h1>
                  {page === 'Overview'
                    ? `A little context goes a long way.`
                    : page === 'Meetings'
                      ? 'Good meetings start here.'
                      : page === 'People & memory'
                        ? 'Every conversation, connected.'
                        : page === 'Follow-ups'
                          ? 'Keep your word. Close the loop.'
                          : page === 'Memory lab'
                            ? 'See the difference memory makes.'
                            : 'Make HiveMind your own.'}
                </h1>
                <p>
                  {page === 'Overview'
                    ? `Welcome back, ${data.preferences.name}. Let’s make your next conversation count.`
                    : page === 'Meetings'
                      ? 'Your upcoming conversations, with everything you need to walk in prepared.'
                      : page === 'People & memory'
                        ? 'The people you meet. The details you don’t want to forget.'
                        : page === 'Follow-ups'
                          ? 'Promises and next steps, remembered across every conversation.'
                          : page === 'Memory lab'
                            ? 'The same meeting. With and without the context of your past interactions.'
                            : 'Set your preparation style and connect your persistent AI memory.'}
                </p>
              </div>
              {page !== 'Settings' && page !== 'Memory lab' && (
                <Button
                  onClick={() =>
                    page === 'People & memory'
                      ? setModal({ type: 'contact' })
                      : needsPerson({ type: 'meeting' })
                  }
                >
                  <Plus size={17} />
                  {page === 'People & memory' ? 'Add person' : 'New meeting'}
                </Button>
              )}
            </div>

            {page === 'Overview' && (
              <>
                <section className="hero">
                  <div className="hero-copy">
                    <span className="hero-label">
                      <span /> YOUR NEXT CONVERSATION, IN CONTEXT
                    </span>
                    <h2>
                      Walk in prepared.
                      <br />
                      Pick up where you left off.
                    </h2>
                    <p>
                      The details fade. The relationship shouldn’t.
                      <br />
                      Turn past conversations into your next great meeting.
                    </p>
                    <Button
                      variant="cream"
                      disabled={!!busy || !scheduled.length}
                      onClick={() => prepare(todays[0] || scheduled[0])}
                    >
                      {busy.startsWith('brief') ? (
                        <LoaderCircle size={16} className="spin" />
                      ) : (
                        <Sparkles size={16} />
                      )}
                      Prepare for my next meeting
                      <ArrowRight size={16} />
                    </Button>
                  </div>
                  <OrbitalArt />
                </section>
                <section className="stats-grid">
                  {[
                    [
                      CalendarDays,
                      todays.length,
                      'Meetings today',
                      'Let’s make them count',
                      'green',
                    ],
                    [
                      Brain,
                      data.stats.memories,
                      'Saved interactions',
                      'Context that stays with you',
                      'purple',
                    ],
                    [
                      CheckCircle2,
                      data.stats.openActions,
                      'Open follow-ups',
                      `${data.stats.overdue} need your attention`,
                      'orange',
                    ],
                    [
                      Users,
                      data.contacts.length,
                      'People in your circle',
                      'Relationships, remembered',
                      'blue',
                    ],
                  ].map(([Icon, value, label, sub, color]) => (
                    <div className="stat-card" key={label}>
                      <span className={`stat-icon ${color}`}>
                        <Icon size={19} />
                      </span>
                      <div className="stat-value">
                        {value}
                        <span>{label}</span>
                      </div>
                      <p>{sub}</p>
                    </div>
                  ))}
                </section>
                <div className="dashboard-grid">
                  <div className="dashboard-main">
                    <section className="panel meetings-panel">
                      <div className="section-title">
                        <h2>
                          On your agenda <span className="count-pill">{todays.length}</span>
                        </h2>
                        <button className="text-link" onClick={() => go('Meetings')}>
                          All meetings <ArrowRight size={14} />
                        </button>
                      </div>
                      <div className="section-subtitle">
                        TODAY <span>·</span> ALL TIMES IN IST
                      </div>
                      {todays.length ? (
                        todays.map((m, i) => <MeetingRow key={m.id} meeting={m} index={i} />)
                      ) : (
                        <Empty title="A little breathing room">
                          No meetings today. Schedule a conversation to start preparing.
                        </Empty>
                      )}
                    </section>
                    <section className="panel follow-panel">
                      <div className="section-title">
                        <h2>Keep the conversation moving</h2>
                        <button className="text-link" onClick={() => go('Follow-ups')}>
                          View all <ArrowRight size={14} />
                        </button>
                      </div>
                      {openActions.slice(0, 3).map((a) => (
                        <ActionRow key={a.id} action={a} compact />
                      ))}
                      {!openActions.length && (
                        <Empty title="All caught up">Your commitments are complete.</Empty>
                      )}
                    </section>
                  </div>
                  <aside className="dashboard-aside">
                    <section className="insight-card">
                      <div className="insight-heading">
                        <span>
                          <Sparkles size={17} />
                        </span>
                        <span>A LITTLE HEADS-UP</span>
                      </div>
                      {openActions.find(overdue) ? (
                        <>
                          <h3>
                            A promise worth
                            <br />
                            remembering.
                          </h3>
                          <p>
                            You have an overdue commitment to{' '}
                            <strong>
                              {getContact(openActions.find(overdue).contactId).name.split(' ')[0]}
                            </strong>
                            . Close the loop before your next conversation.
                          </p>
                          <div className="insight-quote">
                            <span>“</span>
                            {openActions.find(overdue).title}
                          </div>
                          <button className="text-link" onClick={() => go('Follow-ups')}>
                            Review the follow-up <ArrowRight size={15} />
                          </button>
                        </>
                      ) : (
                        <>
                          <h3>
                            You’re keeping
                            <br />
                            things moving.
                          </h3>
                          <p>
                            No overdue commitments. Add meeting notes to keep your next conversation
                            in context.
                          </p>
                          <button
                            className="text-link"
                            onClick={() =>
                              needsPerson({ type: 'note', contactId: activeContact?.id })
                            }
                          >
                            Add a conversation <Plus size={15} />
                          </button>
                        </>
                      )}
                    </section>
                    <section className="panel recent-panel">
                      <div className="section-title">
                        <h2>Fresh in memory</h2>
                        <History size={16} />
                      </div>
                      {latestNotes.slice(0, 3).map((n) => {
                        const c = getContact(n.contactId);
                        return (
                          <button
                            className="recent-note"
                            key={n.id}
                            onClick={() => openContact(c.id)}
                          >
                            <span className={`note-dot ${c.color}`} />
                            <div>
                              <strong>{n.title}</strong>
                              <p>
                                {c.company} <span>·</span> {dateLabel(n.date)}
                              </p>
                            </div>
                            <ChevronRight size={14} />
                          </button>
                        );
                      })}
                      <div className="memory-footer">
                        <ShieldCheck size={14} />
                        {data.integration.configured && !data.integration.pending
                          ? 'Remembered with Hindsight.'
                          : 'Saved. Not all records are in Hindsight yet.'}
                      </div>
                    </section>
                  </aside>
                </div>
                <footer className="page-footer">
                  <span className="mini-brand">HiveMind.</span>
                  <span>Less catching up. More moving forward.</span>
                  <span>Built for HackwithHyderabad 4.0</span>
                </footer>
              </>
            )}

            {page === 'Meetings' && (
              <section className="panel">
                <div className="list-toolbar">
                  <div className="tabs">
                    {['Upcoming', 'Completed', 'All'].map((t) => (
                      <button
                        key={t}
                        className={meetingFilter === t ? 'selected' : ''}
                        onClick={() => setMeetingFilter(t)}
                      >
                        {t}
                      </button>
                    ))}
                  </div>
                  <label className="search-field">
                    <Search size={16} />
                    <input
                      aria-label="Search meetings"
                      placeholder="Find a meeting…"
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                    />
                  </label>
                </div>
                {(() => {
                  const meetings = data.meetings
                    .filter(
                      (m) =>
                        (meetingFilter === 'All' ||
                          m.status ===
                            (meetingFilter === 'Completed' ? 'completed' : 'scheduled')) &&
                        match(`${m.title} ${getContact(m.contactId).name}`),
                    )
                    .sort((a, b) => a.date.localeCompare(b.date));
                  return meetings.length ? (
                    meetings.map((m, i) => (
                      <div className="meeting-list-item" key={m.id}>
                        <div className="meeting-date-label">
                          {dateKey(m.date) === today ? 'Today' : dateLabel(m.date)} ·{' '}
                          {m.status === 'completed' ? 'Completed' : 'Scheduled'}
                        </div>
                        <MeetingRow meeting={m} index={i} />
                        <div className="meeting-extra">
                          <p>
                            <Target size={14} />
                            {m.objective}
                          </p>
                          <button
                            className="text-link"
                            onClick={() =>
                              setModal({ type: 'note', contactId: m.contactId, meeting: m })
                            }
                          >
                            <Plus size={14} />
                            {m.status === 'completed' ? 'Add another note' : 'Log outcome'}
                          </button>
                        </div>
                      </div>
                    ))
                  ) : (
                    <Empty title="No meetings here yet">
                      Create a meeting or try another search.
                    </Empty>
                  );
                })()}
              </section>
            )}

            {page === 'People & memory' && !activeContact && (
              <section className="panel empty-start">
                <Empty title="Your circle starts here.">
                  Add the people you meet. HiveMind remembers every conversation, promise and
                  preference with them, so you never walk in cold.
                </Empty>
                <Button onClick={() => setModal({ type: 'contact' })}>
                  <Plus size={16} />
                  Add your first person
                </Button>
              </section>
            )}

            {page === 'People & memory' && activeContact && (
              <div className="people-layout">
                <section className="panel people-list">
                  <label className="search-field">
                    <Search size={16} />
                    <input
                      aria-label="Search people"
                      placeholder="Find a person…"
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                    />
                  </label>
                  {data.contacts
                    .filter((c) => match(`${c.name} ${c.company}`))
                    .map((c) => (
                      <button
                        className={`person-row ${activeContact?.id === c.id ? 'selected' : ''}`}
                        key={c.id}
                        onClick={() => {
                          setSelectedContact(c.id);
                          setAnswer(null);
                        }}
                      >
                        <Avatar contact={c} />
                        <div>
                          <strong>{c.name}</strong>
                          <p>{c.company}</p>
                        </div>
                        <ChevronRight size={15} />
                      </button>
                    ))}
                </section>
                <div className="person-detail">
                  <section className="panel person-header">
                    <Avatar contact={activeContact} />
                    <div>
                      <h2>{activeContact.name}</h2>
                      <p>
                        {activeContact.role} at {activeContact.company}
                      </p>
                      <span>{activeContact.email}</span>
                    </div>
                    <div className="person-actions">
                      <Button
                        variant="secondary"
                        onClick={() => setModal({ type: 'note', contactId: activeContact.id })}
                      >
                        <Plus size={15} />
                        Add notes
                      </Button>
                      <Button
                        variant="danger"
                        aria-label={`Remove ${activeContact.name}`}
                        onClick={() => setModal({ type: 'remove-contact', contact: activeContact })}
                      >
                        <Trash2 size={15} />
                        Remove
                      </Button>
                    </div>
                  </section>
                  <div className="person-metrics">
                    <span>
                      <History size={16} />
                      {contactNotes.length} interactions
                    </span>
                    <span>
                      <CheckCircle2 size={16} />
                      {contactActions.filter((a) => a.status === 'open').length} open commitments
                    </span>
                  </div>
                  <section className="panel ask-panel">
                    <div className="section-title">
                      <h2>
                        <Sparkles size={18} />
                        Ask your memory
                      </h2>
                      <Tag>{data.integration.configured ? 'Hindsight AI' : 'Not connected'}</Tag>
                    </div>
                    <form
                      className="ask-form"
                      onSubmit={(e) => {
                        e.preventDefault();
                        const question = new FormData(e.currentTarget).get('question');
                        run('ask', async () =>
                          setAnswer(await api('ask', { contactId: activeContact.id, question })),
                        );
                      }}
                    >
                      <input
                        name="question"
                        aria-label="Question about this contact"
                        required
                        maxLength={1500}
                        placeholder={`What did ${activeContact.name.split(' ')[0]} say about the pilot?`}
                      />
                      <button className="button primary" aria-label="Ask memory" disabled={!!busy}>
                        {busy === 'ask' ? (
                          <LoaderCircle className="spin" size={17} />
                        ) : (
                          <ArrowRight size={17} />
                        )}
                      </button>
                    </form>
                    {answer && (
                      <div className="answer">
                        <Tag>{providerLabel(answer.provider)}</Tag>
                        <RichText text={answer.answer} />
                        {answer.sources.length > 0 && (
                          <details>
                            <summary>
                              {answer.sources.length} matching source
                              {answer.sources.length === 1 ? '' : 's'}
                            </summary>
                            {answer.sources.map((s, i) => (
                              <p key={s.id || i}>
                                <strong>{s.title}</strong>
                                <br />
                                {s.text}
                              </p>
                            ))}
                          </details>
                        )}
                      </div>
                    )}
                  </section>
                  <section className="panel timeline-panel">
                    <div className="section-title">
                      <h2>Relationship timeline</h2>
                      <span className="muted">Newest first</span>
                    </div>
                    {contactNotes.length ? (
                      contactNotes.map((n) => (
                        <article className="timeline-note" key={n.id}>
                          <div className="timeline-mark">
                            <MessageSquare size={14} />
                          </div>
                          <div>
                            <div className="note-heading">
                              <h3>{n.title}</h3>
                              <time>{dateLabel(n.date)}</time>
                            </div>
                            <p>{n.content}</p>
                            <span className="source-label">
                              <FileText size={12} />
                              Source note · {n.id.slice(0, 12)}
                            </span>
                          </div>
                        </article>
                      ))
                    ) : (
                      <Empty title="Your story starts here">
                        Add your first meeting note to build this relationship’s memory.
                      </Empty>
                    )}
                  </section>
                </div>
              </div>
            )}

            {page === 'Follow-ups' && (
              <section className="panel">
                <div className="list-toolbar">
                  <div className="tabs">
                    <button
                      className={!showCompleted ? 'selected' : ''}
                      onClick={() => setShowCompleted(false)}
                    >
                      Open <span>{openActions.length}</span>
                    </button>
                    <button
                      className={showCompleted ? 'selected' : ''}
                      onClick={() => setShowCompleted(true)}
                    >
                      Completed
                    </button>
                  </div>
                  <span className="muted">Due dates use IST</span>
                </div>
                {(() => {
                  const items = data.actions
                    .filter((a) => (a.status === 'done') === showCompleted)
                    .sort((a, b) => a.due.localeCompare(b.due));
                  return items.length ? (
                    items.map((a) => <ActionRow key={a.id} action={a} />)
                  ) : (
                    <Empty
                      title={
                        showCompleted
                          ? 'No completed follow-ups yet'
                          : 'Everything is accounted for'
                      }
                    >
                      Add commitments when you log a meeting outcome. Mark them complete as you go.
                    </Empty>
                  );
                })()}
              </section>
            )}

            {page === 'Memory lab' && (
              <>
                <section className="lab-intro">
                  <div className="lab-icon">
                    <Brain size={29} />
                  </div>
                  <div>
                    <h2>A better brief starts with remembering.</h2>
                    <p>
                      Compare a generic agenda with a brief that uses past conversations,
                      commitments, and your preferences. Add notes or feedback, then compare again.
                    </p>
                  </div>
                </section>
                <section className="panel lab-controls">
                  <label>
                    Choose a meeting
                    <select id="lab-meeting">
                      {data.meetings.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.title}
                        </option>
                      ))}
                    </select>
                  </label>
                  <Button
                    disabled={!!busy}
                    onClick={() =>
                      run('compare', async () => {
                        const meetingId = document.getElementById('lab-meeting').value;
                        const before = await api('briefs', { meetingId, useMemory: false });
                        const after = await api('briefs', { meetingId, useMemory: true });
                        setComparison({ before, after });
                        await refresh();
                      })
                    }
                  >
                    {busy === 'compare' ? (
                      <LoaderCircle className="spin" size={16} />
                    ) : (
                      <Sparkles size={16} />
                    )}
                    Compare briefs
                  </Button>
                </section>
                <div className="comparison-grid">
                  {['before', 'after'].map((side) => (
                    <section className={`panel compare-card ${side}`} key={side}>
                      <div className="compare-label">
                        {side === 'before' ? <Circle size={17} /> : <Brain size={17} />}{' '}
                        {side === 'before' ? 'WITHOUT MEMORY' : 'WITH MEMORY'}
                      </div>
                      <h2>
                        {side === 'before'
                          ? 'Starting from scratch.'
                          : 'Picking up the conversation.'}
                      </h2>
                      {comparison ? (
                        <>
                          <Tag tone={side === 'after' ? 'green' : ''}>
                            {providerLabel(comparison[side].provider)}
                          </Tag>
                          <p className="compare-summary">{comparison[side].summary}</p>
                          <h4>Talking points</h4>
                          <ul>
                            {comparison[side].talkingPoints.map((p, i) => (
                              <li key={i}>{p}</li>
                            ))}
                          </ul>
                          <h4>Preparation style</h4>
                          <p>{comparison[side].approach}</p>
                          <div className="compare-source">
                            <FileText size={14} />
                            {comparison[side].sources.length} saved interactions used
                          </div>
                        </>
                      ) : (
                        <Empty
                          title={
                            side === 'before'
                              ? 'A generic starting point'
                              : 'Context changes everything'
                          }
                        >
                          Choose a meeting and compare to see the difference.
                        </Empty>
                      )}
                    </section>
                  ))}
                </div>
                <div className="learning-strip">
                  <span>
                    <span className="step-num">1</span>Record a conversation
                  </span>
                  <ArrowRight size={16} />
                  <span>
                    <span className="step-num">2</span>Remember what matters
                  </span>
                  <ArrowRight size={16} />
                  <span>
                    <span className="step-num">3</span>Prepare with context
                  </span>
                  <ArrowRight size={16} />
                  <span>
                    <span className="step-num">4</span>Learn from feedback
                  </span>
                </div>
              </>
            )}

            {page === 'Settings' && (
              <div className="settings-grid">
                <section className="panel settings-panel">
                  <h2>
                    <Settings2 size={19} />
                    Your preparation preferences
                  </h2>
                  <p className="muted">These preferences shape every future brief.</p>
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      const fields = Object.fromEntries(new FormData(e.currentTarget));
                      run('preferences', async () => {
                        await api('preferences', fields, 'PUT');
                        await refresh();
                        setNotice({ text: 'Preferences saved. Your next brief will use them.' });
                      });
                    }}
                  >
                    <label>
                      Your name
                      <input
                        name="name"
                        defaultValue={data.preferences.name}
                        maxLength={60}
                        required
                      />
                    </label>
                    <label>
                      Briefing style
                      <select name="style" defaultValue={data.preferences.style}>
                        <option value="concise">Concise · the essentials</option>
                        <option value="detailed">Detailed · full context</option>
                      </select>
                    </label>
                    <label>
                      Preparation focus
                      <select name="focus" defaultValue={data.preferences.focus}>
                        <option value="relationships">Relationships & continuity</option>
                        <option value="decisions">Decisions & next steps</option>
                        <option value="risks">Risks & blockers</option>
                      </select>
                    </label>
                    <label>
                      What makes a useful brief for you?
                      <textarea
                        name="instructions"
                        defaultValue={data.preferences.instructions}
                        rows={4}
                        maxLength={1000}
                      />
                    </label>
                    <Button disabled={!!busy}>
                      {busy === 'preferences' ? (
                        <LoaderCircle size={16} className="spin" />
                      ) : (
                        <Check size={16} />
                      )}
                      Save preferences
                    </Button>
                  </form>
                </section>
                <div>
                  <section className="panel settings-panel integration-panel">
                    <div className="section-title">
                      <h2>
                        <Brain size={20} />
                        Hindsight memory
                      </h2>
                      <Tag tone={data.integration.configured ? 'green' : ''}>
                        {data.integration.configured ? 'Configured' : 'Not connected'}
                      </Tag>
                    </div>
                    <p>
                      {data.integration.configured
                        ? 'The agent retains records, recalls relevant memories, and reflects to prepare your briefing.'
                        : 'Briefs and memory questions need Hindsight. You can still save records; they will sync once it is connected.'}
                    </p>
                    <div className="integration-steps">
                      <span>
                        <CheckCircle2 size={16} />
                        Meeting history retained in Hindsight
                      </span>
                      <span>
                        <CheckCircle2 size={16} />
                        Contact-specific memory banks
                      </span>
                      <span>
                        <CheckCircle2 size={16} />
                        Preferences learned from feedback
                      </span>
                    </div>
                    <div className="config-help">
                      <strong>Connect Hindsight Cloud</strong>
                      <p>
                        Copy <code>.env.example</code> to <code>.env</code> in the project folder.
                        Set your API URL and key, then restart the app.
                      </p>
                      <pre>
                        HINDSIGHT_API_URL=https://api.hindsight.ai{'\n'}
                        HINDSIGHT_API_KEY=your-api-key
                      </pre>
                      <small>Keys stay on the server. Never paste them into meeting notes.</small>
                    </div>
                    {data.integration.configured && (
                      <>
                        <p className="muted">
                          {data.integration.pending} records waiting to sync or update.
                        </p>
                        <Button
                          variant="secondary"
                          disabled={!!busy}
                          onClick={() =>
                            run('sync', async () => {
                              const r = await api('sync', {});
                              await refresh();
                              setNotice({
                                error: !r.ok,
                                text: r.ok
                                  ? 'All contact memories synced to Hindsight.'
                                  : 'Some records could not sync. Check your Hindsight connection and retry.',
                              });
                            })
                          }
                        >
                          {busy === 'sync' ? (
                            <LoaderCircle size={15} className="spin" />
                          ) : (
                            <Layers3 size={15} />
                          )}
                          Sync all memories
                        </Button>
                      </>
                    )}
                    {data.integration.error && (
                      <p className="inline-warning">{data.integration.error}</p>
                    )}
                  </section>
                  <div className="local-note">
                    <ShieldCheck size={20} />
                    <p>
                      Your workspace is private to your account. Meeting records are stored in
                      PostgreSQL and retained as memory in your own Hindsight banks.
                    </p>
                  </div>
                </div>
              </div>
            )}
          </main>
        </div>

        {modal?.type === 'meeting' && (
          <Modal title="Make room for a good conversation." onClose={() => setModal(null)}>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const f = Object.fromEntries(new FormData(e.currentTarget));
                run('meeting', async () => {
                  await api('meetings', {
                    ...f,
                    duration: Number(f.duration),
                    date: new Date(`${f.date}:00+05:30`).toISOString(),
                  });
                  await refresh();
                  setModal(null);
                  setNotice({ text: 'Meeting scheduled. Your context is ready when you are.' });
                });
              }}
            >
              <label>
                Meeting title
                <input
                  name="title"
                  required
                  maxLength={200}
                  placeholder="e.g. NovaPay · Pilot check-in"
                />
              </label>
              <label>
                Who are you meeting?<select name="contactId">{contactOptions}</select>
              </label>
              <div className="form-row">
                <label>
                  Date & time (IST)
                  <input
                    name="date"
                    type="datetime-local"
                    required
                    defaultValue={`${today}T10:30`}
                  />
                </label>
                <label>
                  Duration
                  <select name="duration">
                    <option value="15">15 minutes</option>
                    <option value="30">30 minutes</option>
                    <option value="45">45 minutes</option>
                    <option value="60">60 minutes</option>
                  </select>
                </label>
              </div>
              <label>
                Where?
                <input name="location" required defaultValue="Google Meet" maxLength={100} />
              </label>
              <label>
                What would you like to achieve?
                <textarea
                  name="objective"
                  required
                  maxLength={1500}
                  placeholder="The decision, question, or next step you want to leave with."
                  rows={3}
                />
              </label>
              <div className="modal-actions">
                <Button variant="secondary" type="button" onClick={() => setModal(null)}>
                  Cancel
                </Button>
                <Button disabled={!!busy}>
                  <Plus size={16} />
                  Schedule meeting
                </Button>
              </div>
            </form>
          </Modal>
        )}

        {modal?.type === 'contact' && (
          <Modal title="A new connection." onClose={() => setModal(null)}>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const f = Object.fromEntries(new FormData(e.currentTarget));
                run('contact', async () => {
                  const c = await api('contacts', f);
                  await refresh();
                  setSelectedContact(c.id);
                  setModal(null);
                  setNotice({ text: 'Person added. Start their story with a meeting note.' });
                });
              }}
            >
              <label>
                Full name
                <input name="name" required maxLength={100} placeholder="e.g. Maya Rao" />
              </label>
              <div className="form-row">
                <label>
                  Company
                  <input name="company" required maxLength={100} />
                </label>
                <label>
                  Role
                  <input name="role" required maxLength={100} />
                </label>
              </div>
              <label>
                Email (optional)
                <input name="email" type="email" maxLength={200} />
              </label>
              <div className="modal-actions">
                <Button variant="secondary" type="button" onClick={() => setModal(null)}>
                  Cancel
                </Button>
                <Button disabled={!!busy}>
                  <Plus size={16} />
                  Add person
                </Button>
              </div>
            </form>
          </Modal>
        )}

        {modal?.type === 'remove-contact' &&
          (() => {
            const c = modal.contact;
            const own = (list) => list.filter((x) => x.contactId === c.id).length;
            return (
              <Modal title={`Remove ${c.name}?`} onClose={() => setModal(null)}>
                <div className="remove-summary">
                  <Avatar contact={c} />
                  <div>
                    <strong>{c.name}</strong>
                    <span>
                      {c.role} at {c.company}
                    </span>
                  </div>
                </div>
                <p className="remove-warning">
                  This permanently deletes this person together with{' '}
                  <strong>
                    {plural(own(data.notes), 'meeting note')},{' '}
                    {plural(own(data.meetings), 'meeting')} and{' '}
                    {plural(own(data.actions), 'commitment')}
                  </strong>
                  , and erases everything HiveMind remembers about them in Hindsight. This cannot be
                  undone.
                </p>
                <div className="modal-actions">
                  <Button variant="secondary" type="button" onClick={() => setModal(null)}>
                    Cancel
                  </Button>
                  <Button
                    variant="danger"
                    disabled={!!busy}
                    onClick={() =>
                      run('remove', async () => {
                        await api(`contacts/${c.id}`, {}, 'DELETE');
                        setModal(null);
                        setAnswer(null);
                        setSelectedContact(data.contacts.find((x) => x.id !== c.id)?.id || '');
                        await refresh();
                        setNotice({ text: `${c.name} and their memory have been removed.` });
                      })
                    }
                  >
                    {busy === 'remove' ? (
                      <LoaderCircle size={16} className="spin" />
                    ) : (
                      <Trash2 size={16} />
                    )}
                    Remove person
                  </Button>
                </div>
              </Modal>
            );
          })()}

        {modal?.type === 'note' && (
          <Modal title="Remember this conversation." onClose={() => setModal(null)}>
            <p className="modal-description">
              Save what was discussed with {getContact(modal.contactId).name}. These notes become
              the context for your next meeting.
            </p>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const f = Object.fromEntries(new FormData(e.currentTarget));
                run('note', async () => {
                  const actions = f.actions
                    .split('\n')
                    .filter((l) => l.trim())
                    .map((line) => {
                      const parts = line.split('|').map((p) => p.trim());
                      if (parts.length !== 3)
                        throw new Error('Use Task | Owner | YYYY-MM-DD for each commitment.');
                      return { title: parts[0], owner: parts[1], due: parts[2] };
                    });
                  const r = await api('notes', {
                    contactId: modal.contactId,
                    meetingId: modal.meeting?.id,
                    title: f.title,
                    date: new Date(`${f.date}T12:00:00+05:30`).toISOString(),
                    content: f.content,
                    actions,
                  });
                  await refresh();
                  setModal(null);
                  setNotice({
                    error: !!r.sync?.warning,
                    text:
                      r.sync?.warning || 'Conversation saved. Your next brief will remember it.',
                  });
                });
              }}
            >
              <div className="form-row">
                <label>
                  Conversation title
                  <input
                    name="title"
                    required
                    maxLength={200}
                    defaultValue={modal.meeting?.title || ''}
                    placeholder="e.g. Pilot feedback"
                  />
                </label>
                <label>
                  Date
                  <input name="date" type="date" required defaultValue={today} />
                </label>
              </div>
              <label>
                Meeting notes
                <textarea
                  name="content"
                  required
                  maxLength={20000}
                  rows={6}
                  placeholder="What was discussed? What changed? Any decisions, concerns, or preferences?"
                />
              </label>
              <label>
                Commitments (optional)
                <textarea
                  name="actions"
                  rows={3}
                  placeholder={`Send the proposal | You | ${today}`}
                />
                <small>One per line: Task | Owner | YYYY-MM-DD</small>
              </label>
              {modal.meeting && (
                <p className="muted">
                  <CheckCircle2 size={14} />
                  Saving an outcome marks this meeting complete.
                </p>
              )}
              <div className="modal-actions">
                <Button variant="secondary" type="button" onClick={() => setModal(null)}>
                  Cancel
                </Button>
                <Button disabled={!!busy}>
                  {busy === 'note' ? (
                    <LoaderCircle size={16} className="spin" />
                  ) : (
                    <Brain size={16} />
                  )}
                  Save to memory
                </Button>
              </div>
            </form>
          </Modal>
        )}

        {modal?.type === 'brief' && brief && (
          <Modal wide title="Your next conversation, in context." onClose={() => setModal(null)}>
            <div className="brief-meeting">
              <Avatar contact={getContact(modal.meeting.contactId)} />
              <div>
                <h3>{modal.meeting.title}</h3>
                <p>
                  {dateLabel(modal.meeting.date)} · {timeLabel(modal.meeting.date)} IST ·{' '}
                  {modal.meeting.duration} min
                </p>
              </div>
              <Tag tone={brief.provider === 'hindsight' ? 'green' : ''}>
                {providerLabel(brief.provider)}
              </Tag>
            </div>
            <div className="brief-overview">
              <span className="eyebrow">
                <Sparkles size={14} /> THE SHORT VERSION
              </span>
              <p>{brief.summary}</p>
            </div>
            <div className="brief-columns">
              <section className="brief-section">
                <h3>
                  <MessageSquare size={18} />
                  Pick up these threads
                </h3>
                <ol>
                  {brief.talkingPoints.map((t, i) => (
                    <li key={i}>{t}</li>
                  ))}
                </ol>
                <h3>
                  <Target size={18} />
                  Questions worth asking
                </h3>
                <ul>
                  {brief.questions.map((t, i) => (
                    <li key={i}>{t}</li>
                  ))}
                </ul>
              </section>
              <div>
                <section className="brief-watchouts">
                  <h3>
                    <AlertCircle size={17} />
                    Keep in mind
                  </h3>
                  {brief.watchouts.length ? (
                    brief.watchouts.map((t, i) => <p key={i}>{t}</p>)
                  ) : (
                    <p>No recorded blockers. Confirm current priorities in the meeting.</p>
                  )}
                </section>
                <section className="brief-style">
                  <h3>
                    <Settings2 size={17} />
                    Your preparation style
                  </h3>
                  <p>{brief.approach}</p>
                </section>
              </div>
            </div>
            <details className="source-details">
              <summary>
                <FileText size={16} />
                {brief.sources.length} source notes · See the context behind this brief
              </summary>
              {brief.sources.map((s) => (
                <article key={s.id}>
                  <h4>
                    {s.title} <span>{dateLabel(s.date)}</span>
                  </h4>
                  <p>{s.text}</p>
                </article>
              ))}
              {brief.recalled?.length > 0 && (
                <>
                  <h4>Memories retrieved by Hindsight</h4>
                  {brief.recalled.map((r, i) => (
                    <p key={r.id || i}>{r.text}</p>
                  ))}
                </>
              )}
            </details>
            <div className="trace">
              {brief.trace.map((t, i) => (
                <span key={t}>
                  <Check size={12} />
                  {t}
                </span>
              ))}
            </div>
            <section className="feedback-section">
              <h3>Make the next brief even better.</h3>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const f = Object.fromEntries(new FormData(e.currentTarget));
                  run('feedback', async () => {
                    const r = await api('feedback', { briefId: brief.id, ...f });
                    await refresh();
                    setNotice({
                      error: !!r.sync?.warning,
                      text: r.sync?.warning || 'Feedback remembered. Your next brief will adapt.',
                    });
                    setModal(null);
                  });
                }}
              >
                <div className="form-row">
                  <label>
                    Next time, make it
                    <select name="style" defaultValue={data.preferences.style}>
                      <option value="concise">Concise</option>
                      <option value="detailed">Detailed</option>
                    </select>
                  </label>
                  <label>
                    What should I remember?
                    <input
                      name="comment"
                      required
                      maxLength={1000}
                      placeholder="e.g. Start with budget risks and overdue promises."
                    />
                  </label>
                </div>
                <Button variant="secondary" disabled={!!busy}>
                  Remember this feedback <ArrowRight size={14} />
                </Button>
              </form>
            </section>
            <div className="modal-actions brief-actions">
              <Button variant="secondary" onClick={downloadBrief}>
                <ArrowDownToLine size={16} />
                Export brief
              </Button>
              <Button
                onClick={() =>
                  setModal({
                    type: 'note',
                    contactId: modal.meeting.contactId,
                    meeting: modal.meeting,
                  })
                }
              >
                <Plus size={16} />
                Log meeting outcome
              </Button>
            </div>
          </Modal>
        )}
      </div>
    </NoticeContext.Provider>
  );
}

// Shows the sign-in page until the server confirms a valid session.
function Root() {
  const [user, setUser] = useState(undefined);
  const [notice, setNotice] = useState('');
  useEffect(() => {
    // Never leave the start screen spinning: if the server does not answer
    // in time, show the sign-in page with an explanation.
    fetchWithTimeout('/api/auth/me', {}, 20000)
      .then(async (r) => {
        const data = await readJson(r);
        // 503 while the server connects to its database; show its reason.
        if (r.status >= 500) setNotice(data.error || SERVER_WAKING);
        return r.ok ? data : { user: null };
      })
      .then((d) => setUser(d.user ?? null))
      .catch((error) => {
        setNotice(error.message);
        setUser(null);
      });
    const expired = () => {
      setNotice('Your session has ended. Please sign in again.');
      setUser(null);
    };
    window.addEventListener('hivemind:signed-out', expired);
    return () => window.removeEventListener('hivemind:signed-out', expired);
  }, []);
  async function signOut() {
    await fetchWithTimeout('/api/auth/logout', { method: 'POST' }).catch(() => {});
    setNotice('');
    setUser(null);
  }
  if (user === undefined)
    return (
      <div className="boot-screen" aria-label="Loading">
        <LoaderCircle className="spin" size={26} />
      </div>
    );
  if (!user)
    return (
      <AuthPage
        notice={notice}
        onAuthenticated={(u) => {
          setNotice('');
          setUser(u);
        }}
      />
    );
  return <App key={user.id} user={user} onSignOut={signOut} />;
}

createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <Root />
  </React.StrictMode>,
);
