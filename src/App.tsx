import { lazy, Suspense } from 'react';
import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { ChatProvider } from './context/ChatContext';
import HomePage from './pages/HomePage';

// The admin dashboard is code-split so visitors never download it.
const AdminPage = lazy(() => import('./pages/AdminPage'));

export default function App() {
  return (
    <BrowserRouter>
      <ChatProvider>
        <Routes>
          <Route
            path="/admin"
            element={
              <Suspense fallback={<p className="p-10 text-slate-500">Loading dashboard…</p>}>
                <AdminPage />
              </Suspense>
            }
          />
          <Route path="*" element={<HomePage />} />
        </Routes>
      </ChatProvider>
    </BrowserRouter>
  );
}
