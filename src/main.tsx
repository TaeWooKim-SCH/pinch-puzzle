import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { createBrowserRouter, Navigate, RouterProvider } from 'react-router-dom';
import App from './App';
import GameScreen from './routes/GameScreen';
import SettingsScreen from './routes/SettingsScreen';
import GalleryScreen from './routes/GalleryScreen';
import StatsScreen from './routes/StatsScreen';
import './styles/index.css';

const router = createBrowserRouter([
  {
    path: '/',
    element: <App />,
    children: [
      { index: true, element: <Navigate to="/game" replace /> },
      { path: 'game', element: <GameScreen /> },
      { path: 'admin/settings', element: <SettingsScreen /> },
      { path: 'admin/gallery', element: <GalleryScreen /> },
      { path: 'admin/stats', element: <StatsScreen /> },
    ],
  },
]);

const rootElement = document.getElementById('root');
if (!rootElement) {
  throw new Error('Root element not found');
}

createRoot(rootElement).render(
  <StrictMode>
    <RouterProvider router={router} />
  </StrictMode>,
);
