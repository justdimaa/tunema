import React, { useEffect } from "react";
import { Loader2, Play, RefreshCw } from "lucide-react";
import { maClient } from "./api/maClient";
import { AuthScreen } from "./components/AuthScreen";
import { Layout } from "./components/Layout";
import { DetailPage } from "./pages/DetailPage";
import { ExplorePage } from "./pages/ExplorePage";
import { HomePage } from "./pages/HomePage";
import { LibraryPage } from "./pages/LibraryPage";
import { ProvidersPage } from "./pages/ProvidersPage";
import { SearchPage } from "./pages/SearchPage";
import { useStore } from "./store/useStore";

export const App: React.FC = () => {
  const init = useStore((s) => s.init);
  const connection = useStore((s) => s.connection);
  const activeTab = useStore((s) => s.activeTab);
  const setHaNarrow = useStore((s) => s.setHaNarrow);

  useEffect(() => {
    init();

    // Notify parent Home Assistant panel shell that the iframe is ready
    const onMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin || !event.data) return;
      if (event.data.type === "tunema:ha-narrow") {
        setHaNarrow(Boolean(event.data.narrow));
      }
    };
    window.addEventListener("message", onMessage);
    try {
      if (window.parent !== window) {
        window.parent.postMessage({ type: "tunema:ready" }, window.location.origin);
      }
    } catch {
      // Standalone window
    }
    return () => window.removeEventListener("message", onMessage);
  }, [init, setHaNarrow]);

  if (connection === "needs_auth") {
    return <AuthScreen />;
  }

  if (connection !== "ready") {
    return (
      <div className="flex min-h-dvh flex-col items-center justify-center gap-4 bg-[#030303] px-4 text-center">
        <div className="flex h-14 w-14 items-center justify-center rounded-full bg-[#ff0033] shadow-xl shadow-[#ff0033]/25">
          <Play className="h-6 w-6 translate-x-[1px] fill-white text-white" />
        </div>
        <div className="flex items-center gap-2 text-sm font-medium text-neutral-200">
          <Loader2 className="h-4 w-4 animate-spin" />
          {connection === "authenticating"
            ? "Authenticating with Music Assistant…"
            : "Connecting to Music Assistant…"}
        </div>
        {connection === "disconnected" && (
          <button
            type="button"
            onClick={() => void maClient.connect()}
            className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-4 py-2 text-xs font-medium text-white hover:bg-white/20"
          >
            <RefreshCw className="h-3.5 w-3.5" /> Retry now
          </button>
        )}
      </div>
    );
  }

  return (
    <Layout>
      {activeTab === "home" && <HomePage />}
      {activeTab === "explore" && <ExplorePage />}
      {activeTab === "library" && <LibraryPage />}
      {activeTab === "search" && <SearchPage />}
      {activeTab === "providers" && <ProvidersPage />}
      {activeTab === "detail" && <DetailPage />}
    </Layout>
  );
};

export default App;
