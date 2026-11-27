import { createRoot } from 'react-dom/client';
import { usePathname } from 'next/navigation';
import App from '../../frontend/src/App';
import {
  PlanRoute,
  HistoryRoute,
  SettingsRoute,
} from '../../frontend/src/components/workspace-pages';
function Outlet() {
  const path = usePathname();
  return path === '/settings' ? (
    <SettingsRoute />
  ) : path === '/history' ? (
    <HistoryRoute />
  ) : (
    <PlanRoute />
  );
}
createRoot(document.getElementById('root')).render(
  <App>
    <Outlet />
  </App>,
);
