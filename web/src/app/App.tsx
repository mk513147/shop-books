import { createBrowserRouter, RouterProvider } from 'react-router-dom';
import { AppUpdateNotice } from '@/features/system/AppUpdateNotice';
import { AppRoutes } from './AppRoutes';
import { ErrorBoundary } from './ErrorBoundary';
import { AppProviders } from './providers';

// A data router (rather than <BrowserRouter>) so a screen can stop a navigation, the browser's Back
// button included, and ask about unsaved changes (useLeaveGuard). The routes stay in <AppRoutes>.
// The error boundary is inside the route: the router would otherwise show its own error page.
const router = createBrowserRouter([
  {
    path: '*',
    element: (
      <ErrorBoundary>
        <AppUpdateNotice />
        <AppRoutes />
      </ErrorBoundary>
    ),
  },
]);

export function App() {
  return (
    <ErrorBoundary>
      <AppProviders>
        <RouterProvider router={router} />
      </AppProviders>
    </ErrorBoundary>
  );
}
