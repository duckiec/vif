import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { PassErrorBoundary } from "./components/error-boundary";
import { PassShell } from "./components/pass-shell";
import { KdsI18nProvider } from "./i18n/provider";

/**
 * KDS single full-screen route. The pass is always `data-theme="pass"`, so it
 * has no theme provider; locale and device sound preferences persist locally.
 */
export function App() {
  return (
    <KdsI18nProvider>
      <PassErrorBoundary>
        <BrowserRouter>
          <Routes>
            <Route path="/" element={<PassShell />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </BrowserRouter>
      </PassErrorBoundary>
    </KdsI18nProvider>
  );
}
