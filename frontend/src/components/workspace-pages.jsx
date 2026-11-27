'use client';
import { useWorkspace } from '@/App';
import { PlannerPage } from '@/components/planner/planner-page';
import { SettingsPage } from '@/components/settings-page';
import { HistoryPage } from '@/components/history-page';

export function PlanRoute() {
  const planner = useWorkspace();
  return <PlannerPage planner={planner} />;
}
export function SettingsRoute() {
  const planner = useWorkspace();
  return (
    <SettingsPage
      settings={planner.settings}
      user={planner.user}
      busy={planner.busy}
      onSave={planner.saveSettings}
    />
  );
}
export function HistoryRoute() {
  const planner = useWorkspace();
  return (
    <HistoryPage
      history={planner.history}
      timezone={planner.settings.timezone}
      busy={planner.busy}
      onSelect={planner.select}
      onRename={planner.rename}
      onDelete={planner.requestDelete}
      onNew={planner.newPlan}
    />
  );
}
