import { AnimatePresence, motion } from "framer-motion";
import { Footer } from "./components/Footer";
import { Sidebar } from "./components/Sidebar";
import { Toasts } from "./components/ui";
import { LandingPage } from "./pages/LandingPage";
import { AboutPage, HistoryPage, ProjectsPage, SettingsPage, VoiceLibraryPage } from "./pages/OtherPages";
import { StudioPage } from "./pages/StudioPage";
import { AppProvider, useApp } from "./state";

function Shell() {
  const { page } = useApp();
  if (page === "home") {
    return (
      <>
        <LandingPage />
        <Toasts />
      </>
    );
  }
  const content = {
    studio: <StudioPage />,
    voices: <VoiceLibraryPage />,
    projects: <ProjectsPage />,
    history: <HistoryPage />,
    settings: <SettingsPage />,
    about: <AboutPage />,
  }[page];
  return (
    <div className="min-h-screen lg:flex">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-xl focus:bg-white focus:px-4 focus:py-2">
        Skip to content
      </a>
      <Sidebar />
      <main id="main" className="min-w-0 flex-1 px-4 py-6 sm:px-8 lg:py-10">
        <AnimatePresence mode="wait">
          <motion.div key={page} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.18 }}>
            {content}
          </motion.div>
        </AnimatePresence>
        <Footer />
      </main>
      <Toasts />
    </div>
  );
}

export default function App() {
  return (
    <AppProvider>
      <Shell />
    </AppProvider>
  );
}
