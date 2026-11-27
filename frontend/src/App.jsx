'use client';
import { createContext, useContext } from 'react';
import { Button } from '@/components/ui/button';
import { AuthScreen } from '@/components/auth-screen';
import { WorkspaceShell } from '@/components/layout/workspace-shell';
import { useSession } from '@/hooks/use-session';
import { usePlanner } from '@/hooks/use-planner';
import { PageSkeleton, WorkspaceSkeleton } from '@/components/loading-states';
import { PlanningOnboarding } from '@/components/planning-onboarding';

function LoadingScreen({ error }) {
  if (!error) return <WorkspaceSkeleton />;
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-5 bg-background px-6">
      <span className="absolute left-7 top-7 text-2xl font-semibold tracking-[-1px]">API</span>
      <p role="alert" className="max-w-sm text-center text-sm leading-7 text-muted-foreground">
        {error}
      </p>
      <Button variant="outline" onClick={() => window.location.reload()}>
        Дахин оролдох
      </Button>
    </main>
  );
}
const WorkspaceContext = createContext(null);
export function useWorkspace() {
  const value = useContext(WorkspaceContext);
  if (!value) throw new Error('Workspace provider is required.');
  return value;
}
function Workspace({ user, onLogout, children }) {
  const planner = usePlanner({ user, onLogout });
  return (
    <WorkspaceShell planner={planner}>
      {!planner.settings ? (
        <PageSkeleton page={planner.page} />
      ) : (
        <WorkspaceContext.Provider value={planner}>
          {children}
          <PlanningOnboarding
            settings={planner.settings}
            busy={planner.busy}
            onSave={planner.saveSettings}
          />
        </WorkspaceContext.Provider>
      )}
    </WorkspaceShell>
  );
}
export default function App({ children }) {
  const session = useSession();
  if (session.loading || session.error) return <LoadingScreen error={session.error} />;
  if (!session.user) return <AuthScreen onAuthenticated={session.authenticated} />;
  return (
    <Workspace user={session.user} onLogout={session.logout}>
      {children}
    </Workspace>
  );
}
