import { useEffect, useRef, useState } from 'react';
import { createVoiceInput } from '../lib/voice.js';
import { MESSAGE_MAX_LENGTH } from '../../../shared/planner-limits.js';
import { api, localDate } from '@/lib/api';
import { useRoute } from '@/lib/navigation';
import { useMediaQuery } from '@/hooks/use-media-query';

export function usePlanner({ user, onLogout }) {
  const { path, navigate } = useRoute();
  const page = path === '/settings' ? 'settings' : path === '/history' ? 'history' : 'plan';
  const selectedId = path.match(/^\/plan\/([a-f0-9-]+)$/)?.[1];
  const [settings, setSettings] = useState(null),
    [loadingPlan, setLoadingPlan] = useState(false);
  const [history, setHistory] = useState([]);
  const [current, setCurrent] = useState(null);
  const [draft, setDraft] = useState('');
  const [date, setDate] = useState(localDate);
  const [collapsed, setCollapsed] = useState(false);
  const [sidebarReady, setSidebarReady] = useState(false);
  const [mobileSidebar, setMobileSidebar] = useState(false);
  const [commandOpen, setCommandOpen] = useState(false);
  const [planAction, setPlanAction] = useState(null);
  const compactLayout = useMediaQuery('(max-width:1099px)');
  const [planOpen, setPlanOpen] = useState(false);
  const [mobilePlan, setMobilePlan] = useState(false);
  const [requestBusy, setRequestBusy] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [voiceBusy, setVoiceBusy] = useState(false);
  const [voicePhase, setVoicePhase] = useState('idle');
  const [recording, setRecording] = useState(false);
  const [voiceAvailable, setVoiceAvailable] = useState(false);
  const [announcement, setAnnouncement] = useState('');
  const [error, setError] = useState('');
  const [ratings, setRatings] = useState({});
  const pendingSubmission = useRef(null);
  const voiceRef = useRef(null),
    voiceLevelRef = useRef(null),
    draftRef = useRef(null),
    logRef = useRef(null),
    inputMode = useRef('text'),
    lock = useRef(false);
  const busy = requestBusy || voiceBusy || loadingPlan || !settings;
  const messages = current?.messages || [];

  useEffect(() => {
    let disposed = false;
    (async () => {
      try {
        const [items, prefs] = await Promise.all([api('/conversations'), api('/settings')]);
        if (disposed) return;
        setHistory(items);
        setSettings(prefs);
        const chosen = new URLSearchParams(window.location.search).get('date');
        setDate(chosen && /^\d{4}-\d{2}-\d{2}$/.test(chosen) ? chosen : localDate(prefs.timezone));
        if (window.location.pathname === '/') {
          navigate(items[0] ? `/plan/${items[0].id}` : '/plan/new', true);
        }
      } catch (e) {
        if (!disposed) setError(e.message);
      } finally {
        if (!disposed) {
          lock.current = false;
          setRequestBusy(false);
        }
      }
    })();
    voiceRef.current = createVoiceInput({
      onTranscript: (text) => {
        setDraft((previous) =>
          `${previous.trim()}${previous.trim() ? ' ' : ''}${text}`.slice(0, MESSAGE_MAX_LENGTH),
        );
        inputMode.current = 'voice';
      },
      onError: setError,
      onStatus: setAnnouncement,
      onRecording: setRecording,
      onBusy: setVoiceBusy,
      onPhase: setVoicePhase,
      onLevel: (level) =>
        voiceLevelRef.current?.style.setProperty('--voice-level', level.toFixed(3)),
    });
    setVoiceAvailable(voiceRef.current.available);
    return () => {
      disposed = true;
      voiceRef.current?.destroy();
    };
  }, []);

  useEffect(() => {
    if (!selectedId) {
      setLoadingPlan(false);
      return;
    }
    if (current?.id === selectedId) {
      setLoadingPlan(false);
      return;
    }
    let disposed = false;
    setLoadingPlan(true);
    Promise.resolve()
      .then(async () => {
        if (current && current.id !== selectedId && draft !== (current.draft || ''))
          await api(`/conversations/${current.id}/draft`, 'PUT', {
            draft,
            revision: current.revision,
          });
        return api(`/conversations/${selectedId}`);
      })
      .then((item) => {
        if (!disposed) {
          setCurrent(item);
          setDraft(item.draft || '');
          inputMode.current = 'text';
        }
      })
      .catch((e) => {
        if (!disposed) setError(e.message);
      })
      .finally(() => {
        if (!disposed) setLoadingPlan(false);
      });
    return () => {
      disposed = true;
    };
  }, [selectedId]);
  useEffect(() => {
    if (!current || loadingPlan || requestBusy || draft === (current.draft || '')) return;
    const timer = setTimeout(() => {
      api(`/conversations/${current.id}/draft`, 'PUT', { draft, revision: current.revision }).catch(
        (e) => setError(`Ноорог хадгалагдсангүй: ${e.message}`),
      );
    }, 600);
    return () => clearTimeout(timer);
  }, [draft, current, loadingPlan, requestBusy]);
  useEffect(() => {
    const flush = () => {
      if (current && draft !== (current.draft || ''))
        fetch(`/api/conversations/${current.id}/draft`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ draft, revision: current.revision }),
          keepalive: true,
        }).catch(() => {});
    };
    window.addEventListener('pagehide', flush);
    return () => window.removeEventListener('pagehide', flush);
  }, [current, draft]);

  useEffect(() => {
    logRef.current?.scrollTo({
      top: logRef.current.scrollHeight,
      behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches
        ? 'instant'
        : 'smooth',
    });
  }, [messages.length, submitting]);
  useEffect(() => {
    setCollapsed(localStorage.getItem('api-sidebar') === 'collapsed');
    setSidebarReady(true);
  }, []);
  useEffect(() => {
    if (sidebarReady) localStorage.setItem('api-sidebar', collapsed ? 'collapsed' : 'expanded');
  }, [collapsed, sidebarReady]);
  useEffect(() => {
    const handler = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'b') {
        e.preventDefault();
        toggleSidebar();
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        expandSearch();
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, []);

  function toggleSidebar() {
    if (window.matchMedia('(max-width: 767px)').matches) setMobileSidebar((value) => !value);
    else setCollapsed((value) => !value);
  }
  function expandSearch() {
    setMobileSidebar(false);
    setCommandOpen(true);
  }
  async function run(action) {
    if (lock.current || voiceBusy) return;
    lock.current = true;
    setRequestBusy(true);
    setError('');
    try {
      await action();
      return true;
    } catch (e) {
      setError(e.message);
      if (e.status === 409) {
        try {
          await refreshHistory();
          if (page === 'settings') setSettings(await api('/settings'));
          else if (current) setCurrent(await api(`/conversations/${current.id}`));
        } catch {}
      }
      return false;
    } finally {
      lock.current = false;
      setRequestBusy(false);
    }
  }
  async function refreshHistory() {
    setHistory(await api('/conversations'));
  }
  async function flushDraft() {
    if (current && draft !== (current.draft || ''))
      await api(`/conversations/${current.id}/draft`, 'PUT', { draft, revision: current.revision });
  }
  async function go(next) {
    if (busy) return;
    try {
      await flushDraft();
      navigate(next);
      setMobileSidebar(false);
      setError('');
    } catch (e) {
      setError(e.message);
    }
  }
  function newPlan(targetDate) {
    run(async () => {
      await flushDraft();
      const chosenDate =
        typeof targetDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(targetDate)
          ? targetDate
          : localDate(settings.timezone);
      setDate(chosenDate);
      setCurrent(null);
      setDraft('');
      pendingSubmission.current = null;
      inputMode.current = 'text';
      navigate(`/plan/new?date=${chosenDate}`);
      setMobileSidebar(false);
    });
  }
  function select(id) {
    go(`/plan/${id}`);
  }
  function submit(e) {
    e?.preventDefault();
    const text = draft.trim();
    if (!text || busy) return;
    run(async () => {
      setSubmitting(true);
      try {
        let conversation = current;
        if (!conversation) {
          conversation = await api('/conversations', 'POST', { date: date || localDate() });
          setCurrent(conversation);
        }
        if (
          pendingSubmission.current?.conversation !== conversation.id ||
          pendingSubmission.current?.text !== text
        )
          pendingSubmission.current = {
            conversation: conversation.id,
            text,
            key: crypto.randomUUID(),
          };
        const result = await api(`/conversations/${conversation.id}/messages`, 'POST', {
          text,
          inputMode: inputMode.current,
          revision: conversation.revision,
          requestKey: pendingSubmission.current.key,
        });
        pendingSubmission.current = null;
        setSubmitting(false);
        setCurrent(result);
        const addedTasks = result.tasks?.some(
          (task) => !conversation.tasks?.some((previous) => previous.id === task.id),
        );
        const openDrawer = addedTasks && window.matchMedia('(max-width:1099px)').matches;
        if (addedTasks) {
          if (openDrawer) setMobilePlan(true);
          else setPlanOpen(true);
        }
        setDraft(result.draft || '');
        inputMode.current = 'text';
        await refreshHistory();
        setDate(result.date);
        if (result.id !== conversation.id || path === '/plan/new' || path === '/')
          navigate(`/plan/${result.id}`, true);
        if (!openDrawer) requestAnimationFrame(() => draftRef.current?.focus());
      } finally {
        setSubmitting(false);
      }
    });
  }
  function editTask(data) {
    return run(async () => {
      setCurrent(
        await api(`/conversations/${current.id}/tasks`, 'PATCH', {
          ...data,
          revision: current.revision,
        }),
      );
      await refreshHistory();
    });
  }
  function rate(rating, details = {}) {
    return run(async () => {
      setCurrent(
        await api(`/conversations/${current.id}/feedback`, 'POST', {
          rating,
          ...details,
          revision: current.revision,
        }),
      );
      const messageId =
        details.messageId ||
        [...current.messages].reverse().find((message) => message.role === 'assistant')?.id;
      if (messageId) setRatings((previous) => ({ ...previous, [messageId]: rating }));
    });
  }
  function logout() {
    run(async () => {
      await flushDraft();
      await api('/auth/logout', 'POST', {});
      window.google?.accounts?.id?.disableAutoSelect();
      onLogout();
    });
  }
  const sidebarProps = {
    loading: !settings,
    history,
    currentId: current?.id,
    onNew: newPlan,
    onRename: (item) => setPlanAction({ type: 'rename', item }),
    onDelete: requestDelete,
    onSelect: select,
    onSearch: expandSearch,
    busy,
    user,
    onLogout: logout,
    page,
    onNavigate: go,
  };
  const scheduleProps = {
    loading: loadingPlan || !settings,
    current,
    date,
    busy,
    onEdit: editTask,
    onFocusComposer: () => draftRef.current?.focus(),
    setDate: (value) =>
      run(async () => {
        if (current) {
          setCurrent(
            await api(`/conversations/${current.id}`, 'PATCH', {
              date: value,
              revision: current.revision,
            }),
          );
          await refreshHistory();
        }
        setDate(value);
      }),
  };
  function rename(item, title) {
    return run(async () => {
      const updated = await api(`/conversations/${item.id}`, 'PATCH', {
        title,
        revision: item.revision,
      });
      if (current?.id === item.id) setCurrent(updated);
      await refreshHistory();
    });
  }
  function requestDelete(item) {
    setPlanAction({ type: 'delete', item });
  }
  function deletePlan(item) {
    return run(async () => {
      await api(`/conversations/${item.id}`, 'DELETE', { revision: item.revision });
      setHistory((previous) => previous.filter((plan) => plan.id !== item.id));
      if (current?.id === item.id) {
        setCurrent(null);
        setDraft('');
        pendingSubmission.current = null;
      }
      if (page === 'plan' && selectedId === item.id) {
        setDate(localDate(settings.timezone));
        navigate('/plan/new', true);
      }
    });
  }
  function saveSettings(value) {
    return run(async () => setSettings(await api('/settings', 'PUT', value)));
  }
  function usePrompt(text) {
    setDraft(text);
    inputMode.current = 'text';
    draftRef.current?.focus();
  }
  function changeDraft(value) {
    setDraft(value);
    if (!value) inputMode.current = 'text';
  }
  function toggleVoice() {
    setError('');
    voiceRef.current?.toggle();
  }
  function togglePlan() {
    if (window.matchMedia('(max-width:1099px)').matches) setMobilePlan((value) => !value);
    else setPlanOpen((value) => !value);
  }
  return {
    user,
    page,
    history,
    current,
    settings,
    ratings,
    busy,
    messages,
    draft,
    date,
    error,
    recording,
    voiceAvailable,
    voiceBusy,
    voicePhase,
    requestBusy,
    submitting,
    loadingPlan,
    announcement,
    collapsed,
    mobileSidebar,
    planOpen,
    mobilePlan,
    commandOpen,
    planAction,
    setPlanAction,
    deletePlan,
    requestDelete,
    scheduleExpanded: compactLayout ? mobilePlan : planOpen,
    draftRef,
    voiceLevelRef,
    logRef,
    sidebarProps,
    scheduleProps,
    setError,
    setMobileSidebar,
    setMobilePlan,
    setCommandOpen,
    toggleSidebar,
    togglePlan,
    newPlan,
    select,
    go,
    submit,
    rate,
    rename,
    saveSettings,
    usePrompt,
    changeDraft,
    toggleVoice,
  };
}
