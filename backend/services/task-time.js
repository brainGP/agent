export function overlaps(start, minutes, task) {
  if (minutes === null && task.minutes === null) return start === task.start;
  if (minutes === null) return start >= task.start && start < task.start + task.minutes;
  if (task.minutes === null) return task.start >= start && task.start < start + minutes;
  return start < task.start + task.minutes && start + minutes > task.start;
}

export function formatTime(value) {
  return `${String(Math.floor(value / 60)).padStart(2, '0')}:${String(value % 60).padStart(2, '0')}`;
}
export function timeLabel(task) {
  return task.minutes === null ? formatTime(task.start) : `${formatTime(task.start)}–${formatTime(task.start + task.minutes)}`;
}

// Remove only durations proven to be defaults. Later explicit edits win.
export function upgradeTaskTiming(tasks, events) {
  const inferred = new Set();
  for (const event of events) {
    const data = typeof event.payload === 'string' ? JSON.parse(event.payload) : event.payload;
    if (event.kind === 'interpretation') {
      if (data.intent === 'update') inferred.clear();
      for (const assumption of data.assumptions || []) if (assumption.field === 'minutes') inferred.add(assumption.taskId);
    }
    if (event.kind === 'task_edit' && Object.hasOwn(data.changes || {}, 'minutes')) inferred.delete(data.before.id);
  }
  return tasks.map(task => {
    if (task.durationSource) return task;
    return inferred.has(task.id) ? { ...task, minutes: null, durationSource: 'unknown' } : { ...task, durationSource: task.minutes === null ? 'unknown' : 'legacy' };
  });
}
